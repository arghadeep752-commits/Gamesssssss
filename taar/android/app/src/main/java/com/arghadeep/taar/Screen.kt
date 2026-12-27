package com.arghadeep.taar

import org.xml.sax.Attributes
import org.xml.sax.InputSource
import org.xml.sax.helpers.DefaultHandler
import java.io.StringReader
import javax.xml.parsers.SAXParserFactory
import kotlin.math.max
import kotlin.math.roundToInt

/** Turns Android's description of a screen into short lines, with positions measured in the screenshot. */
object Screen {
    private const val LONGEST = 1280
    private const val MAX_LINES = 220
    private val BOUNDS = Regex("\\[(-?\\d+),(-?\\d+)]\\[(-?\\d+),(-?\\d+)]")

    /** How much smaller than the real screen the screenshots are. */
    fun scale(width: Int, height: Int): Float = max(1f, max(width, height) / LONGEST.toFloat())

    fun describe(xml: String, scale: Float): String {
        val lines = ArrayList<String>()
        var app = ""
        var keyboard = false
        SAXParserFactory.newInstance().newSAXParser().parse(InputSource(StringReader(xml.substring(xml.indexOf('<').coerceAtLeast(0)))), object : DefaultHandler() {
            override fun startElement(uri: String?, local: String?, name: String?, a: Attributes) {
                val b = BOUNDS.matchEntire(a.getValue("bounds") ?: return)?.groupValues?.drop(1)?.map { it.toInt() } ?: return
                if (app.isEmpty()) app = a.getValue("package") ?: ""
                if (b[2] <= b[0] || b[3] <= b[1]) return
                fun yes(key: String) = a.getValue(key) == "true"
                val text = a.getValue("text").orEmpty().trim()
                val label = a.getValue("content-desc").orEmpty().trim()
                val kind = a.getValue("class").orEmpty().substringAfterLast('.')
                val field = kind.contains("EditText") || kind.contains("AutoComplete")
                val pressable = yes("clickable") || yes("checkable")
                if (text.isEmpty() && label.isEmpty() && !pressable && !field && !yes("scrollable")) return
                if (field && yes("focused")) keyboard = true
                val words = listOf(text, label).filter { it.isNotEmpty() }.distinct().joinToString(" / ") { it.replace('\n', ' ').take(200) }
                val marks = buildList {
                    if (field) add(if (yes("password")) "password field" else "text field")
                    else if (kind.contains("Switch") || kind.contains("CheckBox") || kind.contains("RadioButton") || yes("checkable")) add(if (yes("checked")) "switched on" else "switched off")
                    else if (pressable) add("button")
                    if (yes("scrollable")) add("can scroll")
                    if (yes("selected")) add("selected")
                    if (a.getValue("enabled") == "false") add("disabled")
                }
                val id = a.getValue("resource-id").orEmpty().substringAfterLast('/')
                val x = ((b[0] + b[2]) / 2 / scale).roundToInt()
                val y = ((b[1] + b[3]) / 2 / scale).roundToInt()
                lines += "($x, $y) " + (if (words.isEmpty()) (if (id.isEmpty()) kind else "$kind $id") else "\"$words\"") + (if (marks.isEmpty()) "" else "  [${marks.joinToString(", ")}]")
            }
        })
        val shown = lines.distinct()
        return buildString {
            append("App: ").append(app.ifEmpty { "unknown" })
            if (keyboard) append(". A text field has the cursor")
            append(".\n")
            if (shown.isEmpty()) append("Nothing readable here. Use take_screenshot.")
            append(shown.take(MAX_LINES).joinToString("\n"))
            if (shown.size > MAX_LINES) append("\n(${shown.size - MAX_LINES} more left out)")
        }
    }
}
