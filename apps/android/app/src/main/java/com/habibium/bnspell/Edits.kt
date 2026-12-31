package com.habibium.bnspell

/** Replaces [start] until [end] with [text]. Indexes count in the text before any edit. */
data class Edit(val start: Int, val end: Int, val text: String) {
    val growth get() = text.length - (end - start)
}

/** Edits of one text. They must not overlap. */
class Edits(edits: List<Edit>) {
    val ordered = edits.sortedBy { it.start }

    fun applyTo(text: String): String = buildString {
        var from = 0
        for (edit in ordered) {
            append(text, from, edit.start).append(edit.text)
            from = edit.end
        }
        append(text, from, text.length)
    }

    /** Where a cursor at [index] ends up. Inside a replaced word, it moves to the end of the new word. */
    fun move(index: Int): Int {
        var shift = 0
        for (edit in ordered) {
            if (edit.end <= index) shift += edit.growth
            else if (edit.start < index) return edit.start + shift + edit.text.length
        }
        return index + shift
    }

    /** The edits that turn the result back into [text]. */
    fun undo(text: String): Edits {
        var shift = 0
        return Edits(ordered.map { edit ->
            val start = edit.start + shift
            shift += edit.growth
            Edit(start, start + edit.text.length, text.substring(edit.start, edit.end))
        })
    }
}
