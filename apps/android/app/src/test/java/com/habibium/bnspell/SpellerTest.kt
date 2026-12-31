package com.habibium.bnspell

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Runs the desktop build of the native library through the real JNI exports. */
class SpellerTest {
    private fun typos(text: String, strict: Boolean = true) = Speller.mistakes(text, strict).map { it.word }

    @Test
    fun findsATypoAndItsPlace() {
        assertEquals(listOf(Mistake("শুন্য", listOf(5 until 10))), Speller.mistakes("ঘরটা শুন্য", true))
        assertEquals("শূন্য", Speller.suggest("শুন্য", true).first())
    }

    @Test
    fun aRepeatedTypoIsOneMistake() {
        assertEquals(listOf(Mistake("শুন্য", listOf(0 until 5, 10 until 15))), Speller.mistakes("শুন্য ঘর, শুন্য", true))
    }

    @Test
    fun offsetsAreStringIndexes() {
        val text = "😀 Hello 👩‍💻 শুন্য!"
        assertEquals("শুন্য", text.substring(Speller.mistakes(text, true).single().places.single()))
    }

    @Test
    fun halfASurrogatePairKeepsOffsets() {
        assertEquals(listOf("শুন্য"), typos("\uDE00 শুন্য \uD83D"))
    }

    @Test
    fun strictModeFlagsVariants() {
        assertEquals(listOf("আরো"), typos("আরো ভাত"))
        assertEquals(emptyList<String>(), typos("আরো ভাত", strict = false))
        assertEquals("আরও", Speller.suggest("আরো", true).first())
    }

    @Test
    fun textWithoutBengaliHasNoMistakes() {
        assertTrue(typos("Hello wrold 123").isEmpty())
        assertTrue(typos("").isEmpty())
    }

    @Test
    fun personalWordsAreAccepted() {
        try {
            NativeChecker.setPersonalWords("কখগঘঙ\nশুন্য".toCharArray())
            assertTrue(typos("কখগঘঙ শুন্য").isEmpty())
        } finally {
            NativeChecker.setPersonalWords(CharArray(0))
        }
        assertEquals(listOf("কখগঘঙ", "শুন্য"), typos("কখগঘঙ শুন্য"))
    }

    @Test
    fun rawResultHasThreeNumbersPerWord() {
        assertArrayEquals(intArrayOf(0, 4, 0, 5, 10, 1), NativeChecker.check("ঘরটা শুন্য".toCharArray(), true))
    }
}
