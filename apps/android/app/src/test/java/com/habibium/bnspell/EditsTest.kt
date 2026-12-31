package com.habibium.bnspell

import org.junit.Assert.assertEquals
import org.junit.Test

class EditsTest {
    private val text = "ab cdef gh"
    private val edits = Edits(listOf(Edit(8, 10, "x"), Edit(0, 2, "12345")))

    @Test
    fun appliesInAnyOrder() = assertEquals("12345 cdef x", edits.applyTo(text))

    @Test
    fun undoRestoresTheText() = assertEquals(text, edits.undo(text).applyTo(edits.applyTo(text)))

    @Test
    fun undoOfNeighboursRestoresTheText() {
        val joined = Edits(listOf(Edit(0, 2, ""), Edit(2, 3, "--"), Edit(3, 7, "y")))
        assertEquals("--y gh", joined.applyTo(text))
        assertEquals(text, joined.undo(text).applyTo("--y gh"))
    }

    @Test
    fun theCursorStaysAtTheSameLetter() {
        assertEquals(0, edits.move(0))
        assertEquals(5, edits.move(1))
        assertEquals(5, edits.move(2))
        assertEquals(7, edits.move(4))
        assertEquals(12, edits.move(10))
    }
}
