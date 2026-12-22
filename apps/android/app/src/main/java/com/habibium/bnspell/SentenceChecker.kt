package com.habibium.bnspell

/** [suggestions] is null when the word is correct. */
data class CheckedWord(val start: Int, val end: Int, val suggestions: List<String>?)

object SentenceChecker {
    private const val CACHE_SIZE = 256

    private data class Query(val word: String, val limit: Int, val strict: Boolean)

    // An editor resends the whole sentence after each pause in typing, so the same typo comes back many times.
    private val cache = object : LinkedHashMap<Query, List<String>>(CACHE_SIZE, 0.75f, true) {
        override fun removeEldestEntry(eldest: Map.Entry<Query, List<String>>) = size > CACHE_SIZE
    }

    fun check(text: String, limit: Int, strict: Boolean): List<CheckedWord> {
        val flat = NativeChecker.check(text.toCharArray(), strict)
        return List(flat.size / 3) { index ->
            val start = flat[index * 3]
            val end = flat[index * 3 + 1]
            val misspelled = flat[index * 3 + 2] != 0
            CheckedWord(start, end, if (misspelled) suggest(text.substring(start, end), limit, strict) else null)
        }
    }

    private fun suggest(word: String, limit: Int, strict: Boolean): List<String> {
        val query = Query(word, limit, strict)
        synchronized(cache) { cache[query] }?.let { return it }
        val suggestions = NativeChecker.suggest(word.toCharArray(), limit, strict).asList()
        synchronized(cache) { cache[query] = suggestions }
        return suggestions
    }
}
