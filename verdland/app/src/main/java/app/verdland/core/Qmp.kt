package app.verdland.core

import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.Closeable
import java.io.IOException
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit

/** QEMU's control line (QMP): one JSON object per line, in both directions. */
class Qmp(private val line: Connection, private val onEvent: (name: String, data: JSONObject) -> Unit = { _, _ -> }) : Closeable {
    private val reader: BufferedReader = line.input.bufferedReader()
    private val answers = ArrayBlockingQueue<JSONObject>(8)
    @Volatile private var closed = false

    init {
        JSONObject(reader.readLine() ?: throw IOException("QMP closed")).getJSONObject("QMP")
        Thread({ listen() }, "qmp").apply { isDaemon = true }.start()
        command("qmp_capabilities")
    }

    private fun listen() {
        try {
            while (true) {
                val o = JSONObject(reader.readLine() ?: break)
                if (o.has("event")) runCatching { onEvent(o.getString("event"), o.optJSONObject("data") ?: JSONObject()) }
                else answers.offer(o, 5, TimeUnit.SECONDS)
            }
        } catch (_: Exception) {
        }
        closed = true
        answers.offer(JSONObject().put("error", JSONObject().put("desc", "the PC has stopped")))
    }

    /** Runs a command and returns its "return" value. */
    @Synchronized
    fun command(name: String, arguments: JSONObject? = null): Any? {
        if (closed) throw IOException("the PC has stopped")
        val o = JSONObject().put("execute", name)
        if (arguments != null) o.put("arguments", arguments)
        line.output.write((o.toString() + "\n").toByteArray())
        line.output.flush()
        val r = answers.poll(60, TimeUnit.SECONDS) ?: throw IOException("$name: no answer")
        r.optJSONObject("error")?.let { throw IOException("$name: ${it.optString("desc")}") }
        return r.opt("return")
    }

    fun status(): String = (command("query-status") as JSONObject).getString("status")

    /** Bytes that the PC has read from and written to its disk since it started. */
    fun diskBytes(): Long = (command("query-blockstats") as JSONArray).let { all ->
        (0 until all.length()).sumOf { all.getJSONObject(it).getJSONObject("stats").let { s -> s.getLong("rd_bytes") + s.getLong("wr_bytes") } }
    }

    fun screenshot(path: String) {
        command("screendump", JSONObject().put("filename", path).put("format", "png"))
    }

    override fun close() {
        closed = true
        line.close()
    }
}
