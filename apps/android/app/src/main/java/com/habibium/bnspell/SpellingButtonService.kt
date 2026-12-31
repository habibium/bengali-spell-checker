package com.habibium.bnspell

import android.accessibilityservice.AccessibilityService
import android.content.SharedPreferences
import android.content.res.Configuration
import android.graphics.Rect
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityWindowInfo
import androidx.annotation.RequiresApi
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException

/** Watches the field being typed in, and shows a button above the keyboard when it has Bengali mistakes. */
class SpellingButtonService : AccessibilityService(), SharedPreferences.OnSharedPreferenceChangeListener {
    private val main = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor()
    private val field = InputField(this, main)
    private lateinit var settings: Settings
    private lateinit var overlay: Overlay

    private var content: InputField.Content? = null
    private var mistakes: List<Mistake> = emptyList()
    private var keyboardAt: Int? = null
    private var keyboardSince = 0L
    private var typedAt = 0L
    private var request = 0
    private var open = false
    private var changing = false
    private val looking = Runnable { look() }
    private val forgetUndo = Runnable { overlay.hide(); recheck() }

    override fun onCreate() {
        super.onCreate()
        settings = Settings(this)
        overlay = Overlay(this, settings)
        settings.listen(this)
        inBackground {
            NativeChecker.load()
            NativeChecker.setPersonalWords(settings.words.joinToString("\n").toCharArray())
        }
    }

    override fun onDestroy() {
        settings.stopListening(this)
        main.removeCallbacksAndMessages(null)
        overlay.hide()
        worker.shutdown()
        super.onDestroy()
    }

    override fun onInterrupt() = Unit

    override fun onAccessibilityEvent(event: AccessibilityEvent) {
        if (event.eventType == AccessibilityEvent.TYPE_WINDOWS_CHANGED && overlay.isShown) {
            val keyboard = keyboardTop()
            if (keyboard == null) clear() else overlay.keyboardTop = keyboard
        }
        lookSoon()
    }

    @RequiresApi(33)
    override fun onCreateInputMethod() = InputField.Listener(this, ::lookSoon)

    override fun onConfigurationChanged(configuration: Configuration) {
        super.onConfigurationChanged(configuration)
        overlay.hide()
        recheck()
    }

    override fun onSharedPreferenceChanged(preferences: SharedPreferences, key: String?) {
        if (key == "words") {
            val words = settings.words.joinToString("\n").toCharArray()
            inBackground { NativeChecker.setPersonalWords(words) }
        }
        if (key == "words" || key == "strict" || key == "language") recheck()
    }

    private fun recheck() {
        content = null
        lookSoon()
    }

    private fun lookSoon(delay: Long = QUIET_MS) {
        if (changing) return
        main.removeCallbacks(looking)
        main.postDelayed(looking, delay)
    }

    private fun look() {
        if (changing) return
        val keyboard = keyboardTop()
        val settling = if (overlay.isShown) 0 else settling(keyboard)
        if (settling > 0) return lookSoon(settling)
        val now = if (keyboard == null) null else field.read()
        if (now == null) return clear()
        val before = content
        content = now
        overlay.keyboardTop = keyboard!!
        if (now.text == before?.text) return show()
        typedAt = SystemClock.uptimeMillis()
        open = false
        main.removeCallbacks(forgetUndo)
        if (overlay.isUndo) overlay.hide()
        val strict = settings.strict
        val mine = ++request
        inBackground {
            val found = Speller.mistakes(now.text, strict)
            main.post { if (mine == request) { mistakes = found; show() } }
            // Suggestions take far longer than checking. Have them ready before the button is tapped.
            for (mistake in found.take(MAX_ROWS)) if (mine == request) Speller.suggest(mistake.word, strict)
        }
    }

    /**
     * How long to wait before trusting where the keyboard is. A button shown too early jumps away from under a finger.
     * Gboard first opens as a thin strip at the bottom. With a real keyboard attached, it stays one.
     */
    private fun settling(keyboard: Int?): Long {
        val now = SystemClock.uptimeMillis()
        if (keyboard != keyboardAt) {
            keyboardAt = keyboard
            keyboardSince = now
        }
        if (keyboard == null) return 0
        val strip = overlay.heightFrom(keyboard) < resources.displayMetrics.density * STRIP_DP
        return keyboardSince + (if (strip) STRIP_MS else STEADY_MS) - now
    }

    private fun clear() {
        request++
        content = null
        mistakes = emptyList()
        open = false
        main.removeCallbacks(forgetUndo)
        overlay.hide()
    }

    private fun show() {
        if (overlay.isUndo) return
        val cursor = content?.cursor ?: return
        // The word at the cursor may still be half typed, so it waits for a longer pause.
        val left = typedAt + PAUSE_MS - SystemClock.uptimeMillis()
        val shown = if (left <= 0) mistakes else mistakes.filterNot { it.places.any { place -> place.last + 1 == cursor } }
        if (shown.size < mistakes.size) lookSoon(left)
        when {
            shown.isEmpty() -> { open = false; overlay.hide() }
            open -> showPanel(shown)
            else -> overlay.showButton(shown.size) { open = true; show() }
        }
    }

    private fun showPanel(shown: List<Mistake>) {
        val strict = settings.strict
        val mine = request
        val rows = shown.take(MAX_ROWS)
        inBackground {
            val suggestions = rows.map { Speller.suggest(it.word, strict) }
            main.post {
                if (mine != request || !open) return@post
                overlay.showPanel(
                    rows.zip(suggestions),
                    onFix = ::fix,
                    onKeep = { settings.words = listOf(it.word) + settings.words },
                    onClose = { open = false; show() },
                )
            }
        }
    }

    private fun fix(fixes: List<Pair<Mistake, String>>) {
        val from = content ?: return
        val edits = Edits(fixes.flatMap { (mistake, right) -> mistake.places.map { Edit(it.first, it.last + 1, right) } })
        val remaining = mistakes.size > fixes.size
        change(from, edits) { worked ->
            if (!worked) { overlay.showFailed(); main.postDelayed(forgetUndo, FAILED_MS); return@change }
            val after = from.copy(text = edits.applyTo(from.text), cursor = edits.move(from.cursor))
            if (remaining && fixes.size == 1) {
                reopen(after)
            } else {
                content = after
                overlay.showUndo(fixes.size, field.top()) { change(after, edits.undo(from.text)) { recheck() } }
                main.postDelayed(forgetUndo, UNDO_MS)
            }
        }
    }

    /** Keeps the list open for the next word. */
    private fun reopen(after: InputField.Content) {
        val strict = settings.strict
        val mine = ++request
        content = after
        inBackground {
            val found = Speller.mistakes(after.text, strict)
            main.post { if (mine == request) { mistakes = found; typedAt = 0; open = true; show() } }
        }
    }

    private fun change(from: InputField.Content, edits: Edits, done: (Boolean) -> Unit) {
        main.removeCallbacks(forgetUndo)
        main.removeCallbacks(looking)
        changing = true
        overlay.hide()
        field.change(from, edits) { worked ->
            changing = false
            done(worked)
        }
    }

    private fun keyboardTop(): Int? {
        val keyboard = windows.firstOrNull { it.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD } ?: return null
        val top = Rect().also(keyboard::getBoundsInScreen).top
        // In landscape some keyboards cover the whole screen and show the text themselves.
        return top.takeIf { it > resources.displayMetrics.density * MIN_ROOM_DP }
    }

    private fun inBackground(work: () -> Unit) {
        try {
            worker.execute {
                try {
                    work()
                } catch (error: RuntimeException) {
                    Log.e(TAG, "The spell checker failed", error)
                }
            }
        } catch (_: RejectedExecutionException) {
            // The service was switched off while a check was due.
        }
    }

    private companion object {
        const val TAG = "BanglaSpellChecker"
        const val QUIET_MS = 300L
        const val STEADY_MS = 200L
        const val STRIP_MS = 1500L
        const val STRIP_DP = 140
        const val PAUSE_MS = 1500L
        const val UNDO_MS = 5000L
        const val FAILED_MS = 3000L
        const val MAX_ROWS = 30
        const val MIN_ROOM_DP = 160
    }
}
