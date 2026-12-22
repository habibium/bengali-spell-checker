package com.habibium.bnspell

/**
 * The Rust engine. Every call throws [RuntimeException] when the native side fails.
 *
 * Text crosses as a [CharArray] because a `String` holding half a surrogate pair does not survive JNI.
 */
object NativeChecker {
    init {
        System.loadLibrary("bengali_spell_checker_android")
    }

    /** Loads the dictionary. Later calls return at once. */
    @JvmStatic
    external fun load()

    /** Every Bengali word in [text] as `[start, end, misspelled, …]`. */
    @JvmStatic
    external fun check(text: CharArray, strict: Boolean): IntArray

    @JvmStatic
    external fun suggest(word: CharArray, limit: Int, strict: Boolean): Array<String>

    /** Replaces the personal words with the Bengali words in [words]. */
    @JvmStatic
    external fun setPersonalWords(words: CharArray)
}
