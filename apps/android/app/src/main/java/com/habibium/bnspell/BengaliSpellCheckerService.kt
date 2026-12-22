package com.habibium.bnspell

import android.service.textservice.SpellCheckerService
import android.util.Log
import android.view.textservice.SentenceSuggestionsInfo
import android.view.textservice.SuggestionsInfo
import android.view.textservice.TextInfo
import kotlin.concurrent.thread

class BengaliSpellCheckerService : SpellCheckerService() {
    private lateinit var settings: Settings
    private lateinit var personalDictionary: PersonalDictionary

    override fun onCreate() {
        super.onCreate()
        settings = Settings(this)
        personalDictionary = PersonalDictionary(contentResolver)
        personalDictionary.start()
        // Loading takes longer than a frame, and onCreate runs on the main thread.
        thread(name = "load-dictionary") {
            try {
                NativeChecker.load()
            } catch (error: RuntimeException) {
                Log.e(TAG, "Cannot load the dictionary", error)
                return@thread
            }
            personalDictionary.sync()
        }
    }

    override fun onDestroy() {
        personalDictionary.stop()
        super.onDestroy()
    }

    override fun createSession(): Session = BengaliSession(settings)

    private class BengaliSession(private val settings: Settings) : Session() {
        override fun onCreate() = Unit

        override fun onGetSuggestions(textInfo: TextInfo, suggestionsLimit: Int): SuggestionsInfo {
            val text = textInfo.text
            val typo = check(text, suggestionsLimit).firstOrNull { it.suggestions != null }
            return info(typo?.suggestions, textInfo)
        }

        // The default implementation splits words with the platform's iterator, not with the engine's tokenizer.
        override fun onGetSentenceSuggestionsMultiple(
            textInfos: Array<TextInfo>,
            suggestionsLimit: Int,
        ): Array<SentenceSuggestionsInfo> = Array(textInfos.size) { index ->
            val textInfo = textInfos[index]
            val text = textInfo.text
            // TextView keeps a check pending until it gets at least one result, so text without Bengali returns one.
            val words = check(text, suggestionsLimit).ifEmpty { listOf(CheckedWord(0, text.length, null)) }
            SentenceSuggestionsInfo(
                Array(words.size) { info(words[it].suggestions, textInfo) },
                IntArray(words.size) { words[it].start },
                IntArray(words.size) { words[it].end - words[it].start },
            )
        }

        private fun check(text: String, limit: Int): List<CheckedWord> = try {
            SentenceChecker.check(text, limit, settings.strict)
        } catch (error: RuntimeException) {
            Log.e(TAG, "Cannot check spelling", error)
            emptyList()
        }

        private fun info(suggestions: List<String>?, textInfo: TextInfo): SuggestionsInfo {
            val attributes =
                if (suggestions == null) SuggestionsInfo.RESULT_ATTR_IN_THE_DICTIONARY
                else SuggestionsInfo.RESULT_ATTR_LOOKS_LIKE_TYPO
            return SuggestionsInfo(
                attributes,
                suggestions.orEmpty().toTypedArray(),
                textInfo.cookie,
                textInfo.sequence,
            )
        }
    }

    private companion object {
        const val TAG = "BengaliSpellChecker"
    }
}
