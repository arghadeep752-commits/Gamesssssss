package com.arghadeep.jodi

import android.os.SystemClock
import android.util.Log
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/** Keeps a connection to the relay open and passes Claude's commands to the app. */
internal class Relay(@Volatile var secret: String, private val listener: Listener) {
	interface Listener {
		fun onOnline(online: Boolean)
		fun onClaudeSeen()
		fun onCommand(id: String, tool: String, args: JSONObject)
	}

	companion object {
		private const val TAG = "Relay"
	}

	private val sender = Executors.newSingleThreadExecutor()

	@Volatile private var running = false
	@Volatile private var connection: HttpURLConnection? = null
	@Volatile private var thread: Thread? = null
	@Volatile private var heard = 0L

	/** Nothing to do for a while: the relay then sends fewer signs of life, which saves battery. */
	@Volatile var idle = false

	@Synchronized
	fun start() {
		if (running) return
		running = true
		val next = Thread(::loop, "Relay")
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

	/** Connects again when nothing was heard for [quietMs]. The phone may have slept or changed the network. */
	fun poke(quietMs: Long) {
		if (!running) return
		if (SystemClock.elapsedRealtime() - heard > quietMs) restart()
	}

	@Synchronized
	private fun restart() {
		if (!running) return
		stop()
		start()
	}

	private fun loop() {
		val me = Thread.currentThread()
		var wait = 1000L
		while (running && thread === me) {
			val started = SystemClock.elapsedRealtime()
			try {
				listen()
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
		(URL(Store.RELAY + path + Store.REGION + more).openConnection() as HttpURLConnection).apply {
			connectTimeout = 15_000
			readTimeout = 40_000
			setRequestProperty("X-Jodi-Secret", secret)
			setRequestProperty("User-Agent", "Jodi-Android")
		}

	/** Server-Sent Events. Returns when the relay asks for a new connection. */
	private fun listen() {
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
				while (running) {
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

	/** Hands over a full picture and returns its link. Null when that did not work. Not for the UI thread. */
	fun sendPicture(bytes: ByteArray, mime: String, width: Int, height: Int, prompt: String): String? {
		for (attempt in 1..2) {
			try {
				val http = open("/phone/picture", "&width=$width&height=$height")
				try {
					http.readTimeout = 60_000
					http.requestMethod = "POST"
					http.doOutput = true
					http.setRequestProperty("Content-Type", mime)
					http.setRequestProperty("X-Jodi-Prompt", java.net.URLEncoder.encode(prompt.take(300), "UTF-8").replace("+", "%20"))
					http.setFixedLengthStreamingMode(bytes.size)
					http.outputStream.use { it.write(bytes) }
					val code = http.responseCode
					val answer = (if (code < 400) http.inputStream else http.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
					if (code == 200) return JSONObject(answer).getString("url")
					Log.w(TAG, "picture: HTTP $code $answer")
					if (code < 500) return null
				} finally {
					http.disconnect()
				}
			} catch (e: Exception) {
				Log.w(TAG, "picture attempt $attempt failed: $e")
			}
		}
		return null
	}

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
