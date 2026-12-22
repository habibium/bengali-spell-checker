package com.habibium.bnspell

import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.text.style.SuggestionSpan
import android.view.textservice.SentenceSuggestionsInfo
import android.view.textservice.SpellCheckerSession
import android.view.textservice.SpellCheckerSession.SpellCheckerSessionListener
import android.view.textservice.SuggestionsInfo
import android.view.textservice.TextInfo
import android.view.textservice.TextServicesManager
import android.widget.EditText
import androidx.test.ext.junit.rules.ActivityScenarioRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.util.Locale
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Talks to the service the way apps do: through the system, which has to bind it. */
@RunWith(AndroidJUnit4::class)
class SpellCheckerServiceTest {
    @get:Rule
    val activity = ActivityScenarioRule(MainActivity::class.java)

    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val results = LinkedBlockingQueue<List<SentenceSuggestionsInfo>>()
    private val settings = Settings(context)
    private val previous = mutableMapOf<String, String>()
    private lateinit var session: SpellCheckerSession

    @Before
    fun selectOurChecker() {
        settings.strict = true
        for (key in listOf(CHECKER, SUBTYPE, ENABLED)) previous[key] = shell("settings get secure $key")
        select()
    }

    @After
    fun restoreSettings() {
        if (::session.isInitialized) session.close()
        settings.strict = true
        for ((key, value) in previous) {
            shell(if (value == "null") "settings delete secure $key" else "settings put secure $key $value")
        }
    }

    @Test
    fun reportsATypoWithSuggestionsAndUtf16Offsets() {
        val text = "😀 Hello শুন্য, ঘর"
        val sentence = check(text)
        assertEquals(2, sentence.suggestionsCount)
        assertEquals("শুন্য", text.substring(sentence.getOffsetAt(0), sentence.getOffsetAt(0) + sentence.getLengthAt(0)))
        val typo = sentence.getSuggestionsInfoAt(0)
        assertEquals(SuggestionsInfo.RESULT_ATTR_LOOKS_LIKE_TYPO, typo.suggestionsAttributes)
        assertEquals("শূন্য", typo.getSuggestionAt(0))
        assertTrue(typo.suggestionsCount <= LIMIT)
        val correct = sentence.getSuggestionsInfoAt(1)
        assertEquals("ঘর", text.substring(sentence.getOffsetAt(1), sentence.getOffsetAt(1) + sentence.getLengthAt(1)))
        assertEquals(SuggestionsInfo.RESULT_ATTR_IN_THE_DICTIONARY, correct.suggestionsAttributes)
    }

    @Test
    fun strictModeDecidesWhetherAVariantIsATypo() {
        val strict = check("আরো").getSuggestionsInfoAt(0)
        assertEquals(SuggestionsInfo.RESULT_ATTR_LOOKS_LIKE_TYPO, strict.suggestionsAttributes)
        assertEquals("আরও", strict.getSuggestionAt(0))
        settings.strict = false
        assertEquals(
            SuggestionsInfo.RESULT_ATTR_IN_THE_DICTIONARY,
            check("আরো").getSuggestionsInfoAt(0).suggestionsAttributes,
        )
    }

    @Test
    fun answersEachTextWithItsOwnCookieAndSequence() {
        session.getSentenceSuggestions(arrayOf(TextInfo("শুন্য", 7, 1), TextInfo("English only", 7, 2)), LIMIT)
        val sentences = await()
        assertEquals(listOf(1, 2), sentences.map { it.getSuggestionsInfoAt(0).sequence })
        assertEquals(listOf(7, 7), sentences.map { it.getSuggestionsInfoAt(0).cookie })
        assertEquals(
            SuggestionsInfo.RESULT_ATTR_IN_THE_DICTIONARY,
            sentences[1].getSuggestionsInfoAt(0).suggestionsAttributes,
        )
    }

    @Test
    fun theAppSeesThatItIsSelected() {
        assertEquals(SetupState.READY, readState())
        shell("settings put secure $ENABLED 0")
        assertEquals(SetupState.NOT_SELECTED, awaitState { it == SetupState.NOT_SELECTED })
    }

    @Test
    fun anEditTextUnderlinesTheTypo() {
        val text = "ঘরটা শুন্য ছিল।"
        // A TextView learns of a new checker in the background and uses it at the next edit, as when someone types.
        val spans = poll {
            activity.scenario.onActivity { it.findViewById<EditText>(R.id.try_text).setText(text) }
            SystemClock.sleep(1_000)
            spans()
        }
        assertNotNull("no underline appeared", spans)
        assertEquals(listOf("শুন্য"), spans!!.map { (start, end, _) -> text.substring(start, end) })
        assertEquals("শূন্য", spans.single().third)
    }

    private fun spans(): List<Triple<Int, Int, String>>? {
        var found: List<Triple<Int, Int, String>>? = null
        activity.scenario.onActivity { activity ->
            val editable = activity.findViewById<EditText>(R.id.try_text).text!!
            found = editable.getSpans(0, editable.length, SuggestionSpan::class.java)
                .filter { it.flags and SuggestionSpan.FLAG_MISSPELLED != 0 }
                .map { Triple(editable.getSpanStart(it), editable.getSpanEnd(it), it.suggestions.first()) }
                .ifEmpty { null }
        }
        return found
    }

    private fun awaitState(done: (SetupState) -> Boolean) =
        poll { readState().takeIf(done) } ?: readState()

    private fun readState(): SetupState {
        lateinit var state: SetupState
        instrumentation.runOnMainSync { state = SetupState.read(context) }
        return state
    }

    private fun <T : Any> poll(read: () -> T?): T? {
        val deadline = SystemClock.uptimeMillis() + TIMEOUT_MS
        while (SystemClock.uptimeMillis() < deadline) {
            read()?.let { return it }
            SystemClock.sleep(100)
        }
        return null
    }

    private fun check(text: String): SentenceSuggestionsInfo {
        session.getSentenceSuggestions(arrayOf(TextInfo(text)), LIMIT)
        return await().single()
    }

    private fun await() = results.poll(TIMEOUT_MS, TimeUnit.MILLISECONDS) ?: error("the service did not answer")

    private fun select() {
        shell("settings put secure $CHECKER ${context.packageName}/.BengaliSpellCheckerService")
        shell("settings put secure $ENABLED 1")
        // The system reacts to a setting asynchronously, and returns the old checker until then.
        val selected = poll {
            openSession()?.let { session ->
                if (session.spellChecker.packageName == context.packageName) return@poll session
                session.close()
                null
            }
        }
        session = selected ?: error("the system did not switch to our spell checker")
        // The hash of a subtype. 0 would follow the phone's language, which may not be Bengali.
        shell("settings put secure $SUBTYPE ${session.spellChecker.getSubtypeAt(0).hashCode()}")
        assertEquals(SetupState.READY, awaitState { it == SetupState.READY })
    }

    private fun openSession(): SpellCheckerSession? {
        val listener = object : SpellCheckerSessionListener {
            @Deprecated("Deprecated in Java")
            override fun onGetSuggestions(infos: Array<SuggestionsInfo>?) = Unit

            override fun onGetSentenceSuggestions(infos: Array<SentenceSuggestionsInfo>) {
                results.put(infos.toList())
            }
        }
        var opened: SpellCheckerSession? = null
        instrumentation.runOnMainSync {
            opened = context.getSystemService(TextServicesManager::class.java)
                .newSpellCheckerSession(null, Locale.forLanguageTag("bn-BD"), listener, false)
        }
        return opened
    }

    private fun shell(command: String): String {
        val output = instrumentation.uiAutomation.executeShellCommand(command)
        return ParcelFileDescriptor.AutoCloseInputStream(output).bufferedReader().use { it.readText().trim() }
    }

    private companion object {
        const val CHECKER = "selected_spell_checker"
        const val SUBTYPE = "selected_spell_checker_subtype"
        const val ENABLED = "spell_checker_enabled"
        const val LIMIT = 5
        const val TIMEOUT_MS = 10_000L
    }
}
