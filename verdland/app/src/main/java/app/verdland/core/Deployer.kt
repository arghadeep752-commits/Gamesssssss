package app.verdland.core

import org.json.JSONObject
import java.io.File
import java.io.IOException

/** An edition of Windows inside an ISO file. */
data class WindowsEdition(val index: Int, val name: String, val edition: String, val build: String, val language: String, val arch: String, val bytes: Long)

class DeployError(val code: String, message: String) : IOException(message)

/** Runs deploy/verdland-deploy, which puts Windows onto the PC's disk file. */
class Deployer(private val start: (arguments: List<String>) -> Process) {
    @Volatile private var process: Process? = null

    fun probe(iso: String): List<WindowsEdition> {
        var editions = emptyList<WindowsEdition>()
        run(listOf("probe", iso)) { e ->
            if (e.getString("event") == "image") editions = e.getJSONArray("editions").let { a ->
                (0 until a.length()).map { i ->
                    a.getJSONObject(i).run {
                        WindowsEdition(getInt("index"), getString("name"), getString("edition"), optString("build"), optString("language"), optString("arch"), optLong("bytes"))
                    }
                }
            }
        }
        return editions
    }

    fun apply(iso: String, image: Int, disk: File, bytes: Long, bcd: File, overlay: File, temp: File, onProgress: (phase: String, fraction: Float) -> Unit) {
        var phase = ""
        temp.mkdirs()
        run(
            listOf("apply", iso, "--image", "$image", "--disk", disk.path, "--size", "$bytes", "--bcd", bcd.path, "--overlay", overlay.path, "--tmp", temp.path),
        ) { e ->
            when (e.getString("event")) {
                "phase" -> { phase = e.getString("phase"); onProgress(phase, 0f) }
                "progress" -> onProgress(phase, (e.getDouble("done") / maxOf(1.0, e.getDouble("total"))).toFloat())
            }
        }
    }

    fun cancel() { process?.destroyForcibly() }

    private fun run(arguments: List<String>, onEvent: (JSONObject) -> Unit) {
        val p = start(arguments).also { process = it }
        var error: DeployError? = null
        var last = ""
        p.inputStream.bufferedReader().forEachLine { line ->
            val e = runCatching { JSONObject(line) }.getOrNull()
            if (e == null) last = line
            else if (e.optString("event") == "error") error = DeployError(e.optString("code"), e.optString("message"))
            else onEvent(e)
        }
        val code = p.waitFor()
        process = null
        error?.let { throw it }
        if (code != 0) throw DeployError("exit", "stopped with code $code $last".trim())
    }
}
