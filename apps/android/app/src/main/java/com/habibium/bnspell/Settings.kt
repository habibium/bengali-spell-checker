package com.habibium.bnspell

import android.content.Context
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
}
