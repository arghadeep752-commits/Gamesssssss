package com.arghadeep.autopalax

import android.graphics.Bitmap
import android.os.SystemClock
import android.view.KeyEvent
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.Base64
import kotlin.math.max
import kotlin.math.min

/** Carries out what Claude asks for. The names match relay/functions/palax/tools.ts. */
class Tools(private val hub: Hub) {
    private val stage get() = hub.stage
    private val projects get() = hub.projects
    private val media get() = hub.media

    fun run(tool: String, args: JSONObject): JSONObject = try {
        JSONObject().put("ok", true).put("content", JSONArray(call(tool, args)))
    } catch (e: Exception) {
        failed(
            when (e) {
                is org.json.JSONException -> "Wrong or missing input: ${e.message}"
                is android.os.DeadObjectException -> "The hidden screen was closed by Android in the middle of this. Call get_status."
                else -> e.message ?: e.toString()
            }
        )
    }

    private fun text(text: String) = JSONObject().put("type", "text").put("text", text)
    private fun say(text: String) = listOf(text(text))

    private fun call(tool: String, a: JSONObject): List<JSONObject> = when (tool) {
        "get_status" -> say(status())
        "open_alight_motion" -> {
            stage.launch(a.optBoolean("restart"))
            settle(2500)
            after("screenshot", if (stage.hidden) "Alight Motion is open on its hidden screen." else "Alight Motion is open on the phone's own screen. This phone cannot show apps on a hidden one.")
        }
        "take_screenshot" -> screenshot(a.optJSONArray("region"))
        "read_screen" -> say(read())
        "tap" -> { step(a.put("do", "tap")); after(a.optString("then"), "Tapped.") }
        "swipe" -> { step(a.put("do", "swipe")); after(a.optString("then"), "Done.") }
        "type_text" -> { step(a.put("do", "type")); after(a.optString("then"), "The text is in the field.") }
        "do_steps" -> steps(a)
        "list_media" -> listMedia(a)
        "look_at_media" -> {
            val seen = media.look(media.find(a.getString("id")), a.optDouble("from_s", 0.0), if (a.has("to_s")) a.getDouble("to_s") else null, a.optInt("frames", 9).coerceIn(1, 16))
            listOfNotNull(seen.picture?.let { picture(it, 1f) }, text(seen.text))
        }
        "analyze_sound" -> listen(a)
        "add_media" -> {
            val url = a.getString("url")
            follow(hub.jobs.start("Downloading ${url.substringBefore('?').substringAfterLast('/').ifEmpty { "a file" }.take(60)}") { media.download(url, a.optString("name"), it) }, 75_000)
        }
        "write_project_file" -> {
            val xml = a.getString("xml")
            val file = projects.write(a.getString("name"), xml)
            say("Saved as \"${file.nameWithoutExtension}\".\n" + verdict(xml))
        }
        "edit_project_file" -> editProject(a)
        "read_project_file" -> {
            val all = projects.find(a.getString("name")).readText()
            val from = a.optInt("from").coerceIn(0, all.length)
            val to = min(all.length, from + a.optInt("length", 40_000).coerceIn(100, 100_000))
            say("Characters $from to $to of ${all.length}." + (if (to < all.length) " Go on with from=$to." else "") + "\n\n" + all.substring(from, to))
        }
        "list_project_files" -> {
            val files = projects.list()
            say(if (files.isEmpty()) "No project files yet." else files.joinToString("\n") { "${it.nameWithoutExtension}  ${Job.size(it.length())}  ${java.text.SimpleDateFormat("yyyy-MM-dd HH:mm", java.util.Locale.ROOT).format(it.lastModified())}" })
        }
        "delete_project_file" -> {
            val file = projects.find(a.getString("name"))
            file.delete()
            say("Deleted ${file.nameWithoutExtension}.")
        }
        "open_project_file" -> openProject(a)
        "get_job" -> follow(hub.jobs.get(a.getString("id")) ?: throw Refused("There is no such job."), 80_000)
        else -> throw Refused("This version of Auto Palax does not know \"$tool\". Ask the user to update the app.")
    }

    // ------------------------------------------------------------ looking

    private fun status(): String = buildString {
        val version = stage.motionVersion()
        append(if (version == null) "Alight Motion is not installed. Ask the user to install it from the Play Store.\n" else "Alight Motion $version is installed.\n")
        val helper = Helper.live.value
        when {
            helper == null -> append("The hidden screen is off. Ask the user to open Auto Palax and tap \"Turn on\".\n")
            stage.display < 0 -> append("Ready. Call open_alight_motion.\n")
            else -> {
                val top = runCatching { helper.apps(stage.display).firstOrNull() }.getOrNull()
                append(if (stage.hidden) "Alight Motion has a hidden screen of its own. " else "Alight Motion uses the phone's own screen. ")
                append(
                    when (top) {
                        Stage.MOTION -> "It is open.\n"
                        null -> "It is not open now. Call open_alight_motion.\n"
                        else -> "On top there is $top.\n"
                    }
                )
            }
        }
        append("Screen in screenshots: ${(stage.width / stage.scale).toInt()} x ${(stage.height / stage.scale).toInt()}\n")
        if (!hub.mayReadMedia) append("Auto Palax may not see photos and videos yet. Ask the user to open Auto Palax and tap \"Allow\".\n")
        append("Phone: ${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}, Android ${android.os.Build.VERSION.RELEASE}, battery ${hub.battery()}%, free storage ${Job.size(hub.context.filesDir.usableSpace)}\n")
        append("Project files: ${projects.list().size}")
        val jobs = hub.jobs.running()
        if (jobs.isNotEmpty()) append("\nRunning: ").append(jobs.joinToString(", ") { "${it.id} ${it.title}" })
    }

    private fun screenshot(region: JSONArray?): List<JSONObject> {
        val whole = stage.picture()
        if (region == null) return listOf(picture(whole, stage.scale))
        val s = stage.scale
        val left = (region.getInt(0) * s).toInt().coerceIn(0, whole.width - 2)
        val top = (region.getInt(1) * s).toInt().coerceIn(0, whole.height - 2)
        val right = (region.getInt(2) * s).toInt().coerceIn(left + 2, whole.width)
        val bottom = (region.getInt(3) * s).toInt().coerceIn(top + 2, whole.height)
        val part = Bitmap.createBitmap(whole, left, top, right - left, bottom - top)
        val by = min(4f, 1400f / max(part.width, part.height))
        return listOf(picture(part, 1f / by), text("Enlarged ${"%.1f".format(java.util.Locale.ROOT, by * s)} times. Position on the screen = left + x / ${"%.2f".format(java.util.Locale.ROOT, by * s)}, and the same for y."))
    }

    private fun picture(bitmap: Bitmap, by: Float): JSONObject {
        val sized = if (by == 1f) bitmap else Bitmap.createScaledBitmap(bitmap, (bitmap.width / by).toInt().coerceAtLeast(1), (bitmap.height / by).toInt().coerceAtLeast(1), true)
        val out = ByteArrayOutputStream()
        sized.compress(Bitmap.CompressFormat.JPEG, 82, out)
        return JSONObject().put("type", "image").put("mimeType", "image/jpeg").put("data", Base64.getEncoder().encodeToString(out.toByteArray()))
    }

    private fun read(): String {
        val helper = stage.helper()
        if (stage.display < 0) throw Refused(Stage.CLOSED)
        return helper.read(stage.display, stage.scale)
    }

    private fun settle(maxMs: Int = 1800) = runCatching { stage.helper().settle(300, maxMs) }

    /** What Claude gets to see after an action. */
    private fun after(then: String, done: String): List<JSONObject> {
        if (then == "nothing") return say(done)
        settle()
        // Animations that Android does not report.
        SystemClock.sleep(150)
        return if (then == "text") say("$done\n\n${read()}") else listOf(text(done)) + screenshot(null)
    }

    // ------------------------------------------------------------ doing

    private fun steps(a: JSONObject): List<JSONObject> {
        val list = a.getJSONArray("steps")
        for (i in 0 until list.length()) {
            val one = list.getJSONObject(i)
            try {
                step(one)
            } catch (e: Exception) {
                return listOf(text("Steps 1 to $i are done. Step ${i + 1} (${one.optString("do")}) failed: ${e.message}")).let { if (i == 0) throw Refused("Step 1 failed: ${e.message}") else it + runCatching { screenshot(null) }.getOrDefault(emptyList()) }
            }
            if (i < list.length() - 1 && one.optString("do") != "wait") runCatching { stage.helper().settle(120, 700) }
        }
        return after(a.optString("then"), "All ${list.length()} steps are done.")
    }

    private fun step(a: JSONObject) {
        fun x(key: String) = (a.getInt(key) * stage.scale).also { if (it < 0 || it >= stage.width) throw Refused("$key is outside of the screen.") }
        fun y(key: String) = (a.getInt(key) * stage.scale).also { if (it < 0 || it >= stage.height) throw Refused("$key is outside of the screen.") }
        val hold = a.optInt("hold_ms").coerceIn(0, 5000)
        when (val kind = a.getString("do")) {
            "tap" -> {
                val x = x("x")
                val y = y("y")
                repeat(a.optInt("times", 1).coerceIn(1, 10)) { i ->
                    if (i > 0) SystemClock.sleep(70)
                    stage.gesture(1, floatArrayOf(x, y, x, y), intArrayOf(0, max(hold, 45)))
                }
            }
            "swipe" -> {
                val ms = a.optInt("ms", 400).coerceIn(50, 10_000)
                val x1 = x("x"); val y1 = y("y"); val x2 = x("to_x"); val y2 = y("to_y")
                // The finger rests at the end, so that lists and dials stop where it stops.
                if (hold > 0) stage.gesture(1, floatArrayOf(x1, y1, x1, y1, x2, y2, x2, y2), intArrayOf(0, hold, hold + ms, hold + ms + 120))
                else stage.gesture(1, floatArrayOf(x1, y1, x2, y2, x2, y2), intArrayOf(0, ms, ms + 120))
            }
            "pinch" -> {
                val x = x("x"); val y = y("y")
                val by = a.optDouble("scale", 2.0).toFloat().coerceIn(0.1f, 10f)
                val room = min(min(x, stage.width - x), stage.width * 0.4f).coerceAtLeast(60f)
                val (start, end) = if (by >= 1) room / by to room else room to room * by
                val ms = a.optInt("ms", 500).coerceIn(100, 10_000)
                fun at(d: Float) = listOf((x - d).coerceIn(1f, stage.width - 2f), y, (x + d).coerceIn(1f, stage.width - 2f), y)
                stage.gesture(2, (at(start) + at(end) + at(end)).toFloatArray(), intArrayOf(0, ms, ms + 120))
            }
            "type" -> {
                val said = stage.guard().type(stage.display, a.getString("text"), a.optBoolean("add"))
                if (said.isNotEmpty()) throw Refused(said)
            }
            "key" -> {
                val code = when (a.getString("key")) {
                    "back" -> KeyEvent.KEYCODE_BACK
                    "enter" -> KeyEvent.KEYCODE_ENTER
                    "delete" -> KeyEvent.KEYCODE_DEL
                    else -> throw Refused("Only back, enter and delete are possible.")
                }
                // Back has to work on Google Play too, to leave it.
                val helper = if (code == KeyEvent.KEYCODE_BACK && stage.hidden) stage.helper() else stage.guard()
                helper.key(stage.display, code)
            }
            "wait" -> SystemClock.sleep(a.optInt("ms", 1000).coerceIn(0, 10_000).toLong())
            else -> throw Refused("There is no step \"$kind\".")
        }
    }

    // ------------------------------------------------------------ media

    private fun listMedia(a: JSONObject): List<JSONObject> {
        if (!hub.mayReadMedia) throw Refused("Auto Palax may not see photos and videos yet. Ask the user to open Auto Palax and tap \"Allow\" in the setup list.")
        val kinds = when (a.optString("kind")) {
            "video" -> listOf(Media.Kind.VIDEO)
            "image" -> listOf(Media.Kind.IMAGE)
            "audio" -> listOf(Media.Kind.AUDIO)
            else -> Media.Kind.entries
        }
        val items = media.list(kinds, a.optString("query"), a.optInt("limit", 30).coerceIn(1, 200))
        return say(if (items.isEmpty()) "Nothing found." else items.joinToString("\n") { it.line })
    }

    private fun listen(a: JSONObject): List<JSONObject> {
        val from = a.optDouble("from_s", 0.0)
        val result = media.listen(media.find(a.getString("id")), from, a.optDouble("length_s", 60.0).coerceIn(2.0, 300.0))
        val shift = (from * 1000).toInt()
        return say(buildString {
            append("All times are milliseconds from the start of the file.\n")
            if (result.beats.size > 3) append("Tempo: ${result.bpm} beats per minute\nBeats: ${result.beats.joinToString(" ") { "${it + shift}" }}\n") else append("No steady beat.\n")
            append("Strongest hits: ${result.hits.joinToString(" ") { "${it + shift}" }.ifEmpty { "none" }}\n")
            append("Loudness in dB, for each ${result.loudnessStepMs / 1000} seconds: ${result.loudness.joinToString(" ")}")
        })
    }

    private fun follow(job: Job, ms: Long): List<JSONObject> {
        job.await(ms)
        if (job.state == Job.State.FAILED) throw Refused(job.describe())
        return say(job.describe())
    }

    // ------------------------------------------------------------ project files

    private fun verdict(xml: String): String {
        val result = projects.check(xml)
        return "Contents: ${result.summary}.\n" + if (result.problems.isEmpty()) "No mistakes found. Next: open_project_file." else "Problems:\n" + result.problems.joinToString("\n") { "- $it" }
    }

    private fun editProject(a: JSONObject): List<JSONObject> {
        val name = a.getString("name")
        var xml = projects.find(name).readText()
        val edits = a.getJSONArray("edits")
        for (i in 0 until edits.length()) {
            val edit = edits.getJSONObject(i)
            val find = edit.getString("find")
            if (find.isEmpty()) throw Refused("Edit ${i + 1}: \"find\" is empty. Nothing was changed.")
            val count = xml.windowedCount(find)
            if (count == 0) throw Refused("Edit ${i + 1}: this text is not in the file: ${find.take(120)}. Nothing was changed.")
            if (count > 1 && !edit.optBoolean("all")) throw Refused("Edit ${i + 1}: this text is there $count times: ${find.take(120)}. Give more of the text around it, or use all. Nothing was changed.")
            xml = xml.replace(find, edit.getString("replace"))
        }
        projects.write(name, xml)
        return say("Changed.\n" + verdict(xml))
    }

    private fun String.windowedCount(part: String): Int {
        var count = 0
        var at = indexOf(part)
        while (at >= 0) {
            count++
            at = indexOf(part, at + part.length)
        }
        return count
    }

    private fun openProject(a: JSONObject): List<JSONObject> {
        val file = projects.find(a.getString("name"))
        val checked = projects.check(file.readText())
        if (checked.problems.any { it.startsWith("The XML cannot be read") }) throw Refused(checked.problems.first { it.startsWith("The XML cannot be read") })
        if (!stage.installed()) throw Refused("Alight Motion is not installed.")
        stage.open()
        if (!stage.running()) stage.launch(false)
        val words = projects.opening(file)
            ?: throw Refused("This version of Alight Motion does not take project files from other apps. Build the project by tapping instead, with the guide \"app\".")
        val said = stage.helper().start(stage.display, words)
        if (said.contains("Error", true) || said.contains("Exception")) throw Refused("Alight Motion did not take the file. Android said: ${said.take(400)}")
        SystemClock.sleep(1200)
        settle(5000)
        return after(a.optString("then"), "Alight Motion got \"${file.nameWithoutExtension}\" (${checked.summary}). Check on the screen whether it was imported.")
    }

    companion object {
        fun failed(text: String): JSONObject = JSONObject().put("ok", false).put("content", JSONArray(listOf(JSONObject().put("type", "text").put("text", text))))

        /** One line for the user about what Claude does. */
        fun describe(tool: String, a: JSONObject): String = when (tool) {
            "get_status" -> "Checks the phone"
            "open_alight_motion" -> "Opens Alight Motion"
            "take_screenshot", "read_screen" -> "Looks at the screen"
            "tap" -> if (a.optInt("hold_ms") > 300) "Presses and holds" else "Taps"
            "swipe" -> "Moves something"
            "type_text" -> "Types \"${a.optString("text").take(40)}\""
            "do_steps" -> "Does ${a.optJSONArray("steps")?.length() ?: 0} steps"
            "list_media" -> "Looks through your media"
            "look_at_media" -> "Watches a clip"
            "analyze_sound" -> "Listens for the beats"
            "add_media" -> "Downloads a file"
            "write_project_file" -> "Writes the project \"${a.optString("name")}\""
            "edit_project_file" -> "Changes the project \"${a.optString("name")}\""
            "read_project_file", "list_project_files" -> "Reads project files"
            "delete_project_file" -> "Deletes the project file \"${a.optString("name")}\""
            "open_project_file" -> "Opens \"${a.optString("name")}\" in Alight Motion"
            else -> "Waits for a download"
        }
    }
}
