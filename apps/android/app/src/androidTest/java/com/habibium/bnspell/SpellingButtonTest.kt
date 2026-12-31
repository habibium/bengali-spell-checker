package com.habibium.bnspell

import android.accessibilityservice.AccessibilityServiceInfo
import android.app.UiAutomation
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Rect
import android.os.Build
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.text.InputType
import android.view.InputDevice
import android.view.MotionEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/** Taps the button over whatever keyboard the phone uses, in another app. */
@RunWith(AndroidJUnit4::class)
class SpellingButtonTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val settings = Settings(context)

    // By default UiAutomation switches every other accessibility service off.
    private val ui = instrumentation.getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES)
    private lateinit var before: String

    @Before
    fun turnOn() {
        ui.serviceInfo = ui.serviceInfo.apply { flags = flags or AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS }
        before = shell("settings get secure $SERVICES").trim()
        context.getSharedPreferences("settings", Context.MODE_PRIVATE).edit().clear().commit()
        // Starting a test kills the app, which can leave Android waiting for the old service for ever.
        shell("settings delete secure $SERVICES")
        SystemClock.sleep(300)
        shell("settings put secure $SERVICES ${context.packageName}/.SpellingButtonService")
        shell("settings put secure accessibility_enabled 1")
        shell("settings put secure show_ime_with_hard_keyboard 1")
        SystemClock.sleep(1200)
    }

    @After
    fun turnOff() {
        shell(if (before == "null" || before.isEmpty()) "settings delete secure $SERVICES" else "settings put secure $SERVICES $before")
        shell("input keyevent HOME")
    }

    @Test
    fun fixesEverythingAndUndoesIt() {
        openField(TEXT)
        assertFalse(InputField.mayBeRichWebText(field()!!))
        tap(waitForButton("২"))
        shot("panel")
        tap(waitForText("সব ঠিক করুন"))
        waitForField(FIXED)
        val undo = waitForText("ফিরিয়ে আনুন")
        shot("undo")
        tap(undo)
        waitForField(TEXT)
        waitForButton("২")
    }

    @Test
    fun fixesOneWordAndKeepsTheListOpen() {
        openField(TEXT)
        tap(waitForButton("২"))
        tap(waitForText("বাংলাদেশ"))
        waitForField(TEXT.replace("বাংলাদেস", "বাংলাদেশ"))
        tap(waitForText("দুর্ঘটনা"))
        waitForField(FIXED)
    }

    @Test
    fun fixesEveryCopyOfAWord() {
        openField("বাংলাদেস বাংলাদেস আমার বাংলাদেস ")
        tap(waitForButton("১"))
        tap(waitForText("বাংলাদেশ"))
        waitForField("বাংলাদেশ বাংলাদেশ আমার বাংলাদেশ ")
    }

    @Test
    fun remembersAWord() {
        openField("কখগঘঙ ভাত ")
        tap(waitForButton("১"))
        tap(wait { overlay { it.contentDescription?.startsWith("“কখগঘঙ”") == true } }.orFail("no + button"))
        assertTrue(waitUntil { overlay { true } == null })
        assertEquals(listOf("কখগঘঙ"), settings.words)
    }

    @Test
    fun theLastWordWaitsForAPause() {
        openField("আমার বাংলাদেস")
        moveCursorToTheEnd()
        waitForButton("১")
    }

    @Test
    fun englishAndCorrectBengaliShowNothing() {
        openField("I am hapy today. আমি ভাত খাই। ")
        SystemClock.sleep(2500)
        assertNull(overlay { true })
    }

    @Test
    fun passwordsAreNotRead() {
        openField("বাংলাদেস ", InputType.TYPE_TEXT_VARIATION_PASSWORD)
        SystemClock.sleep(2500)
        assertNull(overlay { true })
    }

    @Test
    fun theButtonSitsJustAboveTheKeyboard() {
        openField(TEXT)
        val button = settledBounds(waitForButton("২"))
        val keyboard = Rect().also(ui.windows.first { it.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD }::getBoundsInScreen)
        val gap = (keyboard.top - button.bottom) / context.resources.displayMetrics.density
        assertTrue("$button is $gap dp above $keyboard", gap in 70f..100f)
    }

    @Test
    fun theButtonDoesNotJump() {
        repeat(4) {
            openField(TEXT)
            val button = waitForButton("২")
            val places = mutableSetOf<Rect>()
            repeat(20) {
                button.refresh()
                places += Rect().also(button::getBoundsInScreen)
                SystemClock.sleep(50)
            }
            // The keyboard may still grow by a few pixels. More than that could move the button from under a finger.
            val moved = (places.maxOf { it.top } - places.minOf { it.top }) / context.resources.displayMetrics.density
            assertTrue("moved $moved dp", moved < 8)
            shell("input keyevent HOME")
            SystemClock.sleep(1000)
        }
    }

    @Test
    fun theButtonGoesAwayWithTheKeyboard() {
        openField(TEXT)
        waitForButton("২")
        shell("input keyevent HOME")
        assertTrue(waitUntil(1500) { overlay { true } == null })
    }

    @Test
    fun theUndoMessageGoesAwayWithTheKeyboard() {
        openField(TEXT)
        tap(waitForButton("২"))
        tap(waitForText("সব ঠিক করুন"))
        waitForText("ফিরিয়ে আনুন")
        shell("input keyevent HOME")
        assertTrue(waitUntil(1500) { overlay { true } == null })
    }

    @Test
    fun survivesBeingSwitchedOffWhileFixing() {
        openField(TEXT)
        tap(waitForButton("২"))
        tap(waitForText("সব ঠিক করুন"))
        shell("settings delete secure $SERVICES")
        SystemClock.sleep(1500)
        assertNull(overlay { true })
    }

    @Test
    fun neverCoversTheKeysOfASidewaysPhone() {
        host { putExtra("text", TEXT) }
        wait(10_000) { field()?.takeIf { it.text?.toString() == TEXT } }.orFail("no field")
        try {
            // The home screen does not turn, so the other app has to be open first.
            ui.setRotation(UiAutomation.ROTATION_FREEZE_90)
            assertTrue("did not turn", waitUntil { ui.takeScreenshot()?.run { width > height } == true })
            focusField()
            SystemClock.sleep(2000)
            assertNull(overlay { true })
        } finally {
            ui.setRotation(UiAutomation.ROTATION_FREEZE_0)
            ui.setRotation(UiAutomation.ROTATION_UNFREEZE)
        }
    }

    @Test
    fun webFieldsKeepTheirFormatting() {
        val html = """<meta name=viewport content="width=device-width"><div id=b contenteditable style="font-size:24px;padding:20px"><b>মুহুর্ত</b> ভূল <i>আর ব্যাথা</i></div><p id=o></p><script>addEventListener('input',()=>o.textContent=b.innerHTML)</script>"""
        host { putExtra("html", html) }
        focusField()
        assertTrue(InputField.mayBeRichWebText(field()!!))
        if (Build.VERSION.SDK_INT < 33) {
            SystemClock.sleep(2500)
            assertNull(overlay { true })
            return
        }
        tap(waitForButton("৩"))
        tap(waitForText("সব ঠিক করুন"))
        val wanted = "<b>মুহূর্ত</b> ভুল <i>আর ব্যথা</i>"
        assertTrue(waitUntil { nodes(ui.rootInActiveWindow).any { it.text?.contains(wanted) == true } })
    }

    @Test
    fun theButtonCanBeDragged() {
        openField(TEXT)
        val start = settledBounds(waitForButton("২"))
        drag(start.exactCenterX(), start.exactCenterY(), 200f, start.exactCenterY() - 300)
        SystemClock.sleep(600)
        val end = settledBounds(waitForButton("২"))
        assertTrue("$start to $end", end.left < 100 && end.top < start.top - 200)
        assertTrue(settings.buttonOnLeft)
    }

    private fun openField(text: String, type: Int = InputType.TYPE_TEXT_FLAG_MULTI_LINE) {
        host { putExtra("text", text).putExtra("type", type) }
        focusField()
    }

    private fun host(extras: Intent.() -> Unit) {
        val intent = Intent().setClassName(instrumentation.context.packageName, "com.habibium.bnspell.HostActivity")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
        context.startActivity(intent.apply(extras))
    }

    private fun focusField() {
        val packageName = instrumentation.context.packageName
        wait(10_000) { field()?.takeIf { it.packageName == packageName } }.orFail("no field")
        // A tap while the window is still opening gets lost.
        val shown = (1..4).any {
            field()?.let(::tap)
            waitUntil(2000) { ui.windows.any { it.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD } }
        }
        assertTrue("no keyboard", shown)
    }

    private fun moveCursorToTheEnd() {
        val field = field()!!
        field.performAction(
            AccessibilityNodeInfo.ACTION_SET_SELECTION,
            Bundle().apply {
                putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_START_INT, field.text.length)
                putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_END_INT, field.text.length)
            },
        )
    }

    private fun field() = nodes(ui.rootInActiveWindow).firstOrNull { it.isEditable }

    private fun waitForField(text: String) {
        val found = waitUntil { field()?.text?.toString() == text }
        assertTrue("the field has “${field()?.text}”", found)
    }

    private fun waitForButton(count: String) = wait { overlay { it.text?.toString() == count && it.isClickable } }.orFail("no button $count")

    private fun waitForText(text: String) = wait { overlay { it.text?.toString() == text } }.orFail("no “$text”")

    private fun <T : Any> T?.orFail(message: String): T {
        if (this == null) shot("failed")
        assertNotNull(message, this)
        return this!!
    }

    private fun overlay(match: (AccessibilityNodeInfo) -> Boolean) = ui.windows
        .filter { it.type == AccessibilityWindowInfo.TYPE_ACCESSIBILITY_OVERLAY }
        .firstNotNullOfOrNull { window -> nodes(window.root).firstOrNull(match) }

    private fun nodes(root: AccessibilityNodeInfo?): Sequence<AccessibilityNodeInfo> = sequence {
        if (root == null) return@sequence
        yield(root)
        for (index in 0 until root.childCount) yieldAll(nodes(root.getChild(index)))
    }

    private fun <T : Any> wait(ms: Long = 5000, look: () -> T?): T? {
        val end = SystemClock.uptimeMillis() + ms
        while (SystemClock.uptimeMillis() < end) {
            look()?.let { return it }
            SystemClock.sleep(80)
        }
        return null
    }

    private fun waitUntil(ms: Long = 5000, check: () -> Boolean) = wait(ms) { true.takeIf { check() } } != null

    private fun tap(node: AccessibilityNodeInfo) {
        val bounds = settledBounds(node)
        drag(bounds.exactCenterX(), bounds.exactCenterY(), bounds.exactCenterX(), bounds.exactCenterY(), steps = 0)
    }

    /** The button moves up with the keyboard while that slides in. */
    private fun settledBounds(node: AccessibilityNodeInfo): Rect {
        var last = Rect()
        repeat(20) {
            SystemClock.sleep(150)
            node.refresh()
            val now = Rect().also(node::getBoundsInScreen)
            if (now == last) return now
            last = now
        }
        return last
    }

    private fun drag(fromX: Float, fromY: Float, toX: Float, toY: Float, steps: Int = 12) {
        val down = SystemClock.uptimeMillis()
        fun send(action: Int, x: Float, y: Float) {
            val event = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, x, y, 0)
            event.source = InputDevice.SOURCE_TOUCHSCREEN
            ui.injectInputEvent(event, true)
            SystemClock.sleep(16)
        }
        send(MotionEvent.ACTION_DOWN, fromX, fromY)
        for (step in 1..steps) {
            send(MotionEvent.ACTION_MOVE, fromX + (toX - fromX) * step / steps, fromY + (toY - fromY) * step / steps)
        }
        send(MotionEvent.ACTION_UP, toX, toY)
    }

    private fun shell(command: String) =
        ParcelFileDescriptor.AutoCloseInputStream(ui.executeShellCommand(command)).use { it.readBytes().decodeToString() }

    private fun shot(name: String) {
        SystemClock.sleep(300)
        File(context.getExternalFilesDir(null), "$name.png").outputStream().use {
            ui.takeScreenshot()?.compress(Bitmap.CompressFormat.PNG, 90, it)
        }
    }

    private companion object {
        const val SERVICES = "enabled_accessibility_services"
        const val TEXT = "বাংলাদেস আমার দেশ। I am hapy. দূর্ঘটনা কমেছে। "
        const val FIXED = "বাংলাদেশ আমার দেশ। I am hapy. দুর্ঘটনা কমেছে। "
    }
}
