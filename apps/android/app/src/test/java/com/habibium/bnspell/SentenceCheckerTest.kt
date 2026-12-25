package com.habibium.bnspell

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

/** Runs the desktop build of the native library through the real JNI exports. */
class SentenceCheckerTest {
    private fun typos(text: String, strict: Boolean = true) =
        SentenceChecker.check(text, 5, strict)
            .filter { it.suggestions != null }
            .map { text.substring(it.start, it.end) }

    @Test
    fun reportsCorrectWordsAndTypos() {
        val words = SentenceChecker.check("ঘরটা শুন্য", 5, true)
        assertEquals(listOf(0 to 4, 5 to 10), words.map { it.start to it.end })
        assertEquals(null, words[0].suggestions)
        assertEquals("শূন্য", words[1].suggestions!!.first())
    }

    @Test
    fun offsetsAreStringIndexes() {
        val text = "😀 Hello 👩‍💻 শুন্য!"
        assertEquals(listOf("শুন্য"), typos(text))
    }

    @Test
    fun halfASurrogatePairKeepsOffsets() {
        assertEquals(listOf("শুন্য"), typos("\uDE00 শুন্য \uD83D"))
    }

    @Test
    fun strictModeFlagsVariants() {
        assertEquals(listOf("আরো"), typos("আরো ভাত"))
        assertEquals(emptyList<String>(), typos("আরো ভাত", strict = false))
        assertEquals("আরও", SentenceChecker.check("আরো", 5, true).single().suggestions!!.first())
    }

    @Test
    fun limitIsRespectedAfterACachedAnswer() {
        assertTrue(SentenceChecker.check("শুন্য", 5, true).single().suggestions!!.size > 1)
        assertEquals(1, SentenceChecker.check("শুন্য", 1, true).single().suggestions!!.size)
    }

    @Test
    fun textWithoutBengaliHasNoWords() {
        assertTrue(SentenceChecker.check("Hello 123", 5, true).isEmpty())
        assertTrue(SentenceChecker.check("", 5, true).isEmpty())
    }

    @Test
    fun personalWordsAreAcceptedUntilRemoved() {
        try {
            NativeChecker.setPersonalWords("বনস্পেলার\nOK".toCharArray())
            assertEquals(emptyList<String>(), typos("বনস্পেলার"))
        } finally {
            NativeChecker.setPersonalWords(CharArray(0))
        }
        assertEquals(listOf("বনস্পেলার"), typos("বনস্পেলার"))
    }

    @Test
    fun aNativeFailureIsAnExceptionNotACrash() {
        val check = NativeChecker::class.java.getMethod("check", CharArray::class.java, Boolean::class.java)
        val error = assertThrows(java.lang.reflect.InvocationTargetException::class.java) {
            check.invoke(null, null, true)
        }
        assertTrue(error.cause is RuntimeException)
        assertArrayEquals(intArrayOf(0, 3, 0), NativeChecker.check("ভাত".toCharArray(), true))
    }
}
