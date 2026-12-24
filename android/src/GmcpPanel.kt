package org.godotengine.editor.gmcp

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Message
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.PopupMenu
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isVisible
import org.godotengine.editor.R
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** The Claude side of the window: a small bar, the claude.ai page and the divider. */
internal class GmcpPanel(private val gmcp: Gmcp) : GmcpSignIn.Host {
	private enum class Size { SPLIT, FULL, HIDDEN }

	companion object {
		private const val FILES_REQUEST = 4711
		private const val CLAUDE_APP = "com.anthropic.claude"
		private val BAR = Color.rgb(32, 34, 41)
		private val INK = Color.rgb(236, 236, 240)
		private val SOFT = Color.rgb(168, 172, 184)
		private val ACCENT = Color.rgb(255, 209, 102)
		private val GOOD = Color.rgb(107, 203, 119)
		private val BAD = Color.rgb(240, 113, 103)
	}

	private val activity = gmcp.activity
	private val store = gmcp.store
	private val density = activity.resources.displayMetrics.density

	private lateinit var root: LinearLayout
	private lateinit var side: LinearLayout
	private lateinit var divider: View
	private lateinit var editor: View
	private lateinit var tab: View
	private lateinit var bar: LinearLayout
	private lateinit var dot: View
	private lateinit var title: TextView
	private lateinit var expand: ImageView
	private lateinit var body: FrameLayout
	private lateinit var loadBar: ProgressBar

	private var web: WebView? = null
	private var banner: View? = null
	private var chromeCard: View? = null
	private var intro: View? = null
	private var files: ValueCallback<Array<Uri>>? = null
	private var size = Size.SPLIT
	private var online = false
	private var keyboard = false
	private var toolUntil = 0L
	private var offered = false
	private var sawLogin = false
	private var worked = false
	private var chromeEdge = 0
	private val signIn by lazy { GmcpSignIn(activity, this) }
	private val chrome by lazy { GmcpChrome(activity) { edge -> if (edge != chromeEdge) { chromeEdge = edge; applySize() } } }

	private fun dp(value: Int) = (value * density).roundToInt()

	private fun box(color: Int, radius: Int) = GradientDrawable().apply {
		setColor(color)
		cornerRadius = dp(radius).toFloat()
	}

	// ------------------------------------------------------------ building the view

	fun attach() {
		root = activity.findViewById(R.id.gmcp_root) ?: return
		side = activity.findViewById(R.id.gmcp_side)
		divider = activity.findViewById(R.id.gmcp_divider)
		editor = activity.findViewById(R.id.gmcp_editor)
		tab = activity.findViewById(R.id.gmcp_tab)

		side.setBackgroundColor(BAR)
		buildBar()
		body = FrameLayout(activity)
		side.addView(body, LinearLayout.LayoutParams(MATCH, 0, 1f))
		loadBar = ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal).apply {
			isVisible = false
			max = 100
		}
		body.addView(loadBar, FrameLayout.LayoutParams(MATCH, dp(3), Gravity.TOP))

		buildDivider()
		tab.background = box(BAR, 10)
		tab.contentDescription = "Show Claude"
		tab.setOnClickListener { resize(Size.SPLIT) }

		root.orientation = orientationFor(activity.resources.configuration)
		resize(if (store.panelHidden) Size.HIDDEN else Size.SPLIT)
		root.addOnLayoutChangeListener { _, l, t, r, b, ol, ot, orr, ob ->
			if (r - l != orr - ol || b - t != ob - ot) root.post { applySize() }
		}
		activity.window.decorView.viewTreeObserver.addOnWindowFocusChangeListener { focused -> if (focused) root.postDelayed({ useCopiedLink(false) }, 400) }
		when {
			!store.introDone -> showIntro()
			store.useChrome -> showChromeCard()
			else -> root.postDelayed({ if (web == null) openPage(store.lastPage) }, 1200)
		}
		refreshTitle()
	}

	private fun buildBar() {
		bar = LinearLayout(activity).apply {
			orientation = LinearLayout.HORIZONTAL
			gravity = Gravity.CENTER_VERTICAL
			setPadding(dp(12), 0, dp(2), 0)
		}
		dot = View(activity).apply { background = box(SOFT, 5) }
		bar.addView(dot, LinearLayout.LayoutParams(dp(9), dp(9)))
		title = TextView(activity).apply {
			setTextColor(INK)
			setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
			maxLines = 1
			ellipsize = TextUtils.TruncateAt.END
			setPadding(dp(8), 0, dp(6), 0)
		}
		bar.addView(title, LinearLayout.LayoutParams(0, WRAP, 1f))
		bar.addView(button(R.drawable.gmcp_link, "Connect Claude") { connect() })
		expand = button(R.drawable.gmcp_expand, "Make Claude bigger") { resize(if (size == Size.FULL) Size.SPLIT else Size.FULL) }
		bar.addView(expand)
		bar.addView(button(R.drawable.gmcp_hide, "Hide Claude") { resize(Size.HIDDEN) })
		bar.addView(button(R.drawable.gmcp_more, "More") { showMenu(it) })
		side.addView(bar, LinearLayout.LayoutParams(MATCH, dp(40)))
	}

	private fun button(icon: Int, label: String, action: (View) -> Unit) = ImageView(activity).apply {
		setImageResource(icon)
		setColorFilter(INK)
		scaleType = ImageView.ScaleType.CENTER
		contentDescription = label
		isClickable = true
		isFocusable = false
		val ripple = TypedValue()
		activity.theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, ripple, true)
		setBackgroundResource(ripple.resourceId)
		setOnClickListener { action(it) }
		layoutParams = LinearLayout.LayoutParams(dp(40), dp(40))
	}

	@SuppressLint("ClickableViewAccessibility")
	private fun buildDivider() {
		divider.setBackgroundColor(BAR)
		divider.setOnTouchListener { _, event ->
			when (event.actionMasked) {
				MotionEvent.ACTION_DOWN -> true
				MotionEvent.ACTION_MOVE -> {
					val at = IntArray(2).also { root.getLocationOnScreen(it) }
					val share = if (root.orientation == LinearLayout.HORIZONTAL) (event.rawX - at[0]) / max(root.width, 1) else (event.rawY - at[1]) / max(root.height, 1)
					store.split = share.coerceIn(0.25f, 0.7f)
					applySize()
					true
				}
				MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
					placeGameWindow()
					true
				}
				else -> false
			}
		}
	}

	private fun resize(next: Size) {
		size = next
		store.panelHidden = next == Size.HIDDEN
		expand.setImageResource(if (next == Size.FULL) R.drawable.gmcp_shrink else R.drawable.gmcp_expand)
		expand.contentDescription = if (next == Size.FULL) "Show Godot next to Claude" else "Make Claude bigger"
		applySize()
		if (next != Size.HIDDEN && web == null && store.introDone && !store.useChrome) openPage(store.lastPage)
		if (next == Size.HIDDEN) web?.onPause() else web?.onResume()
		root.post { placeGameWindow() }
	}

	private fun applySize() {
		val across = root.orientation == LinearLayout.HORIZONTAL
		val space = if (across) root.width else root.height
		side.isVisible = size != Size.HIDDEN
		divider.isVisible = size == Size.SPLIT
		tab.isVisible = size == Size.HIDDEN
		val handle = dp(12)
		val part = when (size) {
			Size.HIDDEN -> 0
			Size.SPLIT -> if (store.useChrome && chromeEdge > 0 && across) chromeSide(space) else (space * store.split).roundToInt()
			Size.FULL -> space
		}
		fun set(view: View, length: Int, weight: Float) {
			val p = view.layoutParams as LinearLayout.LayoutParams
			val w = if (across) length else MATCH
			val h = if (across) MATCH else length
			if (p.width != w || p.height != h || p.weight != weight) {
				p.width = w
				p.height = h
				p.weight = weight
				view.layoutParams = p
			}
		}
		set(side, part, 0f)
		set(divider, handle, 0f)
		// Behind a full Claude page Godot keeps its size, just outside the screen.
		if (size == Size.FULL) set(editor, (space * (1 - store.split)).roundToInt() - handle, 0f) else set(editor, 0, 1f)
	}

	/** Godot starts where Chrome ends. */
	private fun chromeSide(space: Int): Int {
		val at = IntArray(2).also { root.getLocationOnScreen(it) }
		return (chromeEdge - at[0] - dp(12)).coerceIn(space / 4, space * 3 / 4)
	}

	private fun orientationFor(config: Configuration) =
		if (config.orientation == Configuration.ORIENTATION_PORTRAIT) LinearLayout.VERTICAL else LinearLayout.HORIZONTAL

	fun onConfigurationChanged(config: Configuration) {
		if (!::root.isInitialized) return
		root.orientation = orientationFor(config)
		root.post { applySize() }
	}

	/** Puts the floating game window over the Godot side, unless the user has moved it. */
	fun placeGameWindow() {
		if (!::root.isInitialized || root.width == 0 || root.orientation != LinearLayout.HORIZONTAL || size == Size.FULL) return
		val prefs = gmcp.prefs("embedded_game_window_prefs")
		val now = listOf("x", "y", "width", "height").joinToString(",") { prefs.getInt("embedded_window_$it", -1).toString() }
		if (now != "-1,-1,-1,-1" && now != store.gameWindow) return
		val menu = dp(48)
		val roomW = editor.width * 0.94f
		val roomH = root.height * 0.94f - menu
		val shape = if (gmcp.isPortraitGame()) 9f / 16f else 16f / 9f
		val width = max(min(roomW, roomH * shape).roundToInt(), 400)
		val height = max((width / shape).roundToInt() + menu, 400)
		val at = IntArray(2).also { root.getLocationOnScreen(it) }
		val x = at[0] + root.width - width
		val y = max(at[1] + root.height - height, 0)
		prefs.edit().putInt("embedded_window_x", x).putInt("embedded_window_y", y)
			.putInt("embedded_window_width", width).putInt("embedded_window_height", height).apply()
		store.gameWindow = "$x,$y,$width,$height"
	}

	// ------------------------------------------------------------ keyboard

	/** Moves the Claude page above the keyboard. Returns true when the keyboard belongs to Claude. */
	fun onInsets(insets: WindowInsetsCompat): Boolean {
		if (!::root.isInitialized) return false
		val mine = web?.hasFocus() == true
		val ime = if (insets.isVisible(WindowInsetsCompat.Type.ime())) insets.getInsets(WindowInsetsCompat.Type.ime()).bottom else 0
		val at = IntArray(2).also { root.getLocationOnScreen(it) }
		val below = activity.window.decorView.height - (at[1] + root.height)
		val lift = if (mine) max(ime - max(below, 0), 0) else 0
		if (side.paddingBottom != lift) side.setPadding(0, 0, 0, lift)
		keyboard = lift > 0
		// In landscape every bit of height counts while typing.
		bar.isVisible = !(keyboard && root.orientation == LinearLayout.HORIZONTAL)
		return mine && ime > 0
	}

	// ------------------------------------------------------------ status

	private val sayOffline = Runnable {
		online = false
		refreshTitle()
	}

	/** Short gaps are normal, because the connection is renewed every two minutes. */
	fun setOnline(value: Boolean) {
		if (!::root.isInitialized) return
		root.removeCallbacks(sayOffline)
		if (value) {
			online = true
			refreshTitle()
		} else {
			root.postDelayed(sayOffline, 6000)
		}
	}

	/** Claude has looked at the connector. It may still be on the page where the user taps Add. */
	fun setClaudeSeen() {
		store.claudeSeen = true
		refreshTitle()
	}

	fun showTool(tool: String) {
		if (!::root.isInitialized) return
		if (!worked) {
			worked = true
			store.claudeSeen = true
			if (size == Size.FULL) resize(Size.SPLIT)
		}
		toolUntil = System.currentTimeMillis() + 2500
		title.text = "Claude: ${tool.replace('_', ' ')}"
		dot.background = box(ACCENT, 5)
		title.postDelayed({ if (System.currentTimeMillis() >= toolUntil) refreshTitle() }, 2600)
	}

	private fun refreshTitle() {
		if (!::root.isInitialized) return
		val (text, color) = when {
			!online -> "Connecting..." to BAD
			!store.claudeSeen -> "Not connected yet" to ACCENT
			else -> (if (worked) "Claude connected" else "Ready for Claude") to GOOD
		}
		title.text = text
		dot.background = box(color, 5)
	}

	// ------------------------------------------------------------ first start

	private fun showIntro() {
		val column = LinearLayout(activity).apply {
			orientation = LinearLayout.VERTICAL
			setPadding(dp(20), dp(12), dp(20), dp(20))
		}
		fun text(value: String, sp: Float, color: Int, top: Int, bold: Boolean = false) = TextView(activity).apply {
			this.text = value
			setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
			setTextColor(color)
			if (bold) typeface = android.graphics.Typeface.DEFAULT_BOLD
			setLineSpacing(0f, 1.15f)
			setPadding(0, dp(top), 0, 0)
			column.addView(this)
		}
		fun action(label: String, strong: Boolean, run: () -> Unit) = TextView(activity).apply {
			text = label
			setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
			typeface = android.graphics.Typeface.DEFAULT_BOLD
			gravity = Gravity.CENTER
			minHeight = dp(48)
			setTextColor(if (strong) BAR else INK)
			background = box(if (strong) ACCENT else Color.rgb(54, 57, 68), 10)
			setOnClickListener { run() }
			column.addView(this, LinearLayout.LayoutParams(MATCH, WRAP).apply { topMargin = dp(10) })
		}
		text("Claude and Godot, side by side", 19f, INK, 4, true)
		text("1. Sign in and connect", 15f, INK, 16, true)
		text("Tap \"Continue with Google\" on the next page to see the Google accounts of this phone. After signing in, check the Gmcp connector and tap Add.", 14f, SOFT, 2)
		action("Start", true) { closeIntro(store.connectPage, true) }
		text("2. Ask Claude", 15f, INK, 18, true)
		text("Try: \"Make a simple 3D runner game in Godot.\"", 14f, SOFT, 2)
		action("Use Claude in Chrome next to Godot", false) { chooseChrome() }
		text("With Chrome the Google login needs no mail, because Chrome already knows your accounts.", 14f, SOFT, 6)
		intro = ScrollView(activity).apply {
			setBackgroundColor(BAR)
			addView(column)
		}
		body.addView(intro, FrameLayout.LayoutParams(MATCH, MATCH))
	}

	private fun closeIntro(page: String?, big: Boolean = false) {
		store.introDone = true
		intro?.let { body.removeView(it) }
		intro = null
		if (big) resize(Size.FULL)
		if (page != null) openPage(page)
	}

	// ------------------------------------------------------------ signing in

	private fun googleSignIn() {
		if (!signIn.pickAccount()) dialog("No Google accounts", "This phone has no Google account list. Use \"Continue with email\" on the page.")
	}

	override fun page() = web

	override fun open(url: String) = openPage(url)

	override fun onMailSent(email: String) = showBanner(
		"Claude sent a login mail to $email. Open it, press and hold the login button in the mail and choose Copy link. Then come back here."
	)

	override fun onMailFailed(email: String) = showBanner(
		"Type $email under \"Continue with email\". In the mail, press and hold the login button, choose Copy link, and come back here."
	)

	private fun showBanner(message: String) {
		hideBanner()
		val column = LinearLayout(activity).apply {
			orientation = LinearLayout.VERTICAL
			setPadding(dp(14), dp(10), dp(14), dp(12))
			background = box(BAR, 12)
			isClickable = true
		}
		column.addView(TextView(activity).apply {
			text = message
			setTextColor(INK)
			setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
			setLineSpacing(0f, 1.1f)
		})
		val row = LinearLayout(activity).apply { orientation = LinearLayout.HORIZONTAL }
		fun small(label: String, strong: Boolean, run: () -> Unit) = row.addView(TextView(activity).apply {
			text = label
			gravity = Gravity.CENTER
			minHeight = dp(44)
			setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
			typeface = android.graphics.Typeface.DEFAULT_BOLD
			setTextColor(if (strong) BAR else INK)
			background = box(if (strong) ACCENT else Color.rgb(54, 57, 68), 10)
			setOnClickListener { run() }
		}, LinearLayout.LayoutParams(0, WRAP, 1f).apply { marginEnd = dp(6); topMargin = dp(8) })
		small("Open Gmail", true) { signIn.openGmail() }
		small("Paste link", false) { useCopiedLink(true) }
		small("Use Chrome", false) { chooseChrome() }
		small("Close", false) { hideBanner() }
		column.addView(row)
		banner = column
		body.addView(column, FrameLayout.LayoutParams(MATCH, WRAP, Gravity.BOTTOM).apply { setMargins(dp(8), 0, dp(8), dp(8)) })
	}

	private fun hideBanner() {
		banner?.let { body.removeView(it) }
		banner = null
	}

	/** Opened in this page, the link signs in at once, without a code. */
	private fun useCopiedLink(asked: Boolean) {
		val link = signIn.copiedLink(asked)
		if (link != null) {
			signIn.finished()
			hideBanner()
			openPage(link)
		} else if (asked) {
			dialog("No login link copied", "Open the mail from Claude, press and hold the login button and choose Copy link. Then tap Paste link again.")
		}
	}

	// ------------------------------------------------------------ Claude in Chrome

	private fun chooseChrome() {
		val version = chrome.version
		if (version < 120) {
			dialog(if (version == 0) "Chrome is not installed" else "Chrome is too old", "Install or update Chrome from the Play Store. Gmcp needs Chrome 120 or newer for this.")
			return
		}
		store.useChrome = true
		hideBanner()
		closeIntro(null)
		web?.let {
			body.removeView(it)
			it.destroy()
		}
		web = null
		resize(Size.SPLIT)
		showChromeCard()
		openChrome(if (store.claudeSeen) "https://claude.ai/new" else store.connectPage)
	}

	private fun openChrome(url: String) {
		if (size != Size.SPLIT) resize(Size.SPLIT)
		root.post {
			val at = IntArray(2).also { root.getLocationOnScreen(it) }
			chrome.open(url, at[0] + side.width + dp(12))
		}
	}

	/** What is left on this side when the Chrome sheet is closed. */
	private fun showChromeCard() {
		if (chromeCard != null) return
		val column = LinearLayout(activity).apply {
			orientation = LinearLayout.VERTICAL
			setPadding(dp(20), dp(16), dp(20), dp(20))
			setBackgroundColor(BAR)
		}
		column.addView(TextView(activity).apply {
			text = "Claude runs in Chrome"
			setTextColor(INK)
			setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
			typeface = android.graphics.Typeface.DEFAULT_BOLD
		})
		fun action(label: String, strong: Boolean, run: () -> Unit) = column.addView(TextView(activity).apply {
			text = label
			gravity = Gravity.CENTER
			minHeight = dp(48)
			setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
			typeface = android.graphics.Typeface.DEFAULT_BOLD
			setTextColor(if (strong) BAR else INK)
			background = box(if (strong) ACCENT else Color.rgb(54, 57, 68), 10)
			setOnClickListener { run() }
		}, LinearLayout.LayoutParams(MATCH, WRAP).apply { topMargin = dp(12) })
		action("Open Claude", true) { openChrome("https://claude.ai/recents") }
		action("Add the Gmcp connector", false) { openChrome(store.connectPage) }
		action("Use Claude inside Gmcp again", false) { leaveChrome() }
		chromeCard = column
		body.addView(column, FrameLayout.LayoutParams(MATCH, MATCH))
	}

	private fun leaveChrome() {
		store.useChrome = false
		chromeEdge = 0
		chromeCard?.let { body.removeView(it) }
		chromeCard = null
		applySize()
		openPage(store.lastPage)
	}

	fun onGodotStarted(project: Boolean) {
		if (!::root.isInitialized || !store.useChrome || !store.introDone || size == Size.HIDDEN) return
		// Opening a project restarts the app and closes the sheet. The chat goes on and is first in the list.
		openChrome(if (!store.claudeSeen) store.connectPage else if (project) "https://claude.ai/recents" else "https://claude.ai/new")
	}

	// ------------------------------------------------------------ actions

	private fun connect() {
		if (store.useChrome) {
			openChrome(store.connectPage)
			return
		}
		if (intro != null) closeIntro(null)
		resize(Size.FULL)
		openPage(store.connectPage)
	}

	/** Once per start, after signing in, while Claude has never used the connector. */
	private fun offerConnect() {
		if (offered || !sawLogin || store.claudeSeen) return
		offered = true
		root.postDelayed({
			// Still on the login page means that nobody has signed in yet.
			if (store.claudeSeen || activity.isFinishing || web?.url.orEmpty().contains("/login")) {
				offered = store.claudeSeen
				return@postDelayed
			}
			AlertDialog.Builder(activity)
				.setTitle("Connect Godot to Claude?")
				.setMessage("Claude opens the page for a new connector with everything filled in. Check it and tap Add.")
				.setPositiveButton("Connect") { _, _ -> connect() }
				.setNegativeButton("Later", null)
				.show()
		}, 2500)
	}

	private fun showMenu(anchor: View) {
		PopupMenu(activity, anchor).apply {
			menu.add(0, 1, 1, "New chat")
			menu.add(0, 2, 2, "Reload Claude")
			menu.add(0, 3, 3, "Copy connector link")
			if (!store.useChrome) menu.add(0, 8, 4, "Paste login link")
			menu.add(0, 9, 4, if (store.useChrome) "Use Claude inside Gmcp" else "Use Claude in Chrome")
			menu.add(0, 4, 4, "Use the Claude app instead")
			menu.add(0, 5, 5, "Make a new connector link")
			menu.add(0, 6, 6, "How to start")
			menu.add(0, 7, 7, "About")
			setOnMenuItemClickListener {
				when (it.itemId) {
					1 -> if (store.useChrome) openChrome("https://claude.ai/new") else openPage("https://claude.ai/new")
					2 -> if (store.useChrome) openChrome("https://claude.ai/recents") else web?.reload() ?: openPage(store.lastPage)
					8 -> useCopiedLink(true)
					9 -> if (store.useChrome) leaveChrome() else chooseChrome()
					3 -> copyLink()
					4 -> openClaudeApp()
					5 -> askNewLink()
					6 -> if (intro == null) showIntro()
					7 -> about()
				}
				true
			}
			show()
		}
	}

	private fun copyLink() {
		val clip = ClipData.newPlainText("Gmcp connector link", store.connectorUrl)
		(activity.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(clip)
		dialog("Link copied", "In Claude, add a custom connector and paste the link. Choose \"No sign-in\".\n\nKeep the link private. Anyone who has it can control Godot in this app while it is open.")
	}

	private fun askNewLink() {
		AlertDialog.Builder(activity)
			.setTitle("Make a new link?")
			.setMessage("The old link stops working at once. Remove the old Gmcp connector in Claude and connect again.")
			.setPositiveButton("Make new link") { _, _ ->
				gmcp.newLink()
				refreshTitle()
			}
			.setNegativeButton("Cancel", null)
			.show()
	}

	private fun openClaudeApp() {
		val intent = activity.packageManager.getLaunchIntentForPackage(CLAUDE_APP)
		if (intent == null) {
			dialog("The Claude app is not installed", "Install it from the Play Store, or use Claude in this panel.")
			return
		}
		resize(Size.HIDDEN)
		intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_LAUNCH_ADJACENT)
		activity.startActivity(intent)
		Toast.makeText(activity, "Keep both on screen: open recent apps and choose split screen", Toast.LENGTH_LONG).show()
	}

	private fun about() = dialog(
		"Gmcp ${org.godotengine.editor.BuildConfig.VERSION_NAME}",
		"Made with the Godot Engine 4.8 Android editor, which is free software under the MIT license. Copyright Godot Engine contributors, Juan Linietsky and Ariel Manzur.\n\nGmcp is not made by the Godot Foundation or by Anthropic. Claude is a service of Anthropic and you use it with your own account.",
	)

	private fun dialog(heading: String, message: String) {
		AlertDialog.Builder(activity).setTitle(heading).setMessage(message).setPositiveButton("OK", null).show()
	}

	// ------------------------------------------------------------ the Claude page

	private fun openPage(url: String) {
		val view = web ?: createWeb().also { web = it }
		view.loadUrl(url)
	}

	override fun isClaude(uri: Uri): Boolean {
		val host = uri.host ?: return false
		return uri.scheme == "https" && listOf("claude.ai", "claude.com", "anthropic.com").any { host == it || host.endsWith(".$it") }
	}

	@SuppressLint("SetJavaScriptEnabled")
	private fun createWeb(): WebView = WebView(activity).apply {
		// Some pages, like the check before claude.ai, have no background and expect white.
		setBackgroundColor(Color.WHITE)
		settings.javaScriptEnabled = true
		settings.domStorageEnabled = true
		settings.setSupportMultipleWindows(true)
		settings.mediaPlaybackRequiresUserGesture = true
		settings.allowFileAccess = false
		settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
		CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
		isFocusableInTouchMode = true
		webViewClient = object : WebViewClient() {
			override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
				if (!request.isForMainFrame || isClaude(request.url)) return false
				leavePage(request.url)
				return true
			}

			override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
				val uri = Uri.parse(url)
				if (uri.host == "claude.ai" && uri.path.orEmpty().startsWith("/login")) sawLogin = true
				// Remember chats, not the sign-in or connector pages.
				if (uri.host == "claude.ai" && listOf("/chat/", "/new", "/project/").any { uri.path.orEmpty().startsWith(it) }) {
					store.lastPage = url
					signIn.finished()
					hideBanner()
					offerConnect()
				}
			}

			override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
				// Low on memory: Android closed the page, not the app. Load it again.
				body.removeView(view)
				view.destroy()
				if (web === view) web = null
				if (size != Size.HIDDEN) root.postDelayed({ if (web == null) openPage(store.lastPage) }, 1500)
				return true
			}
		}
		webChromeClient = object : WebChromeClient() {
			override fun onProgressChanged(view: WebView, value: Int) {
				loadBar.progress = value
				loadBar.isVisible = value < 100
			}

			/** Links and logins that want a new window, "Continue with Google" for example. */
			override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, result: Message): Boolean {
				val probe = WebView(activity)
				var done = false
				fun route(uri: Uri) {
					if (done || uri.scheme == "about") return
					done = true
					root.post {
						probe.destroy()
						if (isClaude(uri)) view.loadUrl(uri.toString()) else leavePage(uri)
					}
				}
				probe.settings.javaScriptEnabled = false
				probe.webViewClient = object : WebViewClient() {
					override fun shouldOverrideUrlLoading(window: WebView, request: WebResourceRequest): Boolean {
						route(request.url)
						return true
					}

					override fun onPageStarted(window: WebView, url: String, favicon: Bitmap?) {
						if (!url.startsWith("about:")) window.stopLoading()
						route(Uri.parse(url))
					}
				}
				(result.obj as WebView.WebViewTransport).webView = probe
				result.sendToTarget()
				return true
			}

			override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
				files?.onReceiveValue(null)
				files = callback
				return try {
					activity.startActivityForResult(params.createIntent(), FILES_REQUEST)
					true
				} catch (_: ActivityNotFoundException) {
					files = null
					false
				}
			}
		}
		setDownloadListener { url, _, _, _, _ ->
			val uri = Uri.parse(url)
			if (uri.scheme == "https") openOutside(uri) else Toast.makeText(activity, "Open claude.ai in Chrome to download this file", Toast.LENGTH_LONG).show()
		}
		body.addView(this, 0, FrameLayout.LayoutParams(MATCH, MATCH))
	}

	/** An address that does not belong to Claude. */
	private fun leavePage(uri: Uri) {
		when {
			uri.host == "accounts.google.com" -> googleSignIn()
			uri.host == "appleid.apple.com" -> dialog("Sign in with your email", "Apple does not allow signing in inside other apps. Use \"Continue with email\" with the same address, or choose \"Use Claude in Chrome\" in the menu.")
			uri.scheme == "https" || uri.scheme == "http" || uri.scheme == "mailto" -> openOutside(uri)
		}
	}

	private fun openOutside(uri: Uri) {
		try {
			activity.startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
		} catch (_: ActivityNotFoundException) {
			Toast.makeText(activity, "No app can open this link", Toast.LENGTH_SHORT).show()
		}
	}

	fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
		if (requestCode == GmcpSignIn.PICK_REQUEST) signIn.onPicked(resultCode, data)
		if (requestCode != FILES_REQUEST) return
		files?.onReceiveValue(if (resultCode == Activity.RESULT_OK) WebChromeClient.FileChooserParams.parseResult(resultCode, data) else null)
		files = null
	}

	/** The back button first goes back in the Claude page when Claude has the focus. */
	fun onBack(): Boolean {
		val view = web ?: return false
		if (size == Size.HIDDEN || !(view.hasFocus() || size == Size.FULL)) return false
		if (size == Size.FULL && !view.canGoBack()) {
			resize(Size.SPLIT)
			return true
		}
		if (!view.canGoBack()) return false
		view.goBack()
		return true
	}

	fun onResume() {
		if (size != Size.HIDDEN) web?.onResume()
	}

	fun onPause() = flush()

	fun flush() = CookieManager.getInstance().flush()

	fun destroy() {
		web?.let {
			(it.parent as? ViewGroup)?.removeView(it)
			it.destroy()
		}
		web = null
		chrome.destroy()
	}
}

private const val MATCH = ViewGroup.LayoutParams.MATCH_PARENT
private const val WRAP = ViewGroup.LayoutParams.WRAP_CONTENT
