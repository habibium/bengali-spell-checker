package com.habibium.bnspell

import android.content.ContentResolver
import android.database.ContentObserver
import android.provider.UserDictionary.Words
import android.util.Log

/**
 * The phone's own personal dictionary, where "Add to dictionary" in the suggestion list saves words.
 *
 * Android lets the active spell checker read it without a permission.
 */
class PersonalDictionary(private val resolver: ContentResolver) {
    // Without a handler, changes arrive on a binder thread, which may block on the query.
    private val observer = object : ContentObserver(null) {
        override fun onChange(selfChange: Boolean) = sync()
    }

    fun start() {
        try {
            resolver.registerContentObserver(Words.CONTENT_URI, true, observer)
        } catch (error: SecurityException) {
            Log.w(TAG, "Cannot watch the personal dictionary", error)
        }
    }

    fun stop() = resolver.unregisterContentObserver(observer)

    @Synchronized
    fun sync() {
        val words = StringBuilder()
        try {
            resolver.query(Words.CONTENT_URI, arrayOf(Words.WORD), null, null, null)?.use { cursor ->
                while (cursor.moveToNext()) words.append(cursor.getString(0).orEmpty()).append('\n')
            }
            NativeChecker.setPersonalWords(words.toString().toCharArray())
        } catch (error: RuntimeException) {
            Log.w(TAG, "Cannot read the personal dictionary", error)
        }
    }

    private companion object {
        const val TAG = "PersonalDictionary"
    }
}
