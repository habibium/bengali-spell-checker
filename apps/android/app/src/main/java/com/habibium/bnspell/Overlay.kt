package com.habibium.bnspell

import android.accessibilityservice.AccessibilityService
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.PixelFormat
import android.os.Build
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.view.WindowManager.LayoutParams
import androidx.core.view.doOnPreDraw
import androidx.core.view.isVisible
import com.google.android.material.chip.Chip
import com.habibium.bnspell.databinding.ButtonBinding
import com.habibium.bnspell.databinding.MistakeBinding
import com.habibium.bnspell.databinding.PanelBinding
import com.habibium.bnspell.databinding.UndoBinding
import kotlin.math.abs

/**
 * What we draw above the keyboard. One window at a time, and it never takes the keyboard's focus.
 *
 * The button stays on the side of the screen it was dragged to, whatever way the language runs.
 */
@SuppressLint("RtlHardcoded")
class Overlay(private val service: AccessibilityService, private val settings: Settings) {
    private val windows = service.getSystemService(WindowManager::class.java)
    private var view: View? = null
    /** Stays on screen until [view] has its first frame, or nothing would show in between. */
    private var replaced: View? = null
    private var shown: Any? = null

    /** From the keyboard's top to the view, in pixels. */
    private var height = 0

    var keyboardTop = 0
        set(value) {
            if (field == value) return
            field = value
            val current = view ?: return
            val params = current.layoutParams as LayoutParams
            params.y = aboveKeyboard() + height
            windows.updateViewLayout(current, params)
        }

    var isUndo = false
        private set

    val isShown get() = view != null

    fun hide() {
        view?.let(windows::removeViewImmediate)
        view = null
        removeReplaced()
        shown = null
        isUndo = false
    }

    private fun removeReplaced() {
        replaced?.let(windows::removeViewImmediate)
        replaced = null
    }

    fun showButton(count: Int, onTap: () -> Unit) {
        if (shown == count) return
        val context = themed()
        val button = ButtonBinding.inflate(LayoutInflater.from(context)).root
        button.text = count.inDigitsOf(settings.language)
        button.contentDescription = context.resources.getQuantityString(R.plurals.button_label, count, count.inDigitsOf(settings.language))
        button.setOnClickListener { onTap() }
        val params = params(WRAP_CONTENT, settings.buttonHeight).apply {
            gravity = Gravity.BOTTOM or if (settings.buttonOnLeft) Gravity.LEFT else Gravity.RIGHT
            x = dp(8)
        }
        makeDraggable(button, params)
        put(button, params, count)
    }

    fun showPanel(
        rows: List<Pair<Mistake, List<String>>>,
        onFix: (List<Pair<Mistake, String>>) -> Unit,
        onKeep: (Mistake) -> Unit,
        onClose: () -> Unit,
    ) {
        if (shown == rows) return
        val context = themed()
        val panel = PanelBinding.inflate(LayoutInflater.from(context))
        fillPanel(panel, rows, settings.language, onFix, onKeep)
        panel.close.setOnClickListener { onClose() }
        panel.list.maxHeight = (keyboardTop - dp(PANEL_CHROME_DP)).coerceIn(dp(96), dp(260))
        val width = minOf(service.resources.displayMetrics.widthPixels - dp(16), dp(560))
        put(panel.root, params(width, 8).apply { gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL }, rows)
    }

    /** Above the field if there is room, so the corrected text stays visible. */
    fun showUndo(count: Int, fieldTop: Int?, onUndo: () -> Unit) {
        val context = themed()
        val pill = UndoBinding.inflate(LayoutInflater.from(context))
        pill.message.text = context.resources.getQuantityString(R.plurals.fixed, count, count.inDigitsOf(settings.language))
        pill.undo.setOnClickListener { onUndo() }
        val clear = fieldTop?.takeIf { it > dp(MIN_ABOVE_FIELD_DP) }?.let { keyboardTop - it }?.coerceAtLeast(0) ?: 0
        val above = (clear / service.resources.displayMetrics.density).toInt() + 12
        put(pill.root, params(WRAP_CONTENT, above).apply { gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL }, pill)
        isUndo = true
    }

    fun showFailed() {
        val pill = UndoBinding.inflate(LayoutInflater.from(themed()))
        pill.message.setText(R.string.fix_failed)
        pill.undo.isVisible = false
        put(pill.root, params(WRAP_CONTENT, 12).apply { gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL }, pill)
        isUndo = true
    }

    private fun put(next: View, params: LayoutParams, what: Any) {
        removeReplaced()
        try {
            windows.addView(next, params)
        } catch (_: WindowManager.BadTokenException) {
            // The user just switched the service off.
            return hide()
        }
        replaced = view
        next.doOnPreDraw {
            if (view !== next) return@doOnPreDraw
            removeReplaced()
            learnBottom(next, params)
        }
        view = next
        shown = what
        isUndo = false
    }

    private fun themed(): Context = ContextThemeWrapper(service.inLanguage(settings.language), R.style.Theme_Bnspell)

    private fun params(width: Int, above: Int) = LayoutParams(
        width,
        WRAP_CONTENT,
        LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
        LayoutParams.FLAG_NOT_FOCUSABLE or LayoutParams.FLAG_NOT_TOUCH_MODAL or LayoutParams.FLAG_LAYOUT_IN_SCREEN,
        PixelFormat.TRANSLUCENT,
    ).apply {
        if (Build.VERSION.SDK_INT >= 30) fitInsetsTypes = 0
        title = service.getString(R.string.app_name)
        this@Overlay.height = dp(above)
        y = (aboveKeyboard() + dp(above)).coerceAtMost(highest())
    }

    private fun highest() = screenHeight() - dp(120)

    /** The distance from the bottom of the window area to the keyboard's top. */
    private fun aboveKeyboard(): Int = heightFrom(keyboardTop)

    fun heightFrom(top: Int): Int = (screenHeight() - top).coerceAtLeast(0)

    private fun screenHeight(): Int {
        if (Build.VERSION.SDK_INT >= 30) return windows.maximumWindowMetrics.bounds.height()
        val height = service.resources.displayMetrics.heightPixels
        return bottom?.takeIf { it.first == height }?.second ?: height
    }

    /**
     * Before Android 11 nothing says where the overlay's area ends, and phones with a notch differ.
     * So look where the window landed, once per screen height, and move it if that was wrong.
     */
    private fun learnBottom(shown: View, params: LayoutParams) {
        if (Build.VERSION.SDK_INT >= 30) return
        val place = IntArray(2).also(shown::getLocationOnScreen)
        val actual = place[1] + shown.height + params.y
        if (actual == screenHeight()) return
        bottom = service.resources.displayMetrics.heightPixels to actual
        params.y = aboveKeyboard() + height
        windows.updateViewLayout(shown, params)
    }

    private var bottom: Pair<Int, Int>? = null

    @SuppressLint("ClickableViewAccessibility")
    private fun makeDraggable(button: View, params: LayoutParams) {
        val slop = ViewConfiguration.get(service).scaledTouchSlop
        var downX = 0f
        var downY = 0f
        var startY = 0
        var dragging = false
        button.setOnTouchListener { view, event ->
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    downX = event.rawX
                    downY = event.rawY
                    startY = params.y
                    dragging = false
                    false
                }
                MotionEvent.ACTION_MOVE -> {
                    if (!dragging && maxOf(abs(event.rawX - downX), abs(event.rawY - downY)) > slop) {
                        dragging = true
                        view.isPressed = false
                    }
                    if (dragging) {
                        params.y = (startY + (downY - event.rawY).toInt()).coerceIn(aboveKeyboard() + dp(4), highest())
                        val half = service.resources.displayMetrics.widthPixels / 2
                        params.gravity = Gravity.BOTTOM or if (event.rawX < half) Gravity.LEFT else Gravity.RIGHT
                        height = params.y - aboveKeyboard()
                        windows.updateViewLayout(view, params)
                    }
                    dragging
                }
                MotionEvent.ACTION_UP -> {
                    if (dragging) {
                        settings.buttonHeight = (height / service.resources.displayMetrics.density).toInt()
                        settings.buttonOnLeft = params.gravity and Gravity.HORIZONTAL_GRAVITY_MASK == Gravity.LEFT
                    }
                    dragging
                }
                else -> dragging
            }
        }
    }

    private fun dp(value: Int) = (value * service.resources.displayMetrics.density).toInt()

    companion object {
        /** The panel's title, buttons and margins, plus the status bar. */
        private const val PANEL_CHROME_DP = 190
        private const val MIN_ABOVE_FIELD_DP = 130

        fun fillPanel(
            panel: PanelBinding,
            rows: List<Pair<Mistake, List<String>>>,
            language: String,
            onFix: (List<Pair<Mistake, String>>) -> Unit,
            onKeep: (Mistake) -> Unit,
        ) {
            val inflater = LayoutInflater.from(panel.root.context)
            val resources = panel.root.resources
            panel.title.text = resources.getQuantityString(R.plurals.mistakes, rows.size, rows.size.inDigitsOf(language))
            panel.rows.removeAllViews()
            for ((mistake, suggestions) in rows) {
                val row = MistakeBinding.inflate(inflater, panel.rows, true)
                row.word.text = mistake.word
                for ((index, suggestion) in suggestions.withIndex()) {
                    val chip = inflater.inflate(R.layout.suggestion, row.choices, false) as Chip
                    chip.text = suggestion
                    chip.setOnClickListener { onFix(listOf(mistake to suggestion)) }
                    row.choices.addView(chip, index + 1)
                }
                row.keep.contentDescription = resources.getString(R.string.keep_word, mistake.word)
                row.keep.setOnClickListener { onKeep(mistake) }
            }
            val fixable = rows.mapNotNull { (mistake, suggestions) -> suggestions.firstOrNull()?.let { mistake to it } }
            panel.fixAll.isVisible = fixable.size > 1
            panel.fixAll.setOnClickListener { onFix(fixable) }
        }
    }
}
