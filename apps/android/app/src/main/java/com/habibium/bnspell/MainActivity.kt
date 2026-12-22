package com.habibium.bnspell

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.content.res.Resources
import android.os.Bundle
import android.provider.Settings.ACTION_SETTINGS
import android.provider.Settings.ACTION_USER_DICTIONARY_SETTINGS
import android.view.View
import android.widget.Toast
import androidx.activity.enableEdgeToEdge
import androidx.annotation.StringRes
import androidx.appcompat.app.AppCompatActivity
import androidx.core.net.toUri
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isVisible
import com.habibium.bnspell.databinding.MainBinding
import com.habibium.bnspell.databinding.StepBinding
import java.util.Locale

class MainActivity : AppCompatActivity() {
    private lateinit var settings: Settings
    private lateinit var views: MainBinding
    private var state: SetupState? = null

    /** The steps quote Android's Settings app, which follows the phone's language, not ours. */
    private val phoneLanguage: String
        get() = Resources.getSystem().configuration.locales[0].language.let { if (it == "bn") "bn" else "en" }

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

        views.settingsSearch.text = getString(R.string.settings_search, phone(R.string.system_spell_checker))
        views.openSettings.setOnClickListener { openSpellCheckerSettings() }
        views.openDictionary.setOnClickListener {
            if (!openSettings(Intent(ACTION_USER_DICTIONARY_SETTINGS))) toast(getString(R.string.dictionary_missing))
        }
        views.website.setOnClickListener { open(Intent(Intent.ACTION_VIEW, WEBSITE.toUri())) }
        views.version.text = getString(R.string.version, packageManager.getPackageInfo(packageName, 0).versionName)

        views.strict.isChecked = settings.strict
        views.strict.setOnCheckedChangeListener { _, checked ->
            settings.strict = checked
            recheck()
        }
    }

    override fun onResume() {
        super.onResume()
        val current = SetupState.read(this)
        if (current == state) return
        state = current
        show(current)
        // A text field needs three edits to use a new checker: one looks it up, one connects, one checks.
        repeat(3) { views.tryText.postDelayed(::recheck, it * CHECKER_LOOKUP_MS) }
    }

    private fun show(state: SetupState) {
        val ready = state == SetupState.READY
        val language = phone(R.string.system_language)
        val bengali = phone(R.string.subtype_bn_bd)
        views.status.setBackgroundResource(
            if (ready) R.drawable.status_background_ready else R.drawable.status_background,
        )
        views.statusTitle.setText(
            when (state) {
                SetupState.NOT_SELECTED -> R.string.status_off
                SetupState.LANGUAGE_MISSING -> R.string.status_language
                SetupState.READY -> R.string.status_ready
            },
        )
        views.statusHelp.text = when (state) {
            SetupState.NOT_SELECTED -> getString(R.string.status_off_help)
            SetupState.LANGUAGE_MISSING -> getString(R.string.status_language_help, language, bengali)
            SetupState.READY -> getString(R.string.status_ready_help)
        }
        views.setup.isVisible = state == SetupState.NOT_SELECTED
        views.settingsSearch.isVisible = !ready
        views.tryLayout.helperText = getString(if (ready) R.string.try_help else R.string.try_help_off)

        views.steps.removeAllViews()
        listOfNotNull(
            getString(R.string.step_open),
            getString(R.string.step_enable, phone(R.string.system_use_spell_checker)),
            getString(
                R.string.step_choose,
                phone(R.string.system_default_spell_checker),
                phone(R.string.app_name),
            ),
            getString(R.string.step_warning, phone(android.R.string.ok)),
            // With the phone in Bengali, "use system languages" already finds us.
            getString(R.string.step_language, language, bengali).takeIf { phoneLanguage != "bn" },
        ).forEachIndexed { index, step ->
            val row = StepBinding.inflate(layoutInflater, views.steps, true)
            row.number.text = getString(R.string.step_number, index + 1)
            row.text.text = step
        }
    }

    /** A text field checks only what changes, so underlines need the text set again. */
    private fun recheck() {
        val field = views.tryText
        val cursor = field.selectionStart
        // As a plain string, which leaves the old underlines behind.
        field.setText(field.text.toString())
        if (cursor >= 0) field.setSelection(cursor)
    }

    private fun openSpellCheckerSettings() {
        // There is no public action for this page. AOSP exports the activity, but phone makers may drop it.
        val page = Intent().setClassName("com.android.settings", "com.android.settings.Settings\$SpellCheckersSettingsActivity")
        if (openSettings(page)) return
        toast(getString(R.string.settings_missing, phone(R.string.system_spell_checker)))
        openSettings(Intent(ACTION_SETTINGS))
    }

    /**
     * In the Settings app's own task, or our launcher icon would bring back Settings.
     * That task is cleared, because Android otherwise shows the page it was left on.
     */
    private fun openSettings(intent: Intent) =
        open(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))

    private fun open(intent: Intent): Boolean = try {
        startActivity(intent)
        true
    } catch (_: ActivityNotFoundException) {
        false
    } catch (_: SecurityException) {
        false
    }

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_LONG).show()

    private fun phone(@StringRes label: Int): String = inLanguage(phoneLanguage).getString(label)

    private companion object {
        const val CHECKER_LOOKUP_MS = 300L
        const val WEBSITE = "https://bnspell.habibium.com"

        fun Context.inLanguage(language: String): Context =
            createConfigurationContext(Configuration().apply { setLocale(Locale.forLanguageTag(language)) })
    }
}
