package com.habibium.bnspell

/** A misspelled word and every place it appears in the text. */
data class Mistake(val word: String, val places: List<IntRange>)

object Speller {
    private const val CACHE_SIZE = 256
    private const val SUGGESTIONS = 3

    private data class Query(val word: String, val strict: Boolean)

    // The same text is checked again after each pause in typing, so the same typo comes back many times.
    private val cache = object : LinkedHashMap<Query, List<String>>(CACHE_SIZE, 0.75f, true) {
        override fun removeEldestEntry(eldest: Map.Entry<Query, List<String>>) = size > CACHE_SIZE
    }

    fun mistakes(text: String, strict: Boolean): List<Mistake> {
        val flat = NativeChecker.check(text.toCharArray(), strict)
        return (flat.indices step 3)
            .filter { flat[it + 2] != 0 }
            .map { flat[it] until flat[it + 1] }
            .groupBy(text::substring)
            .map { (word, places) -> Mistake(word, places) }
    }

    fun suggest(word: String, strict: Boolean): List<String> {
        val query = Query(word, strict)
        synchronized(cache) { cache[query] }?.let { return it }
        val suggestions = NativeChecker.suggest(word.toCharArray(), SUGGESTIONS, strict).asList()
        synchronized(cache) { cache[query] = suggestions }
        return suggestions
    }
}
