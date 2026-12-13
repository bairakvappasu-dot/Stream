package com.lagradost.cloudstream3.utils

object SubtitleHelper {
    private val langMap = mapOf(
        "english" to "en",
        "tamil" to "ta",
        "hindi" to "hi",
        "telugu" to "te",
        "malayalam" to "ml",
        "kannada" to "kn",
        "bengali" to "bn",
        "spanish" to "es",
        "french" to "fr",
        "german" to "de",
        "japanese" to "ja",
        "korean" to "ko",
        "chinese" to "zh",
        "arabic" to "ar",
        "russian" to "ru",
        "portuguese" to "pt",
        "italian" to "it",
        "indonesian" to "id",
        "turkish" to "tr",
    )

    fun fromCodeToLangTagIETF(code: String?): String? {
        val clean = code?.trim()?.lowercase()?.takeIf { it.length in 2..3 } ?: return null
        return clean
    }

    fun fromLanguageToTagIETF(lang: String?, loose: Boolean = true): String? {
        val clean = lang?.trim()?.lowercase() ?: return null
        return langMap[clean] ?: if (loose && clean.length in 2..3) clean else null
    }
}
