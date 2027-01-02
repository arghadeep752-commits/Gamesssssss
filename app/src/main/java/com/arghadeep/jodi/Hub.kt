package com.arghadeep.jodi

import android.annotation.SuppressLint
import android.app.Application
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.concurrent.thread

class JodiApp : Application() {
	override fun onCreate() {
		super.onCreate()
		Hub.init(this)
	}
}

/** A picture that Claude asked for. */
internal class Job(val prompt: String, val newChat: Boolean, val since: Long = System.currentTimeMillis()) {
	var placed = false
	var sent = false
	/** Made by OpenAI's API, without the user. */
	var auto = false
	val fresh get() = System.currentTimeMillis() - since < 30 * 60_000L
}

/** What the open app does for [Hub]. There is none while the app is closed. */
internal interface Screen {
	val visible: Boolean
	fun refresh()
	fun say(text: String)
	fun busy(on: Boolean)
	fun claudeArrived()
	/** Writes the prompt into ChatGPT and answers the command [id]. */
	fun prompt(id: String, job: Job, then: String)
	fun given()
}

/**
 * The part of Jodi that goes on without a window: the connection to Claude, the open request, the last
 * picture and automatic mode. Everything here runs on the main thread unless it says otherwise.
 */
@SuppressLint("StaticFieldLeak")
internal object Hub : Relay.Listener {
	private const val TAG = "Jodi"
	private lateinit var app: Context
	lateinit var store: Store
		private set
	lateinit var auto: Auto
		private set
	lateinit var relay: Relay
		private set
	val main = Handler(Looper.getMainLooper())
	var screen: Screen? = null
	/** Set by [KeepService] to keep its notification right. */
	var changed: (() -> Unit)? = null

	var online = false
		private set
	var job: Job? = null
		private set
	var latest: Picture? = null
		private set
	var handing = false
		private set
	private var problem: String? = null
	private val waiting = LinkedHashMap<String, Runnable>()
	private var lastCommand = 0L
	private val lastFile by lazy { File(app.filesDir, "last_picture") }
	private val smallFile by lazy { File(app.filesDir, "last_small") }
	private val awake by lazy {
		(app.getSystemService(Context.POWER_SERVICE) as PowerManager).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "jodi:picture").apply { setReferenceCounted(false) }
	}

	val background get() = store.introDone && store.background
	val making get() = job?.auto == true
	/** Nobody has used Jodi for a while, so the connection may save battery. */
	val quiet get() = screen?.visible != true && SystemClock.elapsedRealtime() - lastCommand > 10 * 60_000L

	fun init(context: Context) {
		if (::store.isInitialized) return
		app = context.applicationContext
		store = Store(app)
		auto = Auto(app)
		relay = Relay(store.secret, this)
		recall()
	}

	fun connect() = relay.start()

	/** Ends the connection when neither the window nor the background service needs it. */
	fun leave() {
		if (screen == null && !KeepService.running) {
			relay.stop()
			online = false
		}
	}

	fun newLink() {
		relay.stop()
		relay = Relay(store.newSecret(), this)
		relay.start()
	}

	// ------------------------------------------------------------ nothing gets lost

	fun remember() {
		val all = JSONObject()
		job?.let { all.put("job", JSONObject().put("prompt", it.prompt).put("new_chat", it.newChat).put("since", it.since).put("placed", it.placed).put("sent", it.sent).put("auto", it.auto)) }
		latest?.let { all.put("latest", JSONObject().put("name", it.name).put("width", it.width).put("height", it.height).put("link", it.link ?: "")) }
		store.work = all.toString()
		changed?.invoke()
	}

	private fun recall() {
		val all = runCatching { JSONObject(store.work) }.getOrNull() ?: return
		all.optJSONObject("job")?.let {
			if (it.optBoolean("auto")) {
				problem = "Jodi was closed while the picture was being made. Ask for it again."
			} else {
				job = Job(it.getString("prompt"), it.optBoolean("new_chat", true), it.optLong("since")).apply {
					placed = it.optBoolean("placed")
					sent = it.optBoolean("sent")
				}
			}
		}
		all.optJSONObject("latest")?.let {
			val small = runCatching { smallFile.readText() }.getOrNull() ?: return
			latest = Picture(it.getString("name"), it.getInt("width"), it.getInt("height"), small, it.optString("link").ifEmpty { null })
		}
	}

	// ------------------------------------------------------------ commands from Claude

	override fun onOnline(online: Boolean) {
		main.post {
			this.online = online
			screen?.refresh()
			changed?.invoke()
		}
	}

	override fun onClaudeSeen() {
		main.post { claudeIsHere() }
	}

	override fun onCommand(id: String, tool: String, args: JSONObject) {
		main.post {
			claudeIsHere()
			lastCommand = SystemClock.elapsedRealtime()
			relay.idle = false
			if (!awake.isHeld) awake.acquire(20_000)
			Log.i(TAG, "command $tool")
			when (tool) {
				"create_image_in_chatgpt" -> create(id, args)
				"get_image_from_chatgpt" -> hand(id, args.optInt("wait_seconds", 90).coerceIn(0, 95))
				"get_status" -> answer(id, statusText())
				else -> answer(id, "This version of Jodi does not know $tool. Update the app.", false)
			}
		}
	}

	private fun claudeIsHere() {
		if (store.claudeSeen) return
		store.claudeSeen = true
		screen?.refresh()
		screen?.claudeArrived()
	}

	fun answer(id: String, text: String, ok: Boolean = true, picture: Picture? = null) {
		val content = JSONArray().put(JSONObject().put("type", "text").put("text", text))
		if (picture != null) content.put(JSONObject().put("type", "image").put("data", picture.small).put("mimeType", "image/jpeg"))
		relay.sendResult(id, JSONObject().put("ok", ok).put("content", content).toString())
	}

	private fun statusText(): String {
		val seen = screen?.visible == true
		return listOf(
			when {
				seen -> "Jodi is open on the phone."
				auto.on -> "Jodi works in the background. It does not have to be opened."
				else -> "Jodi works in the background, but ChatGPT's own page needs the user. They have to open Jodi to go on."
			},
			when {
				auto.on -> "Automatic mode is on: OpenAI makes the pictures and the user does not have to do anything."
				store.useApp -> "Prompts go to the ChatGPT app of the phone."
				Chat.signedIn() -> "ChatGPT seems to be signed in."
				else -> "ChatGPT does not seem to be signed in yet."
			},
			when {
				latest != null -> "A picture is ready. Call get_image_from_chatgpt."
				problem != null -> problem.orEmpty()
				making -> "OpenAI is making a picture right now."
				job?.fresh == true -> if (job?.sent == true) "The prompt was sent. Waiting for the user to hand over the picture." else "A prompt is waiting for the user to tap Send in ChatGPT."
				else -> "No picture is being made."
			},
		).joinToString(" ")
	}

	private fun create(id: String, args: JSONObject) {
		val text = promptFor(args)
		if (text.isBlank()) return answer(id, "prompt is missing.", false)
		if (!store.introDone) return answer(id, "Jodi is not set up yet. Ask the user to open Jodi and tap Start.", false)
		val next = Job(text, args.optBoolean("new_chat", true))
		job = next
		latest = null
		problem = null
		if (auto.on) return makeByItself(id, next, args)
		remember()
		val ui = screen
		val away = if (ui?.visible == true) "" else " Jodi is not on the screen right now, so first ask the user to open it."
		val then = "Tell the user this in one short sentence, in their language, then call get_image_from_chatgpt at once. It waits for the picture.$away"
		if (ui?.visible != true) KeepService.askToOpen(app)
		if (ui == null) return answer(id, "The prompt is waiting in Jodi. When the user opens Jodi, it appears in ChatGPT's message box. They tap Send, and hand over the finished picture with press and hold, \"Give to Claude\". $then")
		ui.prompt(id, next, then)
	}

	private fun promptFor(args: JSONObject): String {
		val prompt = args.optString("prompt").trim()
		if (prompt.isEmpty()) return ""
		val shape = when (args.optString("shape")) {
			"square" -> "Square, 1:1."
			"vertical" -> "Vertical, 9:16."
			"wide" -> "Wide, 16:9."
			"portrait" -> "Portrait, 2:3."
			"landscape" -> "Landscape, 3:2."
			else -> ""
		}
		return (if (args.optBoolean("new_chat", true)) "Create an image: $prompt" else prompt) + if (shape.isEmpty()) "" else "\n$shape"
	}

	/** Automatic mode. The user does nothing, and the app may be closed. */
	private fun makeByItself(id: String, now: Job, args: JSONObject) {
		now.auto = true
		now.placed = true
		now.sent = true
		awake.acquire(8 * 60_000L)
		remember()
		val change = !now.newChat && lastFile.exists()
		screen?.say("Making the picture. You do not have to do anything.")
		screen?.busy(true)
		answer(id, "Automatic mode is on, and OpenAI is making the picture right now. The user does not have to do anything, so do not ask them to tap Send or anything else. Call get_image_from_chatgpt now. It waits for the picture.")
		thread {
			val made = auto.make(args.optString("prompt").trim(), args.optString("shape"), if (change) lastFile else null)
			main.post {
				if (job !== now) return@post
				if (made.bytes != null) return@post received(made.bytes, true)
				screen?.busy(false)
				giveUp(made.problem)
			}
		}
	}

	/** No picture will come: tell the user and Claude why. */
	private fun giveUp(why: String) {
		job = null
		problem = why
		remember()
		screen?.say(why)
		for ((waiter, late) in waiting) {
			main.removeCallbacks(late)
			answer(waiter, why, false)
		}
		waiting.clear()
		rest()
	}

	/** Lets the phone sleep again, a little later so that the last answer gets out. */
	private fun rest() {
		main.postDelayed({ if (!making && !handing && awake.isHeld) awake.release() }, 10_000)
	}

	/** Gives the picture to Claude, or waits for it. */
	private fun hand(id: String, seconds: Int) {
		latest?.let { return answer(id, pictureText(it), picture = it) }
		problem?.let { return answer(id, it, false) }
		if (job?.fresh != true) return answer(id, "No picture was asked for. Call create_image_in_chatgpt first. Or the user opens a picture in ChatGPT, presses and holds it and chooses \"Give to Claude\".", false)
		val late = Runnable {
			waiting.remove(id)
			val now = job
			val step = when {
				handing -> "The picture is on its way."
				now?.auto == true -> "OpenAI is still making the picture. The user does not have to do anything."
				now != null && !now.placed && !store.useApp -> if (screen == null) "The user has not opened Jodi yet." else "The user has not signed in to ChatGPT yet."
				now != null && now.newChat && !now.sent && !store.useApp -> "The user has not tapped Send in ChatGPT yet."
				else -> "The user has not handed over the picture yet."
			}
			answer(id, "$step Call this tool again to go on waiting, at most three times in a row. After that, ask the user to say when it is done.")
		}
		waiting[id] = late
		main.postDelayed(late, seconds * 1000L)
	}

	private fun pictureText(p: Picture) =
		"The picture from ChatGPT, ${p.width} x ${p.height}. What you see here is a smaller copy. " +
			(if (p.link != null) "Full file: ${p.link}\nUse this link in any project: download it into a website, app or game (in Godot through Gmcp: download_asset), put it into a document, or pass it to another tool. Anyone with the link can open the picture. When it has to last, copy the file into the project instead of linking to it.\n"
			else "There is no link to the full file this time, because the upload did not work.\n") +
			"The user also has it in the phone's gallery: Pictures/Jodi/${p.name}"

	// ------------------------------------------------------------ pictures

	/** Saves a picture, and gives it to Claude when [give] is set. */
	fun received(bytes: ByteArray, give: Boolean) {
		val prompt = job?.takeIf { it.fresh }?.prompt.orEmpty()
		if (give) {
			handing = true
			screen?.say("Giving the picture to Claude")
			screen?.busy(true)
		}
		thread {
			try {
				val shape = Images.shape(bytes)
				if (shape == null) {
					main.post { screen?.say("That was not a picture, so Jodi did not save it.") }
					return@thread
				}
				val name = Images.save(app, bytes, shape.mime)
				if (!give) {
					main.post { screen?.say("Saved in your gallery, in the folder Jodi.") }
					return@thread
				}
				lastFile.writeBytes(bytes)
				val picture = Picture(name, shape.width, shape.height, Images.small(bytes, shape), relay.sendPicture(bytes, shape.mime, shape.width, shape.height, prompt))
				smallFile.writeText(picture.small)
				main.post { deliver(picture) }
			} catch (e: Exception) {
				Log.w(TAG, "picture: $e")
				main.post {
					val why = "The picture could not be saved. Is the phone's storage full?"
					if (give) giveUp(why) else screen?.say(why)
				}
			} finally {
				main.post {
					handing = false
					screen?.busy(false)
					rest()
				}
			}
		}
	}

	private fun deliver(picture: Picture) {
		latest = picture
		job = null
		problem = null
		remember()
		screen?.given()
		val late = waiting.isEmpty()
		for ((id, timer) in waiting) {
			main.removeCallbacks(timer)
			answer(id, pictureText(picture), picture = picture)
		}
		waiting.clear()
		screen?.say(if (late) "Saved in your gallery. If Claude has stopped waiting, write \"done\" to it." else "Saved in your gallery and given to Claude.")
	}
}
