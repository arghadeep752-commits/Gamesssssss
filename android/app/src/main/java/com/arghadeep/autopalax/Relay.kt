package com.arghadeep.autopalax

import android.os.SystemClock
import android.util.Log
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/**
 * Keeps a connection to the relay open and passes Claude's commands to the app. The relay may send a
 * command again after the connection was lost. [firstTime] tells whether it is new, also after a restart.
 */
class Relay(@Volatile var secret: String, private val firstTime: (String) -> Boolean, private val listener: Listener) {
    interface Listener {
        fun onOnline(online: Boolean)
        fun onClaudeSeen()
        fun onCommand(id: String, tool: String, args: JSONObject)
    }

    private val sender = Executors.newFixedThreadPool(2)
    /** Commands that are being carried out or answered right now. */
    private val active: MutableSet<String> = ConcurrentHashMap.newKeySet()
    @Volatile private var running = false
    @Volatile private var connection: HttpURLConnection? = null
    @Volatile private var thread: Thread? = null
    @Volatile private var heard = 0L

    /** While nothing is going on the relay sends fewer signs of life, which saves battery. */
    @Volatile var idle = true

    @Synchronized
    fun start() {
        if (running) return
        running = true
        thread = Thread(::loop, "relay").apply { isDaemon = true; start() }
    }

    @Synchronized
    fun stop() {
        running = false
        thread?.interrupt()
        thread = null
        val old = connection
        if (old != null) sender.execute { runCatching { old.disconnect() } }
    }

    /** Connects again when nothing was heard for [quietMs]. The phone may have slept or changed the network. */
    @Synchronized
    fun poke(quietMs: Long) {
        if (running && SystemClock.elapsedRealtime() - heard > quietMs) {
            stop()
            start()
        }
    }

    private fun loop() {
        val me = Thread.currentThread()
        var wait = 1000L
        while (running && thread === me) {
            val started = SystemClock.elapsedRealtime()
            try {
                listen(me)
                wait = 1000L
            } catch (e: Exception) {
                if (!running || thread !== me) return
                Log.w(TAG, "Relay connection ended: $e")
                listener.onOnline(false)
                if (SystemClock.elapsedRealtime() - started > 20_000) wait = 1000L
                try {
                    Thread.sleep(wait)
                } catch (_: InterruptedException) {
                    return
                }
                wait = (wait * 2).coerceAtMost(20_000L)
            }
        }
    }

    private fun open(path: String, more: String = ""): HttpURLConnection =
        (URL(BuildConfig.RELAY + path + Store.REGION + more).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000
            readTimeout = 40_000
            setRequestProperty("X-Palax-Secret", secret)
            setRequestProperty("User-Agent", "AutoPalax-Android")
        }

    /** Server-Sent Events. Returns when the relay asks for a new connection. */
    private fun listen(me: Thread) {
        val quiet = idle
        val http = open("/phone/stream", if (quiet) "&idle=1" else "")
        if (quiet) http.readTimeout = 80_000
        connection = http
        heard = SystemClock.elapsedRealtime()
        try {
            http.setRequestProperty("Accept", "text/event-stream")
            // Without this Android asks for gzip, which would hold events back.
            http.setRequestProperty("Accept-Encoding", "identity")
            if (http.responseCode != 200) throw IOException("HTTP ${http.responseCode}")
            http.inputStream.bufferedReader().use { reader ->
                var event = ""
                val data = StringBuilder()
                while (running && thread === me) {
                    val line = reader.readLine() ?: throw IOException("closed")
                    heard = SystemClock.elapsedRealtime()
                    when {
                        line.startsWith("event:") -> event = line.substring(6).trim()
                        line.startsWith("data:") -> data.append(line.substring(5).trim())
                        line.isEmpty() && event.isNotEmpty() -> {
                            val body = data.toString()
                            data.setLength(0)
                            if (event == "again") return
                            dispatch(event, body)
                            event = ""
                        }
                    }
                }
            }
        } finally {
            if (connection === http) connection = null
            http.disconnect()
        }
    }

    private fun dispatch(event: String, data: String) {
        when (event) {
            "hello" -> listener.onOnline(true)
            "claude" -> listener.onClaudeSeen()
            "command" -> {
                val json = JSONObject(data)
                val id = json.getString("id")
                if (!active.add(id)) return
                if (firstTime(id)) listener.onCommand(id, json.getString("tool"), json.optJSONObject("args") ?: JSONObject())
                else sendResult(id, Tools.failed("Auto Palax was interrupted while it did this, so the result is not known. Check with get_status before you repeat it."))
            }
        }
    }

    fun sendResult(id: String, result: JSONObject) {
        sender.execute {
            try { send(id, result) } finally { active.remove(id) }
        }
    }

    private fun send(id: String, result: JSONObject) {
        val bytes = JSONObject().put("id", id).put("result", result).toString().toByteArray()
        for (attempt in 1..3) {
            try {
                val http = open("/phone/result")
                try {
                    // A connection that got lost is noticed sooner, and there are more attempts.
                    http.readTimeout = 15_000
                    http.requestMethod = "POST"
                    http.doOutput = true
                    http.setRequestProperty("Content-Type", "application/json")
                    http.setFixedLengthStreamingMode(bytes.size)
                    http.outputStream.use { it.write(bytes) }
                    if (http.responseCode < 500) return
                } finally {
                    http.disconnect()
                }
            } catch (e: IOException) {
                Log.w(TAG, "Sending an answer failed: $e")
            }
            SystemClock.sleep(attempt * 700L)
        }
    }

    private companion object {
        const val TAG = "AutoPalaxRelay"
    }
}
