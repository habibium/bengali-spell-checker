package com.habibium.bnspell

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.InputMethod
import android.graphics.Rect
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.text.InputType
import android.view.accessibility.AccessibilityNodeInfo
import android.view.inputmethod.EditorInfo
import androidx.annotation.RequiresApi

/** The text field that has the keyboard, in whatever app is open. */
class InputField(private val service: AccessibilityService, private val main: Handler) {
    /** [offset] is where [text] starts in the field. [cursor] is an index in [text]. */
    data class Content(val text: String, val offset: Int, val cursor: Int)

    fun read(): Content? {
        if (Build.VERSION.SDK_INT >= 33) {
            val method = service.inputMethod
            if (method != null && method.currentInputStarted) {
                if (isPassword(method.currentInputEditorInfo?.inputType ?: 0)) return null
                val near = method.currentInputConnection?.getSurroundingText(MAX_CHARS, MAX_CHARS, 0)
                if (near != null && near.offset >= 0) return Content(near.text.toString(), near.offset, near.selectionEnd)
            }
        }
        val node = focused() ?: return null
        // Without a connection, replaceAll is the only way to change the field.
        if (mayBeRichWebText(node)) return null
        if (node.isPassword || (Build.VERSION.SDK_INT >= 26 && node.isShowingHintText)) return null
        val text = node.text?.toString() ?: return null
        return Content(text, 0, node.textSelectionEnd)
    }

    /** Calls [done] with whether the field now holds exactly the wanted text. */
    fun change(from: Content, edits: Edits, done: (Boolean) -> Unit) {
        if (read()?.text != from.text) return done(false)
        val wanted = edits.applyTo(from.text)
        val connection = if (Build.VERSION.SDK_INT >= 33) connection() else null
        if (Build.VERSION.SDK_INT >= 33 && connection != null) {
            retype(connection, from, edits) {
                val now = read()?.text
                // Some editors ignore the connection. Never overwrite a field that changed in some other way.
                if (now == from.text) replaceAll(wanted, done) else done(now == wanted)
            }
        } else {
            replaceAll(wanted, done)
        }
    }

    @RequiresApi(33)
    private fun connection() = service.inputMethod?.takeIf { it.currentInputStarted }?.currentInputConnection

    /** Word by word from the end, which keeps bold, links and mentions between the words. */
    @RequiresApi(33)
    private fun retype(
        connection: InputMethod.AccessibilityInputConnection,
        from: Content,
        edits: Edits,
        done: () -> Unit,
    ) {
        val left = ArrayDeque(edits.ordered.reversed())
        fun next() {
            val edit = left.removeFirstOrNull()
            if (edit == null) {
                val cursor = from.offset + edits.move(from.cursor)
                connection.setSelection(cursor, cursor)
                main.postDelayed(done, SETTLE_MS)
                return
            }
            connection.setSelection(from.offset + edit.start, from.offset + edit.end)
            // commitText replaces the keyboard's half-typed word if there is one, so let the keyboard close it first.
            main.postDelayed({ connection.commitText(edit.text, 1, null); next() }, SETTLE_MS)
        }
        next()
    }

    private fun replaceAll(text: String, done: (Boolean) -> Unit) {
        val node = focused()
        if (node == null || mayBeRichWebText(node)) return done(false)
        node.performAction(
            AccessibilityNodeInfo.ACTION_SET_TEXT,
            Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text) },
        )
        main.postDelayed({ done(read()?.text == text) }, SETTLE_MS * 2)
    }

    /** The top edge of the field on the screen. */
    fun top(): Int? = focused()?.let { Rect().also(it::getBoundsInScreen).top }

    private fun focused(): AccessibilityNodeInfo? =
        service.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.takeIf { it.isEditable }

    private fun isPassword(type: Int): Boolean {
        val variation = type and InputType.TYPE_MASK_VARIATION
        return when (type and InputType.TYPE_MASK_CLASS) {
            InputType.TYPE_CLASS_TEXT ->
                variation == InputType.TYPE_TEXT_VARIATION_PASSWORD ||
                    variation == InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD ||
                    variation == InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD
            InputType.TYPE_CLASS_NUMBER -> variation == InputType.TYPE_NUMBER_VARIATION_PASSWORD
            else -> false
        }
    }

    /** Hears about every text field, next to the user's own keyboard. */
    @RequiresApi(33)
    class Listener(service: AccessibilityService, private val changed: () -> Unit) : InputMethod(service) {
        override fun onStartInput(attribute: EditorInfo, restarting: Boolean) = changed()
        override fun onFinishInput() = changed()
        override fun onUpdateSelection(
            oldSelStart: Int,
            oldSelEnd: Int,
            newSelStart: Int,
            newSelEnd: Int,
            candidatesStart: Int,
            candidatesEnd: Int,
        ) = changed()
    }

    companion object {
        /**
         * An email reply or a post written in a web page. Replacing all its text would drop the formatting and quotes.
         * A plain multi-line box looks the same from here, so it counts too.
         */
        fun mayBeRichWebText(node: AccessibilityNodeInfo): Boolean =
            node.isMultiLine && generateSequence(node.parent) { it.parent }.any { it.className == "android.webkit.WebView" }

        private const val MAX_CHARS = 50_000
        private const val SETTLE_MS = 70L
    }
}
