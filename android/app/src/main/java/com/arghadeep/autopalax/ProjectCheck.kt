package com.arghadeep.autopalax

import org.xml.sax.Attributes
import org.xml.sax.InputSource
import org.xml.sax.SAXParseException
import org.xml.sax.helpers.DefaultHandler
import java.io.StringReader
import javax.xml.parsers.SAXParserFactory

/** Looks for mistakes in a project file before Alight Motion gets it. */
object ProjectCheck {
    class Result(val summary: String, val problems: List<String>, val title: String, val media: List<String>)

    private val LAYERS = setOf("shape", "text", "audio", "embedScene", "image", "video", "nullobj", "camera", "drawing")

    fun check(xml: String, exists: (String) -> Boolean = { true }): Result {
        val problems = LinkedHashSet<String>()
        val media = LinkedHashSet<String>()
        val kinds = LinkedHashMap<String, Int>()
        var title = ""
        var size = ""
        var total = 0L
        var lastEnd = 0L
        val ids = HashSet<String>()
        val path = ArrayDeque<String>()
        // A scene inside a group counts its own ids.
        var scenes = 0
        val names = ArrayDeque<String>()

        fun complain(text: String) { if (problems.size < 25) problems += text }

        try {
            SAXParserFactory.newInstance().newSAXParser().parse(InputSource(StringReader(xml.trim())), object : DefaultHandler() {
                override fun startElement(uri: String?, local: String?, name: String, a: Attributes) {
                    if (path.isEmpty() && name != "scene") complain("The outermost element is <$name>. It has to be <scene>.")
                    path.addLast(name)
                    when (name) {
                        "scene" -> if (scenes++ == 0) {
                            title = a.getValue("title").orEmpty()
                            size = "${a.getValue("width")} x ${a.getValue("height")}, ${a.getValue("fps")} fps"
                            for (need in listOf("title", "width", "height", "totalTime", "fps")) if (a.getValue(need).isNullOrEmpty()) complain("<scene> has no $need.")
                            total = a.getValue("totalTime")?.toLongOrNull() ?: 0
                        }
                        "kf" -> {
                            val t = a.getValue("t")?.toDoubleOrNull()
                            if (t == null || a.getValue("v") == null) complain("A <kf> in ${names.lastOrNull() ?: "the scene"} has no t or no v.")
                            else if (t < -0.5 || t > 1.5) complain("A <kf> in ${names.lastOrNull() ?: "the scene"} has t=\"${a.getValue("t")}\". It is a fraction of the layer from 0 to 1, not a time.")
                        }
                    }
                    if (name in LAYERS) {
                        kinds.merge(name, 1, Int::plus)
                        val label = a.getValue("label")?.takeIf { it.isNotEmpty() } ?: "<$name id=\"${a.getValue("id")}\">"
                        names.addLast(label)
                        val id = a.getValue("id")
                        if (id.isNullOrEmpty()) complain("$label has no id.") else if (!ids.add("$scenes/$id")) complain("The id $id is used twice, last by $label.")
                        val start = a.getValue("startTime")?.toLongOrNull()
                        val end = a.getValue("endTime")?.toLongOrNull()
                        if (start == null || end == null) complain("$label needs startTime and endTime in whole milliseconds.")
                        else {
                            if (end <= start) complain("$label ends at $end, but starts at $start.")
                            if (scenes == 1) lastEnd = maxOf(lastEnd, end)
                        }
                    }
                    for (key in listOf("fillVideo", "fillImage", "src", "uri")) a.getValue(key)?.takeIf { it.startsWith("content://") }?.let { media += it }
                }

                override fun endElement(uri: String?, local: String?, name: String) {
                    path.removeLastOrNull()
                    if (name in LAYERS) names.removeLastOrNull()
                }

                override fun resolveEntity(publicId: String?, systemId: String?) = InputSource(StringReader(""))
            })
        } catch (e: SAXParseException) {
            complain("The XML cannot be read at line ${e.lineNumber}, column ${e.columnNumber}: ${e.message}")
        } catch (e: org.xml.sax.SAXException) {
            complain("The XML cannot be read: ${e.message}")
        }
        if (total > 0 && lastEnd > total) complain("Layers go on until $lastEnd ms, but totalTime is $total.")
        for (address in media) if (!exists(address)) complain("There is no media at $address. Take the address from list_media.")
        val layers = if (kinds.isEmpty()) "no layers" else kinds.entries.joinToString(", ") { "${it.value} ${it.key}" }
        return Result("\"$title\", $size, ${total / 1000.0} s, $layers", problems.toList(), title, media.toList())
    }
}
