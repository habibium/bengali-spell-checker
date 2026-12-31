package com.habibium.bnspell

import android.content.Context
import android.content.SharedPreferences
import androidx.core.content.edit

class Settings(context: Context) {
    private val preferences = context.getSharedPreferences("settings", Context.MODE_PRIVATE)

    var strict: Boolean
        get() = preferences.getBoolean("strict", true)
        set(value) = preferences.edit { putBoolean("strict", value) }

    /** The app's own language, `bn` or `en`. Bengali unless the user switches, whatever the phone uses. */
    var language: String
        get() = preferences.getString("language", null) ?: "bn"
        set(value) = preferences.edit { putString("language", value) }

    /** Words the user told us not to flag, newest first. */
    var words: List<String>
        get() = preferences.getString("words", null).orEmpty().lines().filter(String::isNotEmpty)
        set(value) = preferences.edit { putString("words", value.distinct().joinToString("\n")) }

    /** Where the user dragged the button to: its side, and its height above the keyboard in dp. */
    var buttonOnLeft: Boolean
        get() = preferences.getBoolean("button_left", false)
        set(value) = preferences.edit { putBoolean("button_left", value) }

    var buttonHeight: Int
        get() = preferences.getInt("button_height", DEFAULT_BUTTON_HEIGHT)
        set(value) = preferences.edit { putInt("button_height", value) }

    fun listen(listener: SharedPreferences.OnSharedPreferenceChangeListener) =
        preferences.registerOnSharedPreferenceChangeListener(listener)

    fun stopListening(listener: SharedPreferences.OnSharedPreferenceChangeListener) =
        preferences.unregisterOnSharedPreferenceChangeListener(listener)

    private companion object {
        /** Clears the send button that most chat apps keep right above the keyboard. */
        const val DEFAULT_BUTTON_HEIGHT = 84
    }
}
