package com.arghadeep.taar

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import com.arghadeep.taar.engine.AdbDevice
import com.arghadeep.taar.engine.AdbDevice.Companion.quote
import com.arghadeep.taar.engine.Fastboot
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Base64
import java.util.zip.GZIPInputStream
import java.util.zip.ZipFile

/** Carries out what Claude asks for. The names match relay/supabase/functions/taar/tools.ts. */
class Tools(private val hub: Hub) {
    private val cable get() = hub.cable
    private val store get() = hub.store
    @Volatile private var scale = 0f

    class Refused(message: String) : IOException(message)

    fun run(tool: String, args: JSONObject): JSONObject = try {
        JSONObject().put("ok", true).put("content", JSONArray(call(tool, args)))
    } catch (e: Exception) {
        val text = if (e is org.json.JSONException) "Wrong or missing input: ${e.message}" else e.message ?: e.toString()
        JSONObject().put("ok", false).put("content", JSONArray(listOf(text(text))))
    }

    private fun text(text: String) = JSONObject().put("type", "text").put("text", text)
    private fun say(text: String) = listOf(text(text))

    private fun call(tool: String, a: JSONObject): List<JSONObject> = when (tool) {
        "get_status" -> status()
        "take_screenshot" -> screenshot()
        "read_screen" -> readScreen()
        "tap" -> {
            val (x, y) = point(a, "x", "y")
            val hold = a.optInt("hold_ms")
            input(if (hold > 0) "swipe $x $y $x $y $hold" else "tap $x $y", "Tapped.")
        }
        "swipe" -> {
            val (x1, y1) = point(a, "x1", "y1")
            val (x2, y2) = point(a, "x2", "y2")
            input("swipe $x1 $y1 $x2 $y2 ${a.optInt("ms", 300).coerceIn(50, 10_000)}", "Swiped.")
        }
        "type_text" -> type(a.getString("text"), a.optBoolean("enter"))
        "press_key" -> input("keyevent ${keyCode(a.getString("key"))}", "Pressed.")
        "run_shell" -> shell(a)
        "list_apps" -> {
            val out = cable.device().shell("pm list packages" + if (a.optBoolean("system")) "" else " -3").text
            val names = out.lines().map { it.removePrefix("package:").trim() }.filter { it.isNotEmpty() && it.contains(a.optString("query"), true) }.sorted()
            say(if (names.isEmpty()) "No app found." else names.joinToString("\n"))
        }
        "open_app" -> {
            val name = a.getString("package")
            if (!name.matches(Regex("[A-Za-z0-9_.]+"))) throw Refused("\"$name\" is not a package name.")
            val out = cable.device().shell("monkey -p $name -c android.intent.category.LAUNCHER 1 2>&1").text
            if (out.contains("No activities found")) throw Refused("$name is not installed or has nothing to open.")
            say("Opened $name.")
        }
        "install_app" -> install(saved(a))
        "read_file" -> readFile(a.getString("path"))
        "write_file" -> {
            val bytes = a.getString("content").toByteArray()
            cable.device().push(bytes.inputStream(), a.getString("path"))
            say("Wrote ${bytes.size} bytes to ${a.getString("path")}.")
        }
        "copy_from_phone" -> copyFrom(a.getString("path"), a.optString("name"))
        "copy_to_phone" -> copyTo(saved(a), a.getString("path"))
        "list_saved_files" -> {
            val files = store.files.listFiles().orEmpty().filter { it.isFile }.sortedBy { it.name }
            say((if (files.isEmpty()) "No files yet." else files.joinToString("\n") { "${it.name}  ${Job.size(it.length())}" + if (it.name.endsWith(Store.PART)) "  (download not finished)" else "" }) + "\n\nFree: ${Job.size(store.files.usableSpace)}")
        }
        "download_file" -> download(a.getString("url"), a.optString("name"), a.optString("sha256"))
        "unpack_file" -> unpack(saved(a), a.optString("entry"), a.optString("name"))
        "delete_saved_file" -> {
            val file = File(store.files, Store.safeName(a.getString("file")))
            if (!file.isFile || !file.delete()) throw Refused("There is no saved file with this name.")
            say("Deleted ${file.name}.")
        }
        "reboot" -> reboot(a.optString("target").ifEmpty { "system" })
        "fastboot_command" -> fastbootCommand(a.getString("command").trim())
        "fastboot_flash" -> flash(a.getString("partition").trim(), saved(a), a.optBoolean("disable_verity"))
        "fastboot_boot" -> bootOnce(saved(a))
        "sideload" -> sideload(saved(a))
        "get_job" -> {
            val job = hub.jobs.get(a.getString("id")) ?: throw Refused("There is no such job.")
            follow(job, 80_000)
        }
        "cancel_job" -> {
            val job = hub.jobs.get(a.getString("id")) ?: throw Refused("There is no such job.")
            job.cancel()
            job.await(5000)
            say(job.describe())
        }
        else -> throw Refused("This version of Taar does not know \"$tool\". Ask the user to update the app.")
    }

    // ------------------------------------------------------------ looking

    private fun status(): List<JSONObject> {
        val s = cable.state
        val out = StringBuilder()
        out.append(cable.explain()).append("\n\n")
        when (s) {
            is Cable.State.Ready -> {
                out.append("Mode: ").append(if (s.info.mode == "device") "Android is running" else s.info.mode).append('\n')
                out.append(s.info.describe())
                if (s.info.mode == "device") {
                    val more = runCatching { s.device.shell("dumpsys battery; echo; df /data; echo; dumpsys power | grep -E 'mWakefulness=|Display Power'; getprop sys.oem_unlock_allowed", 15_000).text }.getOrDefault("")
                    Regex("level: (\\d+)").find(more)?.let { out.append("Battery: ${it.groupValues[1]}%\n") }
                    more.lines().firstOrNull { it.contains("/data") && it.contains('%') || it.trim().matches(Regex("/\\S+(\\s+\\S+){4,}")) }?.let { out.append("Storage (df /data): ${it.trim()}\n") }
                    Regex("mWakefulness=(\\w+)").find(more)?.let { out.append("Screen state: ${it.groupValues[1]}\n") }
                }
                if (s.info.mode == "sideload") out.append("It waits for a zip. Use sideload.\n")
            }
            is Cable.State.Bootloader -> {
                out.append("Mode: ").append(if (s.userspace) "fastbootd (can write system, vendor and product)" else "bootloader (fastboot)").append('\n')
                out.append("Product: ${s.name}\nUnlocked: ${s.unlocked ?: "the bootloader does not say"}\n")
            }
            else -> cable.lastProblem?.let { out.append("Last problem: $it\n") }
        }
        out.append("\nPhone with Taar: ${android.os.Build.MODEL}, Android ${android.os.Build.VERSION.RELEASE}, battery ${hub.battery()}%, free space ${Job.size(store.files.usableSpace)}")
        val jobs = hub.jobs.running()
        if (jobs.isNotEmpty()) out.append("\n\nRunning jobs:\n").append(jobs.joinToString("\n") { "${it.id}: ${it.title}" + (it.percent?.let { p -> " $p%" } ?: "") })
        return say(out.toString())
    }

    private fun picture(bitmap: Bitmap, by: Float): JSONObject {
        val small = if (by > 1f) Bitmap.createScaledBitmap(bitmap, (bitmap.width / by).toInt().coerceAtLeast(1), (bitmap.height / by).toInt().coerceAtLeast(1), true) else bitmap
        val out = ByteArrayOutputStream()
        small.compress(Bitmap.CompressFormat.JPEG, 82, out)
        return JSONObject().put("type", "image").put("mimeType", "image/jpeg").put("data", Base64.getEncoder().encodeToString(out.toByteArray()))
    }

    private fun screenshot(): List<JSONObject> {
        val r = cable.device().shell("screencap -p", 30_000, maxOut = 40_000_000)
        val bitmap = BitmapFactory.decodeByteArray(r.out, 0, r.out.size)
            ?: throw Refused("The phone gave no picture. ${String(r.err).ifEmpty { r.text }.take(300)}\nIt may be in recovery, or an app such as a banking app forbids it.")
        scale = Screen.scale(bitmap.width, bitmap.height)
        return listOf(picture(bitmap, scale), text("${(bitmap.width / scale).toInt()} x ${(bitmap.height / scale).toInt()}. If it is all black, the screen is off (press_key wake) or the app forbids pictures."))
    }

    private fun screenScale(): Float {
        if (scale == 0f) {
            val info = (cable.state as? Cable.State.Ready)?.info
            scale = if (info != null && info.width > 0) Screen.scale(info.width, info.height) else 1f
        }
        return scale
    }

    private fun readScreen(): List<JSONObject> {
        val d = cable.device()
        val path = "/data/local/tmp/taar.xml"
        var said = ""
        // It fails while something on the screen moves.
        repeat(3) {
            val r = d.shell("rm -f $path; uiautomator dump $path 2>&1 >/dev/null; cat $path 2>/dev/null; rm -f $path", 30_000)
            if (r.text.contains("<hierarchy")) return say(Screen.describe(r.text.substring(r.text.indexOf('<')), screenScale()))
            said = r.text
        }
        throw Refused("This screen cannot be read, maybe because it is moving. Use take_screenshot. ${said.take(200)}")
    }

    // ------------------------------------------------------------ touching

    private fun point(a: JSONObject, x: String, y: String): Pair<Int, Int> {
        val s = screenScale()
        return (a.getInt(x) * s).toInt() to (a.getInt(y) * s).toInt()
    }

    private fun input(command: String, done: String): List<JSONObject> {
        val r = cable.device().shell("input $command 2>&1", 30_000)
        if (r.text.contains("SecurityException") || r.text.contains("INJECT_EVENTS")) {
            throw Refused("This phone does not let the cable control its screen. On Xiaomi, Redmi and Poco phones the user has to switch on \"USB debugging (Security settings)\" in the Developer options. On others, \"Disable permission monitoring\".")
        }
        if (r.text.contains("Error") || r.text.contains("Exception")) throw Refused(r.text.take(400))
        return say("$done Look at the screen to see what happened.")
    }

    private fun type(value: String, enter: Boolean): List<JSONObject> {
        if (value.any { it != '\n' && it.code !in 32..126 }) throw Refused("Only plain English letters, digits and signs can be typed through the cable.")
        val lines = value.split('\n')
        for ((i, line) in lines.withIndex()) {
            if (line.isNotEmpty()) input("text ${quote(line.replace(" ", "%s"))}", "")
            if (i < lines.size - 1 || enter) input("keyevent 66", "")
        }
        return say("Typed. Look at the screen to see what happened.")
    }

    private fun keyCode(name: String): String {
        KEYS[name.lowercase().trim()]?.let { return it.toString() }
        val key = name.uppercase().trim()
        if (key.matches(Regex("KEYCODE_[A-Z0-9_]+|\\d{1,3}"))) return key
        throw Refused("Unknown key \"$name\".")
    }

    // ------------------------------------------------------------ commands and files

    private fun shell(a: JSONObject): List<JSONObject> {
        val command = a.getString("command")
        val device = cable.device()
        fun show(r: com.arghadeep.taar.engine.ShellResult): String = buildString {
            append(r.text.take(TEXT_MAX).ifEmpty { if (r.err.isEmpty()) "(no output)" else "" })
            if (r.err.isNotEmpty()) append("\n[errors]\n").append(String(r.err).take(8000))
            if (r.cut || r.text.length > TEXT_MAX) append("\n[cut, there was more]")
            if (r.timedOut) append("\n[stopped, because it took too long]") else if (r.exit != 0) append("\n[exit code ${r.exit ?: "unknown"}]")
        }
        if (a.optBoolean("background")) {
            return follow(hub.jobs.start("Run ${command.take(60)}") { job ->
                show(device.shell(command, 60 * 60_000L, cancelled = { job.cancelled }) { part -> String(part).trim().lines().takeLast(3).forEach { if (it.isNotBlank()) job.note(it) } }.also { job.check() })
            }, 5000)
        }
        return say(show(device.shell(command, a.optInt("timeout_s", 30).coerceIn(1, 100) * 1000L)))
    }

    private fun saved(a: JSONObject): File = store.saved(a.getString("file")) ?: throw Refused("There is no saved file \"${a.getString("file")}\". list_saved_files shows them.")

    private fun target(name: String): File = File(store.files, Store.safeName(name))

    private fun readFile(path: String): List<JSONObject> {
        val out = ByteArrayOutputStream()
        cable.device().pull(path, out, 12_000_000)
        val bytes = out.toByteArray()
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (bounds.outWidth > 0) {
            val by = Screen.scale(bounds.outWidth, bounds.outHeight)
            val options = BitmapFactory.Options().apply { inSampleSize = Integer.highestOneBit(by.toInt().coerceAtLeast(1)) }
            val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options) ?: throw Refused("The picture is damaged.")
            return listOf(picture(bitmap, Screen.scale(bitmap.width, bitmap.height)), text("$path, ${bounds.outWidth} x ${bounds.outHeight}, ${Job.size(bytes.size.toLong())}"))
        }
        if (bytes.take(8000).any { it == 0.toByte() }) throw Refused("This is not a text file (${Job.size(bytes.size.toLong())}). Copy it with copy_from_phone.")
        val text = String(bytes)
        return say(text.take(TEXT_MAX).ifEmpty { "(empty file)" } + if (text.length > TEXT_MAX) "\n[cut, the file has ${bytes.size} bytes]" else "")
    }

    private fun copyFrom(path: String, name: String): List<JSONObject> {
        val device = cable.device()
        val to = target(name.ifEmpty { path })
        return follow(hub.jobs.start("Copy $path into Taar") { job ->
            val part = File(to.path + Store.PART)
            try {
                val size = part.outputStream().buffered(1 shl 18).use { out -> device.pull(path, out) { n -> job.check(); job.progress(n, 0) } }
                if (!part.renameTo(to)) throw IOException("Could not save the file")
                "Saved as ${to.name}, ${Job.size(size)}."
            } finally {
                part.delete()
            }
        })
    }

    private fun copyTo(file: File, path: String): List<JSONObject> {
        val device = cable.device()
        val to = if (path.endsWith("/")) path + file.name else path
        return follow(hub.jobs.start("Copy ${file.name} to the phone") { job ->
            file.inputStream().use { device.push(it, to) { n -> job.check(); job.progress(n, file.length()) } }
            "Copied ${Job.size(file.length())} to $to."
        })
    }

    private fun install(file: File): List<JSONObject> {
        val device = cable.device()
        return follow(hub.jobs.start("Install ${file.name}") { job ->
            val temp = "/data/local/tmp/taar.apk"
            try {
                file.inputStream().use { device.push(it, temp) { n -> job.check(); job.progress(n, file.length()) } }
                job.note("Copied. The phone is installing it now. It may ask on its screen.")
                val r = device.shell("pm install -r $temp 2>&1", 300_000)
                if (!r.text.contains("Success")) throw IOException(r.text.trim().ifEmpty { "The phone did not say why." }.take(1500))
                "Installed ${file.name}."
            } finally {
                runCatching { device.shell("rm -f $temp", 5000) }
            }
        })
    }

    private fun download(address: String, wanted: String, sha: String): List<JSONObject> {
        val url = URL(address)
        if (url.protocol != "https" && !BuildConfig.DEBUG) throw Refused("Only https addresses can be downloaded.")
        val to = target(wanted.ifEmpty { url.path.substringAfterLast('/').ifEmpty { "download" } })
        val part = File(to.path + Store.PART)
        return follow(hub.jobs.start("Download ${to.name}") { job ->
            var tries = 0
            while (true) {
                val before = part.length()
                try {
                    fetch(url, part, job)
                    break
                } catch (e: java.io.FileNotFoundException) {
                    throw e
                } catch (e: IOException) {
                    job.check()
                    // A connection that got somewhere may try again as often as it needs.
                    if (part.length() > before) tries = 0
                    if (++tries > 5) throw e
                    job.note("The connection broke off, going on: ${e.message}")
                    Thread.sleep(2000L * tries)
                }
            }
            val digest = MessageDigest.getInstance("SHA-256")
            part.inputStream().use { input ->
                val buffer = ByteArray(1 shl 18)
                while (true) { val n = input.read(buffer); if (n < 0) break; digest.update(buffer, 0, n) }
            }
            val got = digest.digest().joinToString("") { "%02x".format(it) }
            if (sha.isNotEmpty() && !got.equals(sha, true)) {
                part.delete()
                throw IOException("The file does not have the expected SHA-256 and was deleted. Expected $sha, got $got.")
            }
            to.delete()
            if (!part.renameTo(to)) throw IOException("Could not save the file")
            "Saved as ${to.name}, ${Job.size(to.length())}.\nSHA-256 $got" + if (sha.isEmpty()) "\nNothing to compare it with was given." else " (as expected)"
        })
    }

    private fun fetch(url: URL, part: File, job: Job) {
        val have = part.length()
        val http = url.openConnection() as HttpURLConnection
        try {
            http.connectTimeout = 20_000
            http.readTimeout = 30_000
            http.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android) Taar")
            http.setRequestProperty("Accept-Encoding", "identity")
            if (have > 0) http.setRequestProperty("Range", "bytes=$have-")
            val code = http.responseCode
            if (code == 416 && have > 0) { part.delete(); throw IOException("starting again") }
            if (code in 400..499 && code != 408 && code != 429) throw java.io.FileNotFoundException("The server answered $code for this address.")
            if (code !in 200..299) throw IOException("The server answered $code")
            val goesOn = code == 206
            val start = if (goesOn) have else 0L
            val total = http.contentLengthLong.let { if (it > 0) it + start else 0L }
            if (total > 0 && total - start > store.files.usableSpace - 200_000_000) throw java.io.FileNotFoundException("Not enough free space: the file has ${Job.size(total)}, free are ${Job.size(store.files.usableSpace)}.")
            http.inputStream.use { input ->
                java.io.FileOutputStream(part, goesOn).use { out ->
                    val buffer = ByteArray(1 shl 17)
                    var at = start
                    while (true) {
                        job.check()
                        val n = input.read(buffer)
                        if (n < 0) break
                        out.write(buffer, 0, n)
                        at += n
                        job.progress(at, total)
                    }
                    if (total in 1 until Long.MAX_VALUE && at < total) throw IOException("the download ended early")
                }
            }
        } finally {
            http.disconnect()
        }
    }

    private fun unpack(file: File, entry: String, name: String): List<JSONObject> {
        fun save(to: File, size: Long, open: () -> InputStream): List<JSONObject> = follow(hub.jobs.start("Unpack ${to.name}") { job ->
            val part = File(to.path + Store.PART)
            try {
                open().use { input ->
                    part.outputStream().use { out ->
                        val buffer = ByteArray(1 shl 17)
                        var at = 0L
                        while (true) {
                            job.check()
                            val n = input.read(buffer)
                            if (n < 0) break
                            if (at % (1L shl 26) < n && store.files.usableSpace < 200_000_000) throw IOException("The storage of the phone with Taar is full.")
                            out.write(buffer, 0, n)
                            at += n
                            job.progress(at, size)
                        }
                    }
                }
                if (!part.renameTo(to)) throw IOException("Could not save the file")
                "Unpacked to ${to.name}, ${Job.size(to.length())}."
            } finally {
                part.delete()
            }
        })
        if (file.name.endsWith(".xz", true)) return save(target(name.ifEmpty { file.name.dropLast(3) }), 0) { org.tukaani.xz.XZInputStream(file.inputStream().buffered(1 shl 17), 128 * 1024) }
        if (file.name.endsWith(".gz", true)) return save(target(name.ifEmpty { file.name.dropLast(3) }), 0) { GZIPInputStream(file.inputStream(), 1 shl 17) }
        val zip = try { ZipFile(file) } catch (e: IOException) { throw Refused("${file.name} is not a zip, .xz or .gz file.") }
        if (entry.isEmpty()) return zip.use { z ->
            val all = z.entries().toList().filter { !it.isDirectory }
            say(all.take(400).joinToString("\n") { "${it.name}  ${Job.size(it.size)}" } + if (all.size > 400) "\n(${all.size - 400} more)" else "")
        }
        val found = zip.getEntry(entry) ?: run { zip.close(); throw Refused("There is no \"$entry\" in ${file.name}.") }
        return save(target(name.ifEmpty { entry }), found.size) {
            val input = zip.getInputStream(found)
            object : java.io.FilterInputStream(input) { override fun close() { super.close(); zip.close() } }
        }
    }

    // ------------------------------------------------------------ starting over, flashing

    private fun reboot(target: String): List<JSONObject> {
        when (cable.state) {
            is Cable.State.Ready -> {
                val name = when (target) { "system" -> ""; "fastbootd" -> "fastboot"; "recovery", "bootloader", "sideload", "download" -> target; else -> throw Refused("Unknown target \"$target\".") }
                cable.device().reboot(name)
            }
            is Cable.State.Bootloader -> cable.fastboot().command(
                when (target) { "system" -> "reboot"; "recovery" -> "reboot-recovery"; "bootloader" -> "reboot-bootloader"; "fastbootd" -> "reboot-fastboot"; else -> throw Refused("The bootloader cannot restart into \"$target\".") },
            )
            else -> throw Refused(cable.explain())
        }
        return say("The phone restarts ($target). This takes 10 seconds to a few minutes. Then call get_status. The user may have to tap OK on the phone with Taar again.")
    }

    /** Things that cannot be undone need a yes on the screen of the phone with Taar. */
    private fun needYes(title: String, text: String) {
        when (hub.asker.ask(title, text)) {
            true -> Unit
            false -> throw Refused("The user said no on the phone with Taar. Do not try it again unless they ask for it.")
            null -> throw Refused("Nothing was done yet. Taar shows a question (\"$title\") on the phone that holds the cable. Ask the user to open Taar and tap Allow, then call the same tool again.")
        }
    }

    private fun fastbootCommand(command: String): List<JSONObject> {
        val fb = cable.fastboot()
        if (command.startsWith("download:") || command.startsWith("flash:") || command == "boot") throw Refused("Use fastboot_flash or fastboot_boot for this.")
        if (command.isEmpty() || command.any { it.code !in 32..126 }) throw Refused("This is not a bootloader command.")
        if (!Fastboot.isHarmless(command)) needYes(
            when {
                command.contains("unlock") -> "Unlock the bootloader?"
                command.contains("lock") -> "Lock the bootloader?"
                command.startsWith("erase:") || command.startsWith("format") -> "Erase ${command.substringAfter(':')}?"
                else -> "Send a bootloader command?"
            },
            "Command: $command\n\n" + if (command.contains("lock") || command.contains("userdata")) "This erases everything on the connected phone." else "This can change the connected phone.",
        )
        return phoneJob("Bootloader: ${command.take(60)}") { job ->
            fb.command(command, 120_000) { job.note(it) }.value.ifEmpty { "The bootloader answered: OK." }
        }
    }

    private fun flash(partition: String, file: File, disableVerity: Boolean): List<JSONObject> {
        val fb = cable.fastboot()
        if (disableVerity && !partition.startsWith("vbmeta")) throw Refused("disable_verity is only for vbmeta partitions.")
        needYes("Write ${file.name} to $partition?", "Partition: $partition\nFile: ${file.name}, ${Job.size(file.length())}\n\nThe wrong file can make the connected phone unusable. Do not touch the cable until it is done.")
        return phoneJob("Write ${file.name} to $partition") { job ->
            fb.plan(partition, file, disableVerity).use { plan ->
                fb.flash(plan, { job.progress(it, plan.size) }, { job.note(it) }, { job.cancelled })
                "Wrote ${file.name} to ${plan.partition}."
            }
        }
    }

    private fun bootOnce(file: File): List<JSONObject> {
        val fb = cable.fastboot()
        needYes("Start ${file.name} once?", "Nothing is written. After the next restart the connected phone is as before.")
        return phoneJob("Start ${file.name}") { job ->
            fb.boot(file, { job.progress(it, file.length()) }, { job.cancelled })
            "The phone is starting ${file.name}."
        }
    }

    private fun sideload(file: File): List<JSONObject> {
        val device = cable.device()
        if (device.adb.mode != "sideload" && device.adb.mode != "recovery") throw Refused("The phone is not waiting for a zip. Use reboot with target sideload, or choose \"Apply update\" and \"Apply from ADB\" in its recovery.")
        needYes("Install ${file.name}?", "File: ${file.name}, ${Job.size(file.length())}\n\nThis replaces system software on the connected phone. Do not touch the cable until it is done.")
        return phoneJob("Install ${file.name}") { job ->
            device.sideload(file) { n -> job.check(); job.progress(n, file.length()) }
            "The recovery took ${file.name} and says that it is done. Its screen shows the details."
        }
    }

    /** A job that nothing else may disturb. */
    private fun phoneJob(title: String, work: (Job) -> String): List<JSONObject> {
        val job = synchronized(cable) {
            cable.refuseIfBusy()
            hub.jobs.start(title, work).also { cable.busy = it }
        }
        return follow(job)
    }

    private fun follow(job: Job, ms: Long = 75_000): List<JSONObject> {
        job.await(ms)
        if (job.state == Job.State.FAILED) throw Refused(job.describe())
        return say(job.describe())
    }

    companion object {
        private const val TEXT_MAX = 60_000
        private val KEYS = mapOf(
            "home" to 3, "back" to 4, "recents" to 187, "power" to 26, "wake" to 224, "sleep" to 223, "menu" to 82, "enter" to 66, "delete" to 67, "tab" to 61,
            "up" to 19, "down" to 20, "left" to 21, "right" to 22, "volume_up" to 24, "volume_down" to 25, "play_pause" to 85, "camera" to 27, "space" to 62, "escape" to 111,
        )

        fun failed(why: String): JSONObject =
            JSONObject().put("ok", false).put("content", JSONArray().put(JSONObject().put("type", "text").put("text", why)))

        /** A short sentence for the list of what Claude did. */
        fun describe(tool: String, a: JSONObject): String = when (tool) {
            "get_status" -> "Checked the phone"
            "take_screenshot" -> "Took a screenshot"
            "read_screen" -> "Read the screen"
            "tap" -> "Tapped the screen"
            "swipe" -> "Swiped"
            "type_text" -> "Typed text"
            "press_key" -> "Pressed ${a.optString("key")}"
            "run_shell" -> "Ran: ${a.optString("command").replace('\n', ' ').take(90)}"
            "list_apps" -> "Listed the apps"
            "open_app" -> "Opened ${a.optString("package")}"
            "install_app" -> "Installed ${a.optString("file")}"
            "read_file" -> "Read ${a.optString("path")}"
            "write_file" -> "Wrote ${a.optString("path")}"
            "copy_from_phone" -> "Copied ${a.optString("path")} into Taar"
            "copy_to_phone" -> "Copied ${a.optString("file")} to the phone"
            "list_saved_files" -> "Looked at the saved files"
            "download_file" -> "Downloaded ${a.optString("name").ifEmpty { a.optString("url").substringAfterLast('/') }}"
            "unpack_file" -> "Unpacked ${a.optString("file")}"
            "delete_saved_file" -> "Deleted ${a.optString("file")} from Taar"
            "reboot" -> "Restarted the phone (${a.optString("target").ifEmpty { "system" }})"
            "fastboot_command" -> "Bootloader: ${a.optString("command").take(90)}"
            "fastboot_flash" -> "Wrote ${a.optString("file")} to ${a.optString("partition")}"
            "fastboot_boot" -> "Started ${a.optString("file")}"
            "sideload" -> "Installed ${a.optString("file")}"
            "cancel_job" -> "Stopped a job"
            else -> tool
        }
    }
}
