package org.godotengine.editor.gmcp

import android.util.Log
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/** Keeps a connection to the relay open and passes Claude's commands to the app. */
internal class GmcpRelay(private val store: GmcpStore, private val listener: Listener) {
	interface Listener {
		fun onOnline(online: Boolean)
		fun onClaudeSeen()
		fun onCommand(id: String, tool: String, args: JSONObject)
	}

	companion object {
		private const val TAG = "GmcpRelay"
	}

	private val sender = Executors.newSingleThreadExecutor()

	@Volatile private var running = false
	@Volatile private var connection: HttpURLConnection? = null
	@Volatile private var thread: Thread? = null

	@Synchronized
	fun start() {
		if (running) return
		running = true
		val next = Thread(::loop, "GmcpRelay")
		next.isDaemon = true
		thread = next
		next.start()
	}

	@Synchronized
	fun stop() {
		running = false
		thread?.interrupt()
		thread = null
		val old = connection
		// Closing a connection talks to the network, which the UI thread must not do.
		if (old != null) sender.execute { runCatching { old.disconnect() } }
	}

	private fun loop() {
		val me = Thread.currentThread()
		var wait = 1000L
		while (running && thread === me) {
			val started = System.currentTimeMillis()
			try {
				listen()
				wait = 1000L
			} catch (e: Exception) {
				if (!running || thread !== me) return
				Log.w(TAG, "Relay connection ended: $e")
				listener.onOnline(false)
				if (System.currentTimeMillis() - started > 20_000) wait = 1000L
				try {
					Thread.sleep(wait)
				} catch (_: InterruptedException) {
					return
				}
				wait = (wait * 2).coerceAtMost(20_000L)
			}
		}
	}

	private fun open(path: String): HttpURLConnection =
		(URL(GmcpStore.RELAY + path + GmcpStore.REGION).openConnection() as HttpURLConnection).apply {
			connectTimeout = 15_000
			readTimeout = 40_000
			setRequestProperty("X-Gmcp-Secret", store.secret)
			setRequestProperty("User-Agent", "Gmcp-Android")
		}

	/** Server-Sent Events. Returns when the relay asks for a new connection. */
	private fun listen() {
		val http = open("/phone/stream")
		connection = http
		try {
			http.setRequestProperty("Accept", "text/event-stream")
			// Without this Android asks for gzip, which would hold events back.
			http.setRequestProperty("Accept-Encoding", "identity")
			if (http.responseCode != 200) throw IOException("HTTP ${http.responseCode}")
			http.inputStream.bufferedReader().use { reader ->
				var event = ""
				val data = StringBuilder()
				while (running) {
					val line = reader.readLine() ?: throw IOException("closed")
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
			connection = null
			http.disconnect()
		}
	}

	private fun dispatch(event: String, data: String) {
		when (event) {
			"hello" -> listener.onOnline(true)
			"claude" -> listener.onClaudeSeen()
			"command" -> {
				val json = JSONObject(data)
				listener.onCommand(json.getString("id"), json.getString("tool"), json.optJSONObject("args") ?: JSONObject())
			}
		}
	}

	fun sendState(state: JSONObject) = post("/phone/state", state.toString(), null)

	/** [result] is JSON text. [after] runs when the relay has it, or after the last try. */
	fun sendResult(id: String, result: String, after: (() -> Unit)? = null) =
		post("/phone/result", "{\"id\":${JSONObject.quote(id)},\"result\":$result}", after)

	private fun post(path: String, body: String, after: (() -> Unit)?) {
		sender.execute {
			for (attempt in 1..3) {
				try {
					val http = open(path)
					try {
						http.requestMethod = "POST"
						http.doOutput = true
						http.setRequestProperty("Content-Type", "application/json")
						val bytes = body.toByteArray()
						http.setFixedLengthStreamingMode(bytes.size)
						http.outputStream.use { it.write(bytes) }
						val code = http.responseCode
						(if (code < 400) http.inputStream else http.errorStream)?.use { it.readBytes() }
						if (code < 500) break
					} finally {
						http.disconnect()
					}
				} catch (e: Exception) {
					Log.w(TAG, "$path attempt $attempt failed: $e")
				}
				runCatching { Thread.sleep(700L * attempt) }
			}
			after?.invoke()
		}
	}
}
