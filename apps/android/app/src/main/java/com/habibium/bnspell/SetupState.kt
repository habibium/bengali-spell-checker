package com.habibium.bnspell

import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.provider.Settings.Secure
import android.view.textservice.SentenceSuggestionsInfo
import android.view.textservice.SpellCheckerSession.SpellCheckerSessionListener
import android.view.textservice.SuggestionsInfo
import android.view.textservice.TextServicesManager

enum class SetupState {
    /** Another spell checker is selected, or spell checking is off. */
    NOT_SELECTED,

    /** We are selected, but the phone's language is not Bengali and no language was picked, so apps get no checker. */
    LANGUAGE_MISSING,

    READY;

    companion object {
        fun read(context: Context): SetupState {
            val manager = context.getSystemService(Context.TEXT_SERVICES_MANAGER_SERVICE) as? TextServicesManager
                ?: return NOT_SELECTED
            if (!isSelected(context, manager)) return NOT_SELECTED
            // This returns null exactly when a TextView would get no session either.
            val session = manager.newSpellCheckerSession(null, null, IgnoreResults, true) ?: return LANGUAGE_MISSING
            session.close()
            return READY
        }

        private fun isSelected(context: Context, manager: TextServicesManager): Boolean {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                return manager.isSpellCheckerEnabled &&
                    manager.currentSpellCheckerInfo?.packageName == context.packageName
            }
            // These keys are hidden, but readable, and there is no public API before Android 12.
            val resolver = context.contentResolver
            val selected = Secure.getString(resolver, "selected_spell_checker").orEmpty()
            return Secure.getInt(resolver, "spell_checker_enabled", 1) != 0 &&
                ComponentName.unflattenFromString(selected)?.packageName == context.packageName
        }
    }

    private object IgnoreResults : SpellCheckerSessionListener {
        @Deprecated("Deprecated in Java")
        override fun onGetSuggestions(results: Array<SuggestionsInfo>?) = Unit

        override fun onGetSentenceSuggestions(results: Array<SentenceSuggestionsInfo>?) = Unit
    }
}
