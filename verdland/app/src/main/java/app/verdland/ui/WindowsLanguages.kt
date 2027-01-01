package app.verdland.ui

import java.util.Locale

/** The languages of Windows, named as on Microsoft's download page. */
object WindowsLanguages {
    private const val US = "English (United States)"
    private const val INTERNATIONAL = "English International"
    private val byCode = mapOf(
        "ar" to "Arabic", "bg" to "Bulgarian", "hr" to "Croatian", "cs" to "Czech", "da" to "Danish", "nl" to "Dutch", "et" to "Estonian",
        "fi" to "Finnish", "fr" to "French", "de" to "German", "el" to "Greek", "he" to "Hebrew", "iw" to "Hebrew", "hu" to "Hungarian",
        "it" to "Italian", "ja" to "Japanese", "ko" to "Korean", "lv" to "Latvian", "lt" to "Lithuanian", "nb" to "Norwegian", "no" to "Norwegian",
        "pl" to "Polish", "pt" to "Portuguese", "ro" to "Romanian", "ru" to "Russian", "sr" to "Serbian Latin", "sk" to "Slovak", "sl" to "Slovenian",
        "es" to "Spanish", "sv" to "Swedish", "th" to "Thai", "tr" to "Turkish", "uk" to "Ukrainian",
    )
    val all = (byCode.values + listOf(US, INTERNATIONAL, "Brazilian Portuguese", "Chinese Simplified", "Chinese Traditional", "French Canadian", "Spanish (Mexico)")).distinct().sorted()

    fun forPhone(l: Locale = Locale.getDefault()): String = when {
        l.language == "zh" -> if (l.script == "Hant" || l.country in setOf("TW", "HK", "MO")) "Chinese Traditional" else "Chinese Simplified"
        l.language == "pt" && l.country == "BR" -> "Brazilian Portuguese"
        l.language == "fr" && l.country == "CA" -> "French Canadian"
        l.language == "es" && l.country !in setOf("ES", "") -> "Spanish (Mexico)"
        l.language == "en" && l.country in setOf("US", "CA", "PH", "") -> US
        else -> byCode[l.language] ?: INTERNATIONAL
    }
}
