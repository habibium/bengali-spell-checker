package com.habibium.bnspell

import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS
import android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS
import android.provider.Settings.Secure
import android.text.SpannableString
import android.text.Spanned
import android.text.style.LeadingMarginSpan
import android.view.LayoutInflater
import android.view.View
import android.widget.Toast
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.core.net.toUri
import androidx.core.os.bundleOf
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isVisible
import com.google.android.material.chip.Chip
import com.habibium.bnspell.databinding.MainBinding
import java.util.Locale

class MainActivity : AppCompatActivity() {
    private lateinit var settings: Settings
    private lateinit var views: MainBinding

    override fun attachBaseContext(base: Context) {
        super.attachBaseContext(base.inLanguage(Settings(base).language))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        settings = Settings(this)
        views = MainBinding.inflate(layoutInflater)
        setContentView(views.root)
        setTitle(R.string.app_name)
        ViewCompat.setOnApplyWindowInsetsListener(views.scroll) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime(),
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }

        val next = if (settings.language == "bn") "en" else "bn"
        views.language.setText(if (next == "en") R.string.english else R.string.bengali)
        views.language.textLocale = Locale.forLanguageTag(next)
        views.language.setOnClickListener {
            settings.language = next
            recreate()
        }

        showExample()
        views.blockedSteps.text = hanging(getString(R.string.blocked_steps))
        views.openAccessibility.setOnClickListener { openAccessibility() }
        views.openAppInfo.setOnClickListener {
            open(Intent(ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null)))
        }
        views.turnOff.setOnClickListener { openAccessibility() }
        views.website.setOnClickListener { open(Intent(Intent.ACTION_VIEW, WEBSITE.toUri())) }
        views.source.setOnClickListener { open(Intent(Intent.ACTION_VIEW, SOURCE.toUri())) }
        views.version.text = getString(R.string.version, packageManager.getPackageInfo(packageName, 0).versionName)

        views.strict.isChecked = settings.strict
        views.strict.setOnCheckedChangeListener { _, checked -> settings.strict = checked }
    }

    override fun onResume() {
        super.onResume()
        val on = isOn()
        views.off.isVisible = !on
        views.on.isVisible = on
        views.blocked.isVisible = isBlocked()
        showWords()
    }

    private fun isOn(): Boolean {
        val enabled = Secure.getString(contentResolver, Secure.ENABLED_ACCESSIBILITY_SERVICES).orEmpty()
        return enabled.split(':').any { ComponentName.unflattenFromString(it) == service }
    }

    /** Android 13 and later first refuse the permission to apps that did not come from a store such as F-Droid. */
    private fun isBlocked() = Build.VERSION.SDK_INT >= 33 &&
        packageManager.getInstallSourceInfo(packageName).packageSource != PackageInstaller.PACKAGE_SOURCE_STORE

    private fun showExample() {
        val rows = listOf(
            Mistake(getString(R.string.example_wrong_1), emptyList()) to listOf(getString(R.string.example_right_1)),
            Mistake(getString(R.string.example_wrong_2), emptyList()) to listOf(getString(R.string.example_right_2)),
        )
        Overlay.fillPanel(views.example, rows, settings.language, onFix = {}, onKeep = {})
        views.example.close.visibility = View.INVISIBLE
        views.exampleButton.root.text = rows.size.inDigitsOf(settings.language)
    }

    /** Lines up the second line of each step with its text, not with its number. */
    private fun hanging(steps: String) = SpannableString(steps).apply {
        val indent = views.blockedSteps.paint.measureText("২. ").toInt()
        setSpan(LeadingMarginSpan.Standard(0, indent), 0, length, Spanned.SPAN_INCLUSIVE_INCLUSIVE)
    }

    private fun showWords() {
        val words = settings.words
        views.noWords.isVisible = words.isEmpty()
        views.words.isVisible = words.isNotEmpty()
        views.words.removeAllViews()
        for (word in words) {
            val chip = LayoutInflater.from(this).inflate(R.layout.word, views.words, false) as Chip
            chip.text = word
            chip.closeIconContentDescription = getString(R.string.forget_word, word)
            chip.setOnCloseIconClickListener {
                settings.words -= word
                showWords()
            }
            views.words.addView(chip)
        }
    }

    private fun openAccessibility() {
        val name = service.flattenToString()
        // Not public, but many phones scroll to the app and highlight it. Others ignore it.
        val intent = Intent(ACTION_ACCESSIBILITY_SETTINGS)
            .putExtra(":settings:fragment_args_key", name)
            .putExtra(":settings:show_fragment_args", bundleOf(":settings:fragment_args_key" to name))
        open(intent)
    }

    private fun open(intent: Intent) = try {
        startActivity(intent)
    } catch (_: ActivityNotFoundException) {
        Toast.makeText(this, R.string.cannot_open, Toast.LENGTH_LONG).show()
    }

    private val service by lazy { ComponentName(this, SpellingButtonService::class.java) }

    private companion object {
        const val WEBSITE = "https://bnspell.habibium.com"
        const val SOURCE = "https://github.com/habibium/bengali-spell-checker"
    }
}
