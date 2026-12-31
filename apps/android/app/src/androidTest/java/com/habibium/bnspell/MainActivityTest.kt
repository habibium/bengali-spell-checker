package com.habibium.bnspell

import android.view.View
import android.widget.TextView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.google.android.material.chip.Chip
import com.google.android.material.chip.ChipGroup
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class MainActivityTest {
    private val settings = Settings(InstrumentationRegistry.getInstrumentation().targetContext)

    @Before
    @After
    fun reset() {
        settings.language = "bn"
        settings.words = emptyList()
    }

    @Test
    fun opensInBothLanguages() {
        for ((language, name) in listOf("bn" to "বাংলা স্পেল চেকার", "en" to "Bangla Spell Checker")) {
            settings.language = language
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                scenario.onActivity { activity ->
                    assertEquals(name, activity.title)
                    assertEquals(if (language == "bn") "২" else "2", activity.findViewById<TextView>(R.id.example_button).text)
                }
            }
        }
    }

    @Test
    fun removesAWord() {
        settings.words = listOf("কখগ", "ঘঙ")
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                val words = activity.findViewById<ChipGroup>(R.id.words)
                assertEquals(View.VISIBLE, words.visibility)
                assertTrue((words.getChildAt(0) as Chip).performCloseIconClick())
                assertEquals(listOf("ঘঙ"), settings.words)
                assertEquals(1, words.childCount)
            }
        }
    }
}
