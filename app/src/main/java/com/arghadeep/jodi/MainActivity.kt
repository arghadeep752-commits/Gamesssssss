package com.arghadeep.jodi

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.MotionEvent
import android.view.View
import android.view.WindowInsets
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import org.json.JSONArray
import org.json.JSONObject
import kotlin.concurrent.thread
import kotlin.math.max
import kotlin.math.roundToInt

/** Claude on one side, ChatGPT on the other. Claude's commands come in through [Relay]. */
class MainActivity : Activity() {
	private enum class Size { BOTH, CLAUDE, CHATGPT }

	/** A picture that Claude asked for. */
	private class Job(val prompt: String, val newChat: Boolean, val since: Long = System.currentTimeMillis()) {
		var placed = false
		var sent = false
		/** Made by OpenAI's API, without the user. */
		var auto = false
		val fresh get() = System.currentTimeMillis() - since < 30 * 60_000L
	}

	companion object {
		private const val TAG = "Jodi"
		private const val FILES_REQUEST = 4711
		private const val CHATGPT_APP = "com.openai.chatgpt"
	}

	private val main = Handler(Looper.getMainLooper())
	private lateinit var kit: Kit
	private lateinit var store: Store
	private lateinit var relay: Relay
	private lateinit var root: FrameLayout
	private lateinit var sides: LinearLayout
	private lateinit var divider: FrameLayout
	private lateinit var grip: View
	private lateinit var sheet: Sheet
	private lateinit var claude: Pane
	private lateinit var gpt: Pane
	private lateinit var chat: Chat
	private lateinit var signIn: SignIn
	private lateinit var auto: Auto

	private var intro: View? = null
	private var banner: View? = null
	private var appCard: View? = null
	private var size = Size.BOTH
	private var typing: Pane? = null
	private var touched: Pane? = null
	private var online = false
	private var visible = false
	private var files: ValueCallback<Array<Uri>>? = null

	private var job: Job? = null
	private var latest: Picture? = null
	private val waiting = LinkedHashMap<String, Runnable>()
	private var handing = false
	private var problem: String? = null
	private val lastFile by lazy { java.io.File(filesDir, "last_picture") }
	private val smallFile by lazy { java.io.File(filesDir, "last_small") }

	// ------------------------------------------------------------ start

	override fun onCreate(state: Bundle?) {
		super.onCreate(state)
		kit = Kit(this)
		store = Store(this)
		auto = Auto(this)
		chat = Chat { gpt.page }
		signIn = SignIn(this, login)
		root = FrameLayout(this).apply { setBackgroundColor(Look.NIGHT) }
		sides = LinearLayout(this).apply { isBaselineAligned = false }
		claude = Pane(this, kit, "Claude", Look.CORAL, listOf("claude.ai", "claude.com", "anthropic.com"), panes)
		gpt = Pane(this, kit, "ChatGPT", Look.MINT, Chat.HOSTS, panes)
		claude.buttons({ toggle(Size.CLAUDE) }, { claudeMenu() })
		gpt.buttons({ toggle(Size.CHATGPT) }, { gptMenu() })
		buildDivider()
		sides.addView(claude.view)
		sides.addView(divider)
		sides.addView(gpt.view)
		root.addView(sides, FrameLayout.LayoutParams(MATCH, MATCH))
		setContentView(root)
		sheet = Sheet(kit, root)
		root.addOnLayoutChangeListener { _, l, t, r, b, ol, ot, orr, ob -> if (r - l != orr - ol || b - t != ob - ot) root.post { onRoom() } }
		root.setOnApplyWindowInsetsListener { view, insets ->
			root.post { onRoom() }
			view.onApplyWindowInsets(insets)
		}
		sides.orientation = orientationFor(resources.configuration)
		root.post { applySize() }

		recall()
		resize(runCatching { Size.valueOf(store.size) }.getOrDefault(Size.BOTH))
		relay = Relay(store.secret, commands)
		relay.start()
		refresh()
		if (store.introDone) openPages() else showIntro()
		takeShared(intent)
	}

	private fun openPages() {
		if (claude.page == null) claude.open(if (store.claudeSeen) store.claudePage else store.connectPage)
		if (store.useApp) showAppCard() else if (gpt.page == null) gpt.open(store.gptPage ?: Chat.HOME)
	}

	// ------------------------------------------------------------ nothing gets lost

	private fun remember() {
		val all = JSONObject()
		job?.let { all.put("job", JSONObject().put("prompt", it.prompt).put("new_chat", it.newChat).put("since", it.since).put("placed", it.placed).put("sent", it.sent).put("auto", it.auto)) }
		latest?.let { all.put("latest", JSONObject().put("name", it.name).put("width", it.width).put("height", it.height).put("link", it.link ?: "")) }
		store.work = all.toString()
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

	override fun onNewIntent(intent: Intent) {
		super.onNewIntent(intent)
		takeShared(intent)
	}

	override fun onResume() {
		super.onResume()
		visible = true
		claude.page?.onResume()
		gpt.page?.onResume()
		relay.poke(30_000)
	}

	override fun onPause() {
		visible = false
		CookieManager.getInstance().flush()
		super.onPause()
	}

	override fun onWindowFocusChanged(hasFocus: Boolean) {
		super.onWindowFocusChanged(hasFocus)
		if (hasFocus) main.postDelayed({ useCopiedLink(false) }, 400)
	}

	override fun onDestroy() {
		relay.stop()
		main.removeCallbacksAndMessages(null)
		files?.onReceiveValue(null)
		claude.close()
		gpt.close()
		super.onDestroy()
	}

	@Deprecated("Deprecated in Java")
	override fun onBackPressed() {
		val front = when (size) {
			Size.CLAUDE -> claude
			Size.CHATGPT -> gpt
			Size.BOTH -> listOf(claude, gpt).firstOrNull { it.focused }
		}
		when {
			sheet.close() -> {}
			front?.page?.canGoBack() == true -> front.page?.goBack()
			size != Size.BOTH -> resize(Size.BOTH)
			else -> moveTaskToBack(true)
		}
	}

	// ------------------------------------------------------------ the two sides

	@SuppressLint("ClickableViewAccessibility")
	private fun buildDivider() {
		divider = FrameLayout(this).apply {
			setBackgroundColor(Look.NIGHT)
			contentDescription = "Drag to change the sizes"
		}
		grip = View(this).apply { background = kit.fill(Look.FAINT, 3) }
		divider.addView(grip)
		divider.setOnTouchListener { _, event ->
			when (event.actionMasked) {
				MotionEvent.ACTION_DOWN -> grip.background = kit.fill(Look.SAND, 3)
				MotionEvent.ACTION_MOVE -> {
					val at = IntArray(2).also { sides.getLocationOnScreen(it) }
					val share = if (across) (event.rawX - at[0]) / max(sides.width, 1) else (event.rawY - at[1]) / max(sides.height, 1)
					store.split = share.coerceIn(0.25f, 0.75f)
					applySize()
				}
				MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> grip.background = kit.fill(Look.FAINT, 3)
			}
			true
		}
	}

	private val across get() = sides.orientation == LinearLayout.HORIZONTAL

	private fun orientationFor(config: Configuration) =
		if (config.orientation == Configuration.ORIENTATION_LANDSCAPE) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL

	override fun onConfigurationChanged(config: Configuration) {
		super.onConfigurationChanged(config)
		sides.orientation = orientationFor(config)
		root.post { applySize() }
	}

	private fun toggle(one: Size) = resize(if (size == one) Size.BOTH else one)

	private fun resize(next: Size) {
		size = next
		store.size = next.name
		claude.setFull(next == Size.CLAUDE)
		gpt.setFull(next == Size.CHATGPT)
		applySize()
	}

	/** While typing, the side with the keyboard gets the whole screen. */
	private fun onRoom() {
		val keyboard = root.rootWindowInsets?.let {
			if (Build.VERSION.SDK_INT >= 30) it.isVisible(WindowInsets.Type.ime()) else @Suppress("DEPRECATION") (it.systemWindowInsetBottom > kit.dp(120))
		} == true
		typing = if (keyboard && !sheet.open) listOfNotNull(touched, gpt, claude).firstOrNull { it.focused } else null
		applySize()
	}

	private fun applySize() {
		val showClaude = if (typing != null) typing === claude else size != Size.CHATGPT
		val showGpt = if (typing != null) typing === gpt else size != Size.CLAUDE
		val space = if (across) sides.width else sides.height
		if (space == 0) return
		val handle = kit.dp(16)
		claude.view.visibility = if (showClaude) View.VISIBLE else View.GONE
		gpt.view.visibility = if (showGpt) View.VISIBLE else View.GONE
		divider.visibility = if (showClaude && showGpt) View.VISIBLE else View.GONE
		val first = if (showGpt) (space * store.split).roundToInt() - handle / 2 else space
		fun set(view: View, length: Int, weight: Float) {
			val w = if (across) length else MATCH
			val h = if (across) MATCH else length
			val now = view.layoutParams as? LinearLayout.LayoutParams
			if (now == null || now.width != w || now.height != h || now.weight != weight) view.layoutParams = LinearLayout.LayoutParams(w, h, weight)
		}
		set(claude.view, first, 0f)
		set(divider, handle, 0f)
		set(gpt.view, 0, 1f)
		val wide = kit.dp(if (across) 4 else 44)
		if (grip.layoutParams?.width != wide) grip.layoutParams = FrameLayout.LayoutParams(wide, kit.dp(if (across) 44 else 4), android.view.Gravity.CENTER)
	}

	private val panes = object : Pane.Host {
		override fun onTouched(pane: Pane) {
			touched = pane
		}

		override fun onAddress(pane: Pane, url: String) {
			val uri = Uri.parse(url)
			if (pane === claude) {
				if (uri.host == "claude.ai" && listOf("/chat/", "/new", "/project/").any { uri.path.orEmpty().startsWith(it) }) {
					store.claudePage = url
					signIn.finished()
					hideBanner()
				}
				return
			}
			chat.opened(url)
			if (url.startsWith(Chat.HOME) && uri.path.orEmpty().contains("/c/")) store.gptPage = url
			// ChatGPT gives a chat its own address when the first message is sent.
			val now = job
			if (now != null && !now.placed && !store.useApp && url.startsWith(Chat.HOME) && Chat.signedIn()) {
				// The user has just signed in, and the prompt is still waiting.
				main.post { if (!now.placed) place(now, true) {} }
				return
			}
			if (now != null && now.placed && now.newChat && !now.sent && uri.path.orEmpty().contains("/c/")) {
				now.sent = true
				remember()
				sayPicture()
			}
		}

		override fun onLeave(pane: Pane, uri: Uri) = leave(pane, uri)

		override fun onDownload(pane: Pane, url: String) {
			Log.i(TAG, "download ${url.take(24)}")
			if (pane === claude) {
				if (url.startsWith("https://")) outside(Uri.parse(url)) else sheet.tell("Not possible here", "Open claude.ai in Chrome to download this file.", R.drawable.ic_info)
			} else {
				take(url, job?.fresh == true)
			}
		}

		override fun onPictureHeld(pane: Pane, url: String) {
			if (pane !== gpt) return
			sheet.page {
				title("This picture", R.drawable.ic_chat)
				add(kit.button("Give to Claude", Kit.Kind.MAIN) { sheet.close(); take(url, true) }, 18)
				add(kit.button("Save to gallery") { sheet.close(); take(url, false) }, 10)
				add(kit.button("Cancel", Kit.Kind.QUIET) { sheet.close() }, 4)
			}
		}

		override fun onFiles(callback: ValueCallback<Array<Uri>>, params: WebChromeClient.FileChooserParams): Boolean {
			files?.onReceiveValue(null)
			files = callback
			return try {
				startActivityForResult(params.createIntent(), FILES_REQUEST)
				true
			} catch (_: ActivityNotFoundException) {
				files = null
				false
			}
		}

		override fun onPageCreated(pane: Pane, page: WebView) {
			if (pane === gpt) chat.prepare(page)
		}

		override fun onPageLost(pane: Pane) {
			main.postDelayed({
				if (!isDestroyed && pane.page == null) {
					if (pane === claude) claude.open(store.claudePage) else if (!store.useApp) gpt.open(store.gptPage ?: Chat.HOME)
				}
			}, 1500)
		}
	}

	private fun leave(pane: Pane, uri: Uri) {
		when {
			uri.host == "accounts.google.com" && pane === claude -> {
				if (!signIn.pickAccount()) sheet.tell("No Google accounts", "Use \"Continue with email\" on Claude's page.", R.drawable.ic_info)
			}
			uri.host == "accounts.google.com" || uri.host == "appleid.apple.com" -> sheet.page {
				title("Sign in with your email", R.drawable.ic_info)
				say("Google and Apple do not allow their login inside other apps. Type the same address in the email box. ChatGPT then asks for your password or sends a code.")
				if (pane === gpt) {
					say("Does that not work for your account? Then use the ChatGPT app on this phone, where you are already signed in.")
					actions(
						kit.button("Use the app") { sheet.close(); useApp(true) },
						kit.button("OK", Kit.Kind.MAIN) { sheet.close() },
					)
				} else {
					actions(kit.button("OK", Kit.Kind.MAIN) { sheet.close() })
				}
			}
			uri.scheme == "https" || uri.scheme == "http" || uri.scheme == "mailto" -> outside(uri)
		}
	}

	private fun outside(uri: Uri) {
		try {
			startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
		} catch (_: ActivityNotFoundException) {
			sheet.tell("No app can open this link", uri.toString(), R.drawable.ic_info)
		}
	}

	@Deprecated("Deprecated in Java")
	override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
		super.onActivityResult(requestCode, resultCode, data)
		if (requestCode == SignIn.PICK_REQUEST) signIn.onPicked(resultCode, data)
		if (requestCode != FILES_REQUEST) return
		files?.onReceiveValue(if (resultCode == RESULT_OK) WebChromeClient.FileChooserParams.parseResult(resultCode, data) else null)
		files = null
	}

	// ------------------------------------------------------------ commands from Claude

	private val commands = object : Relay.Listener {
		override fun onOnline(online: Boolean) = runOnUiThread {
			this@MainActivity.online = online
			refresh()
		}

		override fun onClaudeSeen() = runOnUiThread { claudeIsHere() }

		override fun onCommand(id: String, tool: String, args: JSONObject) = runOnUiThread {
			claudeIsHere()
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
		refresh()
		if (store.introDone && !store.useApp && !auto.on && !Chat.signedIn()) {
			sheet.ask("Claude is connected", "Now sign in to ChatGPT. Use your email address there.", "Sign in", "Later", R.drawable.ic_check) { resize(Size.BOTH); gpt.open(Chat.HOME) }
		}
	}

	private fun statusText() = listOf(
		if (visible) "Jodi is open on the phone." else "Jodi is running, but it is not on the screen. The user has to open it to go on.",
		if (auto.on) "Automatic mode is on: OpenAI makes the pictures and the user does not have to do anything." else if (store.useApp) "Prompts go to the ChatGPT app of the phone." else if (Chat.signedIn()) "ChatGPT seems to be signed in." else "ChatGPT does not seem to be signed in yet.",
		when {
			latest != null -> "A picture is ready. Call get_image_from_chatgpt."
			problem != null -> problem.orEmpty()
			job?.auto == true -> "OpenAI is making a picture right now."
			job?.fresh == true -> if (job?.sent == true) "The prompt was sent. Waiting for the user to hand over the picture." else "A prompt is in ChatGPT's message box. Waiting for the user to tap Send."
			else -> "No picture is being made."
		},
	).joinToString(" ")

	private fun create(id: String, args: JSONObject) {
		val text = promptFor(args)
		if (text.isBlank()) return answer(id, "prompt is missing.", false)
		if (!store.introDone) return answer(id, "Jodi is not set up yet. Ask the user to open Jodi and tap Start.", false)
		if (sheet.open) sheet.close()
		if (size == Size.CLAUDE) resize(Size.BOTH)
		val next = Job(text, args.optBoolean("new_chat", true))
		job = next
		latest = null
		problem = null
		if (auto.on) return makeByItself(id, next, args)
		remember()
		val away = if (visible) "" else " Jodi is not on the screen right now, so first ask the user to open it."
		val then = "Tell the user this in one short sentence, in their language, then call get_image_from_chatgpt at once. It waits for the picture.$away"
		if (store.useApp) {
			if (visible) shareToApp()
			gpt.say("Prompt ready for the ChatGPT app", "Open") { shareToApp() }
			return answer(id, "The prompt was passed to the ChatGPT app. The user has to tap Send there. When the picture is ready, they tap Share on it and choose Jodi. $then")
		}
		val guide = "The user has to tap Send in ChatGPT. When the picture is ready, they press and hold it and choose \"Give to Claude\", or tap ChatGPT's own Download button. $then"
		if (!Chat.signedIn()) {
			// Without a login ChatGPT would send the prompt by itself, and it makes no pictures.
			val here = gpt.page?.url.orEmpty()
			if (here.isEmpty() || here.startsWith(Chat.HOME)) gpt.open(Chat.HOME)
			gpt.say("Sign in to ChatGPT first. Then tap Continue.", "Continue") { place(next, false) {} }
			return answer(id, "The user is not signed in to ChatGPT in Jodi yet. They have to sign in there with their email address. A free account is enough. The prompt then appears by itself. $guide")
		}
		place(next, true) { how ->
			when (how) {
				Placed.BOX -> answer(id, "The prompt is in ChatGPT's message box. $guide")
				Placed.CLIPBOARD -> answer(id, "Jodi could not write into the message box, so the prompt is on the clipboard. The user has to paste it into ChatGPT. $guide")
				Placed.REPLACED -> answer(id, "A newer prompt took its place.", false)
			}
		}
	}

	/** Automatic mode. The user does nothing. */
	private fun makeByItself(id: String, now: Job, args: JSONObject) {
		now.auto = true
		now.placed = true
		now.sent = true
		remember()
		val change = !now.newChat && lastFile.exists()
		gpt.say("Making the picture. You do not have to do anything.")
		gpt.busy(true)
		answer(id, "Automatic mode is on, and OpenAI is making the picture right now. The user does not have to do anything, so do not ask them to tap Send or anything else. Call get_image_from_chatgpt now. It waits for the picture.")
		thread {
			val made = auto.make(args.optString("prompt").trim(), args.optString("shape"), if (change) lastFile else null)
			runOnUiThread {
				if (job !== now) return@runOnUiThread
				if (made.bytes != null) return@runOnUiThread received(made.bytes, true)
				gpt.busy(false)
				giveUp(made.problem)
			}
		}
	}

	/** No picture will come: tell the user and Claude why. */
	private fun giveUp(why: String) {
		job = null
		problem = why
		remember()
		gpt.say(why)
		for ((waiter, late) in waiting) {
			main.removeCallbacks(late)
			answer(waiter, why, false)
		}
		waiting.clear()
	}

	private enum class Placed { BOX, CLIPBOARD, REPLACED }

	/** Puts the prompt into the message box. It never sends it. [byAddress] is only safe with a login. */
	private fun place(now: Job, byAddress: Boolean, done: (Placed) -> Unit) {
		if (job !== now) return done(Placed.REPLACED)
		now.placed = true
		remember()
		val url = if (now.newChat && byAddress) Chat.promptPage(now.prompt) else null
		if (url != null) {
			gpt.open(url)
			saySend()
			return done(Placed.BOX)
		}
		// Too long for an address, or meant for the chat that is open.
		if (now.newChat) gpt.open(Chat.HOME)
		fun tryWrite(tries: Int) {
			if (job !== now) return done(Placed.REPLACED)
			chat.write(now.prompt) { written ->
				when {
					written -> {
						saySend()
						done(Placed.BOX)
					}
					tries > 0 -> main.postDelayed({ tryWrite(tries - 1) }, 1000)
					else -> {
						copy("Prompt", now.prompt)
						gpt.say("The prompt is copied. Press and hold the message box, tap Paste, then Send.")
						done(Placed.CLIPBOARD)
					}
				}
			}
		}
		main.postDelayed({ tryWrite(15) }, if (now.newChat) 2500 else 0)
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

	private fun saySend() = gpt.say("Claude wrote the prompt. Tap Send in ChatGPT.")

	private fun sayPicture() = gpt.say("When the picture is ready, press and hold it, or tap Download.")

	private fun answer(id: String, text: String, ok: Boolean = true, picture: Picture? = null) {
		val content = JSONArray().put(JSONObject().put("type", "text").put("text", text))
		if (picture != null) content.put(JSONObject().put("type", "image").put("data", picture.small).put("mimeType", "image/jpeg"))
		relay.sendResult(id, JSONObject().put("ok", ok).put("content", content).toString())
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
				now != null && !now.placed && !store.useApp -> "The user has not signed in to ChatGPT yet."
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
			else "There is no link to the full file this time, because the upload did not work. The user can press and hold the picture again to retry.\n") +
			"The user also has it in the phone's gallery: Pictures/Jodi/${p.name}"

	/** Loads a picture the user tapped or held, saves it, and gives it to Claude when [give] is set. */
	private fun take(url: String, give: Boolean) {
		gpt.say("Saving the picture")
		gpt.busy(true)
		chat.load(url) { bytes ->
			gpt.busy(false)
			if (bytes == null) gpt.say("The picture could not be loaded. Try the other way: press and hold it, or tap Download.") else received(bytes, give)
		}
	}

	private fun received(bytes: ByteArray, give: Boolean) {
		val prompt = job?.takeIf { it.fresh }?.prompt.orEmpty()
		handing = give
		if (give) gpt.say("Giving the picture to Claude")
		gpt.busy(give)
		thread {
			try {
				val shape = Images.shape(bytes)
				if (shape == null) {
					runOnUiThread { gpt.say("That was not a picture, so Jodi did not save it.") }
					return@thread
				}
				val name = Images.save(this, bytes, shape.mime)
				if (give) lastFile.writeBytes(bytes)
				val picture = if (give) Picture(name, shape.width, shape.height, Images.small(bytes, shape), relay.sendPicture(bytes, shape.mime, shape.width, shape.height, prompt)) else null
				if (picture != null) smallFile.writeText(picture.small)
				runOnUiThread { if (picture != null) deliver(picture) else gpt.say("Saved in your gallery, in the folder Jodi.") }
			} catch (e: Exception) {
				Log.w(TAG, "picture: $e")
				runOnUiThread {
					val why = "The picture could not be saved. Is the phone's storage full?"
					if (give) giveUp(why) else gpt.say(why)
				}
			} finally {
				runOnUiThread {
					handing = false
					gpt.busy(false)
				}
			}
		}
	}

	private fun deliver(picture: Picture) {
		latest = picture
		job = null
		problem = null
		remember()
		if (size == Size.CHATGPT) resize(Size.BOTH)
		if (waiting.isEmpty()) {
			gpt.say("Saved in your gallery. If Claude has stopped waiting, write \"done\" to it.")
			return
		}
		for ((id, late) in waiting) {
			main.removeCallbacks(late)
			answer(id, pictureText(picture), picture = picture)
		}
		waiting.clear()
		gpt.say("Saved in your gallery and given to Claude.")
	}

	// ------------------------------------------------------------ the ChatGPT app of the phone

	private fun useApp(on: Boolean) {
		if (on && packageManager.getLaunchIntentForPackage(CHATGPT_APP) == null) {
			sheet.tell("The ChatGPT app is not installed", "Install it from the Play Store, or use ChatGPT on this side.", R.drawable.ic_info)
			return
		}
		store.useApp = on
		gpt.quiet()
		if (on) {
			gpt.close()
			showAppCard()
		} else {
			appCard?.let { gpt.body.removeView(it) }
			appCard = null
			gpt.open(Chat.HOME)
		}
		refresh()
	}

	private fun showAppCard() {
		if (appCard != null) return
		val column = kit.column().apply { setPadding(kit.dp(20), kit.dp(18), kit.dp(20), kit.dp(20)) }
		column.addView(kit.text("ChatGPT runs in its own app", 19f, Look.INK, 2), kit.line())
		column.addView(kit.text("1. Ask Claude for a picture. The ChatGPT app opens with the prompt.\n2. Tap Send there.\n3. When the picture is ready, tap Share on it and choose Jodi.", 14.5f, Look.SOFT), kit.line(top = 8))
		column.addView(kit.text("To see both at once, open Android's split screen with Jodi and ChatGPT.", 14.5f, Look.SOFT), kit.line(top = 8))
		column.addView(kit.button("Open the ChatGPT app", Kit.Kind.MAIN) { shareToApp() }, kit.line(top = 16))
		column.addView(kit.button("Use ChatGPT on this side") { useApp(false) }, kit.line(top = 10))
		val card = ScrollView(this).apply {
			background = kit.night()
			addView(column)
		}
		appCard = card
		gpt.cover(card)
	}

	/** Passes the prompt on with Android's normal Share. Without a prompt it only opens the app. */
	private fun shareToApp() {
		val text = job?.takeIf { it.fresh }?.prompt
		val flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_LAUNCH_ADJACENT
		if (text != null) {
			copy("Prompt", text)
			try {
				startActivity(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text).setPackage(CHATGPT_APP).addFlags(flags))
				return
			} catch (_: ActivityNotFoundException) {
				gpt.say("The prompt is copied. Paste it in ChatGPT and tap Send.")
			}
		}
		packageManager.getLaunchIntentForPackage(CHATGPT_APP)?.let { startActivity(it.addFlags(flags)) }
			?: sheet.tell("The ChatGPT app is not installed", "Install it from the Play Store, or use ChatGPT on this side.", R.drawable.ic_info)
	}

	/** A picture that the user shared to Jodi from another app. */
	private fun takeShared(intent: Intent?) {
		if (intent?.action != Intent.ACTION_SEND || intent.type?.startsWith("image/") != true) return
		val uri = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java) else @Suppress("DEPRECATION") intent.getParcelableExtra(Intent.EXTRA_STREAM)
		intent.action = null
		if (uri?.scheme != "content") return
		thread {
			val bytes = runCatching { contentResolver.openInputStream(uri)?.use { it.readBytes() } }.getOrNull()
			runOnUiThread { if (bytes == null) gpt.say("The shared picture could not be read.") else received(bytes, true) }
		}
	}

	// ------------------------------------------------------------ signing in to Claude

	private val login = object : SignIn.Host {
		override fun page() = claude.page
		override fun open(url: String) = claude.open(url)
		override fun isClaude(uri: Uri) = claude.owns(uri)
		override fun onMailSent(email: String) =
			showBanner("Claude sent a login mail to $email. Open it, press and hold the login button and choose Copy link. Then come back here.")
		override fun onMailFailed(email: String) =
			showBanner("Type $email under \"Continue with email\". In the mail, press and hold the login button, choose Copy link, and come back here.")
	}

	private fun showBanner(message: String) {
		hideBanner()
		val column = kit.column(14).apply {
			background = kit.framed(18, Look.PANEL)
			elevation = kit.dpf(10f)
			isClickable = true
		}
		column.addView(kit.text(message, 14f, Look.INK), kit.line())
		val row = kit.row()
		row.addView(kit.button("Open Gmail", Kit.Kind.MAIN, height = 44) { signIn.openGmail() }, LinearLayout.LayoutParams(0, MATCH, 1f))
		row.addView(kit.button("Paste link", height = 44) { useCopiedLink(true) }, LinearLayout.LayoutParams(0, MATCH, 1f).apply { marginStart = kit.dp(8) })
		column.addView(row, kit.line(top = 10))
		column.addView(kit.button("Close", Kit.Kind.QUIET, height = 44) { hideBanner() }, kit.line(top = 4))
		banner = column
		claude.below(column)
		kit.appear(column)
	}

	private fun hideBanner() {
		banner?.let { claude.body.removeView(it) }
		banner = null
	}

	private fun useCopiedLink(asked: Boolean) {
		val link = signIn.copiedLink(asked)
		if (link != null) {
			signIn.finished()
			hideBanner()
			claude.open(link)
		} else if (asked) {
			sheet.tell("No login link copied", "Open the mail from Claude, press and hold the login button and choose Copy link. Then tap Paste link again.", R.drawable.ic_paste)
		}
	}

	// ------------------------------------------------------------ first start

	private fun showIntro() {
		val column = kit.column().apply { setPadding(kit.dp(22), kit.dp(24), kit.dp(22), kit.dp(12)) }
		column.addView(kit.logo(20), LinearLayout.LayoutParams(kit.dp(72), kit.dp(72)))
		column.addView(kit.text("Claude and ChatGPT, side by side", 24f, Look.INK, 2), kit.line(top = 16))
		fun point(number: String, heading: String, words: String) {
			val row = kit.row().apply { gravity = android.view.Gravity.TOP }
			row.addView(kit.text(number, 17f, Look.SAND, 2), LinearLayout.LayoutParams(kit.dp(26), WRAP))
			val text = kit.column()
			text.addView(kit.text(heading, 16f, Look.INK, 1))
			text.addView(kit.text(words, 14.5f, Look.SOFT), kit.line(top = 3))
			row.addView(text, kit.line(0, weight = 1f))
			column.addView(row, kit.line(top = 16))
		}
		point("1", "Connect Claude", "Sign in. Claude then shows the Jodi connector. Choose \"No sign-in\" if it asks, and tap Add.")
		point("2", "Sign in to ChatGPT", "Use your email address, a free account is enough. Google's login button does not work inside other apps.")
		point("3", "Ask Claude for a picture", "Claude writes the prompt into ChatGPT. You tap Send. When the picture is ready, press and hold it and choose \"Give to Claude\".")
		val page = kit.column().apply {
			background = kit.night()
			isClickable = true
		}
		page.addView(ScrollView(this).apply { addView(column) }, LinearLayout.LayoutParams(MATCH, 0, 1f))
		page.addView(kit.button("Start", Kit.Kind.MAIN, height = 52) { closeIntro() }, kit.line(left = 18, right = 18, top = 8, bottom = 16))
		intro = page
		root.addView(page, FrameLayout.LayoutParams(MATCH, MATCH))
	}

	private fun closeIntro() {
		val first = !store.introDone
		store.introDone = true
		intro?.let { root.removeView(it) }
		intro = null
		if (first && !store.claudeSeen) resize(Size.CLAUDE)
		openPages()
	}

	// ------------------------------------------------------------ menus

	private fun refresh() {
		claude.status(
			when {
				!online -> "Connecting"
				store.claudeSeen -> "Connected"
				else -> "Add the connector to begin"
			}, if (!online) Look.BAD else if (store.claudeSeen) Look.GOOD else Look.SAND
		)
		gpt.status(if (auto.on) "Automatic" else if (store.useApp) "In its own app" else "")
	}

	private fun claudeMenu() = sheet.page(320) {
		title("Claude")
		add(kit.button("New chat") { sheet.close(); claude.open("https://claude.ai/new") }, 16)
		add(kit.button("Reload the page") { sheet.close(); claude.page?.reload() ?: claude.open(store.claudePage) }, 8)
		add(kit.button(if (store.claudeSeen) "Add the connector again" else "Add the connector") { sheet.close(); resize(Size.CLAUDE); claude.open(store.connectPage) }, 8)
		add(kit.button("Copy the connector link") { copyLink() }, 8)
		add(kit.button("Paste login link") { sheet.close(); useCopiedLink(true) }, 8)
		add(kit.button("Make a new connector link") { askNewLink() }, 8)
		add(kit.button("How it works", Kit.Kind.QUIET) { sheet.close(); showIntro() }, 4)
	}

	private fun gptMenu() = sheet.page(320) {
		title("ChatGPT")
		add(kit.button(if (auto.on) "Automatic mode is on" else "Automatic mode", Kit.Kind.MAIN) { showAuto() }, 16)
		if (!store.useApp) {
			add(kit.button("New chat") { sheet.close(); gpt.open(Chat.HOME) }, 8)
			add(kit.button("Reload the page") { sheet.close(); gpt.page?.reload() ?: gpt.open(Chat.HOME) }, 8)
		}
		add(kit.button(if (store.useApp) "Use ChatGPT on this side" else "Use the ChatGPT app instead") { sheet.close(); useApp(!store.useApp) }, 8)
		add(kit.button("About", Kit.Kind.QUIET) { about() }, 4)
	}

	/** No taps at all, with OpenAI's official API instead of the ChatGPT page. */
	private fun showAuto() {
		if (auto.hasKey) {
			sheet.page {
				title("Automatic mode", R.drawable.ic_check)
				say(if (auto.on) "On. You ask Claude, and the picture comes by itself." else "Off. You tap Send in ChatGPT yourself.")
				say("At most ${Auto.PER_DAY} pictures a day, to protect your OpenAI balance.")
				add(kit.button(if (auto.on) "Switch off" else "Switch on", Kit.Kind.MAIN) { auto.on = !auto.on; refresh(); sheet.close() }, 18)
				add(kit.button("Remove the key from this phone") { auto.forget(); refresh(); sheet.close() }, 10)
				add(kit.button("Close", Kit.Kind.QUIET) { sheet.close() }, 4)
			}
			return
		}
		val field = android.widget.EditText(this).apply {
			hint = "Paste your OpenAI key"
			setTextColor(Look.INK)
			setHintTextColor(Look.SOFT)
			textSize = 15f
			inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
			isSingleLine = true
			minimumHeight = kit.dp(50)
			setPadding(kit.dp(14), 0, kit.dp(14), 0)
			background = kit.fill(Look.CARD, 12, Look.FAINT)
		}
		sheet.page {
			title("Automatic mode", R.drawable.ic_chat)
			say("You only write to Claude. OpenAI makes the picture and Claude gets it. Nothing to tap.")
			say("This uses OpenAI's paid API, about 1 to 5 US cents for a picture. ChatGPT Plus does not include it. The key stays on this phone.")
			add(field, 16)
			val note = say("", 8, Look.SAND)
			add(kit.button("Get a key", Kit.Kind.QUIET) { outside(Uri.parse("https://platform.openai.com/api-keys")) }, 4)
			var busy = false
			actions(
				kit.button("Cancel") { sheet.close() },
				kit.button("Switch on", Kit.Kind.MAIN) {
					val key = field.text.toString().trim()
					when {
						busy -> {}
						!key.startsWith("sk-") || key.contains(' ') -> note.text = "An OpenAI key starts with sk-"
						else -> {
							busy = true
							note.text = "Checking the key"
							thread {
								val wrong = auto.check(key)
								runOnUiThread {
									busy = false
									if (wrong != null) {
										note.text = wrong
									} else {
										auto.save(key)
										refresh()
										sheet.tell("Automatic mode is on", "Ask Claude for a picture. You do not have to tap anything.", R.drawable.ic_check)
									}
								}
							}
						}
					}
				}, top = 8
			)
		}
	}

	private fun about() = sheet.page {
		title("Jodi ${BuildConfig.VERSION_NAME}", R.drawable.ic_info)
		say("Jodi shows claude.ai and chatgpt.com with your own accounts. It is not made by Anthropic or OpenAI.")
		say("Pictures that you give to Claude get a link, so Claude can use them in your projects. Anyone who has the link can open that picture.")
		say("OpenAI does not allow apps to use ChatGPT by themselves. That is why you tap Send there. In automatic mode the pictures come from OpenAI's API, where this is allowed.")
		actions(kit.button("Close", Kit.Kind.MAIN) { sheet.close() })
	}

	private fun copy(label: String, text: String) =
		(getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText(label, text))

	private fun copyLink() {
		copy("Jodi connector link", store.connectorUrl)
		sheet.tell("Link copied", "In Claude, add a custom connector, paste the link and choose \"No sign-in\".\n\nKeep the link private. Anyone who has it can write prompts into ChatGPT in this app and see the pictures you hand over.", R.drawable.ic_check)
	}

	private fun askNewLink() = sheet.ask("Make a new link?", "The old link stops working at once. Remove the old Jodi connector in Claude and connect again.", "Make new link", icon = R.drawable.ic_link) {
		relay.stop()
		relay = Relay(store.newSecret(), commands)
		relay.start()
		refresh()
	}
}
