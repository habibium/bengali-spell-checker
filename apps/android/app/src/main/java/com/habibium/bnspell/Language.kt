package com.habibium.bnspell

import android.content.Context
import android.content.res.Configuration
import java.util.Locale

fun Context.inLanguage(language: String): Context =
    createConfigurationContext(Configuration(resources.configuration).apply { setLocale(Locale.forLanguageTag(language)) })

/** The number in the digits of [language]. */
fun Int.inDigitsOf(language: String): String =
    if (language != "bn") toString() else toString().map { if (it in '0'..'9') '০' + (it - '0') else it }.joinToString("")
