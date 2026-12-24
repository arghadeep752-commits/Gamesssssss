package org.godotengine.editor.gmcp

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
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
import android.os.Build
import android.os.Message
import android.os.PowerManager
import android.provider.Settings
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
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.constraintlayout.widget.ConstraintLayout
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isVisible
import org.godotengine.editor.BuildConfig
import org.godotengine.editor.R
import org.godotengine.godot.Godot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** What the user sees: the bar, the Claude page, the divider, and the start page on the Godot side. */
internal class GmcpPanel(private val gmcp: Gmcp) : GmcpSignIn.Host, GmcpHome.Host {
	private enum class Size { SPLIT, FULL, HIDDEN }

	companion object {
		private const val FILES_REQUEST = 4711
		private const val POWER_REQUEST = 4714
		private const val CLAUDE_APP = "com.anthropic.claude"
	}

	private val activity = gmcp.activity
	private val store = GmcpApp.store
	private val kit = GmcpKit(activity)

	private lateinit var root: LinearLayout
	private lateinit var side: LinearLayout
	private lateinit var divider: View
	private lateinit var editor: ConstraintLayout
	private lateinit var tab: ImageView
	private lateinit var bar: LinearLayout
	private lateinit var dot: View
	private lateinit var title: TextView
	private lateinit var subtitle: TextView
	private lateinit var expand: ImageView
	private lateinit var body: FrameLayout
	private lateinit var glow: GmcpGlow
	private lateinit var sheet: GmcpSheet
	private lateinit var home: GmcpHome

	private var web: WebView?
		get() = GmcpApp.web
		set(value) {
			GmcpApp.web = value
		}
	private var banner: View? = null
	private var chromeCard: View? = null
	private var intro: View? = null
	private var loading: View? = null
	private var gameNote: View? = null
	private var files: ValueCallback<Array<Uri>>? = null
	private var size = Size.SPLIT
	private var keyboard = false
	private var online = GmcpApp.online
	private var pageLoads = false
	private var toolUntil = 0L
	private var offered = false
	private var sawLogin = false
	private var worked = false
	private var chromeEdge = 0
	private val signIn by lazy { GmcpSignIn(activity, this) }
	private val chrome by lazy { GmcpChrome(activity) { edge -> if (edge != chromeEdge) { chromeEdge = edge; applySize() } } }

	private fun dp(value: Int) = kit.dp(value)

	// ------------------------------------------------------------ building the view

	fun attach() {
		root = activity.findViewById(R.id.gmcp_root) ?: return
		side = activity.findViewById(R.id.gmcp_side)
		divider = activity.findViewById(R.id.gmcp_divider)
		editor = activity.findViewById(R.id.gmcp_editor)
		tab = activity.findViewById(R.id.gmcp_tab)
		sheet = GmcpSheet(kit, root.parent as FrameLayout)
		home = GmcpHome(activity, kit, sheet, this)

		(root.parent as View).setBackgroundColor(GmcpLook.NIGHT)
		side.setBackgroundColor(GmcpLook.PANEL)
		buildBar()
		glow = GmcpGlow(activity)
		side.addView(glow, LinearLayout.LayoutParams(MATCH, dp(2)))
		body = FrameLayout(activity).apply { background = kit.night() }
		side.addView(body, LinearLayout.LayoutParams(MATCH, 0, 1f))

		buildDivider()
		tab.background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(GmcpLook.VIOLET, 0xFF4A14A8.toInt())).apply {
			val r = kit.dpf(16f)
			cornerRadii = floatArrayOf(0f, 0f, r, r, r, r, 0f, 0f)
		}
		tab.contentDescription = "Show Claude"
		kit.press(tab) { resize(Size.SPLIT) }

		root.orientation = orientationFor(activity.resources.configuration)
		web?.let { adoptWeb(it) }
		resize(if (store.panelHidden) Size.HIDDEN else Size.SPLIT)
		root.addOnLayoutChangeListener { _, l, t, r, b, ol, ot, orr, ob ->
			if (r - l != orr - ol || b - t != ob - ot) root.post { applySize() }
		}
		editor.addOnLayoutChangeListener { _, l, t, r, b, _, _, _, _ ->
			if (r - l > 200 && b - t > 200 && size == Size.SPLIT) store.editorSize = (r - l) to (b - t)
		}
		activity.window.decorView.viewTreeObserver.addOnWindowFocusChangeListener { focused -> if (focused) root.postDelayed({ useCopiedLink(false) }, 400) }
		when {
			!store.introDone -> showIntro()
			store.useChrome -> showChromeCard()
			else -> root.postDelayed({ if (web == null) openPage(store.lastPage) }, 1200)
		}
		if (activity.godot?.runStatus != Godot.RunStatus.STARTED) showLoading()
		onGameOutOfSight(GmcpApp.gameRuns)
		refreshTitle()
	}

	private fun buildBar() {
		bar = kit.row().apply {
			setPadding(dp(8), 0, dp(4), 0)
			setBackgroundColor(GmcpLook.PANEL)
		}
		val mark = ImageView(activity).apply {
			setImageResource(R.drawable.gmcp_mark)
			scaleType = ImageView.ScaleType.CENTER_CROP
			contentDescription = "Your games"
			kit.round(this, 10)
		}
		kit.press(mark) { showHome() }
		bar.addView(mark, LinearLayout.LayoutParams(dp(40), dp(32)))
		val words = kit.column()
		val first = kit.row()
		dot = View(activity)
		first.addView(dot, LinearLayout.LayoutParams(dp(7), dp(7)).apply { marginEnd = dp(6) })
		title = kit.text("", 13.5f, GmcpLook.INK, 2, 1)
		first.addView(title, LinearLayout.LayoutParams(WRAP, WRAP))
		words.addView(first, kit.line())
		subtitle = kit.text("", 11.5f, GmcpLook.FAINT, 0, 1)
		words.addView(subtitle, kit.line(top = 1))
		bar.addView(words, kit.line(0, weight = 1f, left = 10, right = 4))
		expand = kit.iconButton(R.drawable.gmcp_expand, "Make Claude bigger") { resize(if (size == Size.FULL) Size.SPLIT else Size.FULL) }
		bar.addView(expand)
		bar.addView(kit.iconButton(R.drawable.gmcp_hide, "Hide Claude") { resize(Size.HIDDEN) })
		bar.addView(kit.iconButton(R.drawable.gmcp_more, "More") { showMenu() })
		side.addView(bar, LinearLayout.LayoutParams(MATCH, dp(46)))
	}

	@SuppressLint("ClickableViewAccessibility")
	private fun buildDivider() {
		divider.setBackgroundColor(GmcpLook.NIGHT)
		val grip = (divider as ViewGroup).getChildAt(0)
		grip.background = kit.fill(0xFF5B4680.toInt(), 3)
		divider.setOnTouchListener { _, event ->
			when (event.actionMasked) {
				MotionEvent.ACTION_DOWN -> {
					grip.background = kit.gradient(3, GmcpLook.GOLD, GmcpLook.ORANGE)
					true
				}
				MotionEvent.ACTION_MOVE -> {
					val at = IntArray(2).also { root.getLocationOnScreen(it) }
					val share = if (root.orientation == LinearLayout.HORIZONTAL) (event.rawX - at[0]) / max(root.width, 1) else (event.rawY - at[1]) / max(root.height, 1)
					store.split = share.coerceIn(0.25f, 0.7f)
					applySize()
					true
				}
				MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
					grip.background = kit.fill(0xFF5B4680.toInt(), 3)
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
		val shape = if ((GmcpApp.project?.let { GmcpApp.projects.isPortrait(it) } == true)) 9f / 16f else 16f / 9f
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

	/** Moves the Claude page above the keyboard. Returns true when the keyboard belongs to Claude or a dialog. */
	fun onInsets(insets: WindowInsetsCompat): Boolean {
		if (!::root.isInitialized) return false
		val ime = if (insets.isVisible(WindowInsetsCompat.Type.ime())) insets.getInsets(WindowInsetsCompat.Type.ime()).bottom else 0
		val at = IntArray(2).also { root.getLocationOnScreen(it) }
		val below = activity.window.decorView.height - (at[1] + root.height)
		val over = max(ime - max(below, 0), 0)
		if (sheet.open) {
			sheet.lift(over)
			return ime > 0
		}
		val mine = web?.hasFocus() == true
		val lift = if (mine) over else 0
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
	fun setClaudeSeen() = refreshTitle()

	fun showTool(tool: String) {
		if (!::root.isInitialized) return
		if (!worked) {
			worked = true
			if (size == Size.FULL) resize(Size.SPLIT)
		}
		toolUntil = System.currentTimeMillis() + 1800
		title.text = GmcpWords.doing(tool)
		subtitle.text = "Claude is working"
		dot.background = kit.fill(GmcpLook.GOLD, 4)
		refreshGlow()
	}

	fun toolDone() {
		if (!::root.isInitialized) return
		title.postDelayed({ if (System.currentTimeMillis() >= toolUntil && GmcpApp.workingOn == null) refreshTitle() }, 1900)
	}

	private fun refreshGlow() {
		glow.running = pageLoads || GmcpApp.workingOn != null || System.currentTimeMillis() < toolUntil
	}

	private fun refreshTitle() {
		if (!::root.isInitialized) return
		val (text, color) = when {
			!online -> "Connecting" to GmcpLook.BAD
			!store.claudeSeen -> "Not connected yet" to GmcpLook.GOLD
			else -> "Connected to Claude" to GmcpLook.GOOD
		}
		title.text = text
		subtitle.text = GmcpApp.projectName ?: "No game open"
		dot.background = kit.fill(color, 4)
		refreshGlow()
	}

	// ------------------------------------------------------------ the Godot side

	private fun cover(view: View) = editor.addView(view, ConstraintLayout.LayoutParams(MATCH, MATCH))

	/** While Godot starts. */
	private fun showLoading() {
		val name = GmcpApp.projectName
		val column = kit.column().apply {
			gravity = Gravity.CENTER
			background = kit.night()
			isClickable = true
		}
		column.addView(kit.logo(26), LinearLayout.LayoutParams(dp(112), dp(112)))
		column.addView(kit.text(if (name != null) "Opening $name" else "Starting Godot", 17f, GmcpLook.INK, 1, 1).apply { gravity = Gravity.CENTER }, kit.line(top = 18, left = 24, right = 24))
		val line = GmcpGlow(activity).apply { running = true }
		val track = FrameLayout(activity).apply {
			background = kit.fill(GmcpLook.RAISED, 2)
			kit.round(this, 2)
			addView(line, FrameLayout.LayoutParams(MATCH, MATCH))
		}
		column.addView(track, LinearLayout.LayoutParams(dp(170), dp(4)).apply { topMargin = dp(16) })
		loading = column
		cover(column)
	}

	private fun hideLoading() {
		val view = loading ?: return
		loading = null
		view.animate().alpha(0f).setDuration(250).start()
		view.postDelayed({ editor.removeView(view) }, 300)
	}

	private fun showHome() {
		if (loading != null) return
		if (size == Size.FULL) resize(Size.SPLIT)
		if (home.view.parent == null) {
			cover(home.view)
			kit.appear(home.view, 0)
		}
		home.build()
	}

	override fun closeHome() {
		(home.view.parent as? ViewGroup)?.removeView(home.view)
	}

	override fun showGodotList() {
		if (GmcpApp.project == null) {
			closeHome()
			return
		}
		sheet.ask("Open Godot's own project list?", "The game that is open now is saved and closed first.", "Open the list") {
			GmcpApp.save { activity.godot?.runOnRenderThread { activity.onNewGodotInstanceRequested(arrayOf("--project-manager")) } }
		}
	}

	override fun openProject(project: GmcpProjects.Project) {
		if (project.dir == GmcpApp.project) {
			closeHome()
			return
		}
		closeHome()
		if (loading == null) showLoading()
		((loading as? LinearLayout)?.getChildAt(1) as? TextView)?.text = "Opening ${project.name}"
		GmcpApp.open(null, project)
	}

	private fun showBackups() {
		val dir = GmcpApp.project
		if (dir == null) showHome() else home.showBackups(dir, GmcpApp.projectName ?: dir.name)
	}

	fun onEditorReady() {
		placeGameWindow()
		refreshTitle()
		if (store.introDone && !store.backgroundAsked) root.postDelayed({ askBackground() }, 1500)
	}

	/** The game runs without a window, because the app was closed when Claude started it. */
	fun onGameOutOfSight(runs: Boolean) {
		if (!::root.isInitialized) return
		gameNote?.let { editor.removeView(it) }
		gameNote = null
		if (!runs) return
		val row = kit.row().apply {
			background = kit.fill(GmcpLook.PANEL, 16, GmcpLook.LINE)
			setPadding(dp(14), dp(4), dp(4), dp(4))
			elevation = kit.dpf(8f)
			addView(kit.text("Claude is testing the game out of sight", 13f, GmcpLook.INK, 1), LinearLayout.LayoutParams(WRAP, WRAP))
			addView(kit.button("Stop", GmcpKit.Kind.QUIET, height = 40) { GmcpApp.stopGame() }, LinearLayout.LayoutParams(WRAP, WRAP))
		}
		gameNote = row
		editor.addView(row, ConstraintLayout.LayoutParams(WRAP, WRAP).apply {
			bottomToBottom = ConstraintLayout.LayoutParams.PARENT_ID
			startToStart = ConstraintLayout.LayoutParams.PARENT_ID
			endToEnd = ConstraintLayout.LayoutParams.PARENT_ID
			bottomMargin = dp(12)
		})
	}

	// ------------------------------------------------------------ working in the background

	private fun askBackground() {
		if (store.backgroundAsked || activity.isFinishing || sheet.open || !gmcp.started) return
		store.backgroundAsked = true
		if (alwaysAllowed()) return
		sheet.page {
			title("Gmcp keeps working for you", R.drawable.gmcp_moon)
			say("Close the app or lock the phone: Claude goes on building your game, and nothing is lost. A notification shows what it is doing and lets you stop it.")
			say("Android asks once whether Gmcp may do that without limits.", 10)
			actions(
				kit.button("Not now") { sheet.close() },
				kit.button("Allow", GmcpKit.Kind.MAIN) { sheet.close(); allowAlways() },
			)
		}
	}

	override fun alwaysAllowed(): Boolean =
		(activity.getSystemService(Context.POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(activity.packageName)

	@SuppressLint("BatteryLife")
	override fun allowAlways() {
		try {
			activity.startActivityForResult(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${activity.packageName}")), POWER_REQUEST)
		} catch (_: ActivityNotFoundException) {
			askNotifications()
		}
	}

	private fun askNotifications() {
		if (Build.VERSION.SDK_INT >= 33) activity.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), POWER_REQUEST)
	}

	override fun chooseBackground(on: Boolean) {
		store.backgroundAsked = true
		GmcpApp.setBackground(on)
		if (on && !alwaysAllowed()) allowAlways()
	}

	// ------------------------------------------------------------ first start

	private fun showIntro() {
		val column = kit.column().apply { setPadding(dp(22), dp(16), dp(22), dp(16)) }
		column.addView(kit.text("Build games with Claude", 23f, GmcpLook.INK, 2), kit.line())
		fun point(icon: Int, heading: String, words: String) {
			val row = kit.row().apply { gravity = Gravity.TOP }
			row.addView(kit.glyph(icon, GmcpLook.GOLD), LinearLayout.LayoutParams(dp(22), dp(22)).apply { topMargin = dp(1); marginEnd = dp(14) })
			val text = kit.column()
			text.addView(kit.text(heading, 15.5f, GmcpLook.INK, 1))
			text.addView(kit.text(words, 13.5f, GmcpLook.SOFT), kit.line(top = 3))
			row.addView(text, kit.line(0, weight = 1f))
			column.addView(row, kit.line(top = 14))
		}
		point(R.drawable.gmcp_link, "Sign in and connect", "Tap \"Continue with Google\" to see the accounts of this phone. Then check the Gmcp connector and tap Add.")
		point(R.drawable.gmcp_chat, "Tell Claude what to build", "For example: \"Make a simple 3D runner game in Godot.\"")
		point(R.drawable.gmcp_moon, "Put the phone away", "Claude goes on while the app is closed or the phone is locked.")
		point(R.drawable.gmcp_globe, "Or use Claude in Chrome", "There the Google login needs no mail, because Chrome already knows your accounts.")
		// The buttons stay in view, however small the screen is.
		val page = kit.column().apply {
			background = kit.night()
			isClickable = true
		}
		page.addView(ScrollView(activity).apply {
			isVerticalFadingEdgeEnabled = true
			setFadingEdgeLength(dp(28))
			isVerticalScrollBarEnabled = false
			addView(column)
		}, LinearLayout.LayoutParams(MATCH, 0, 1f))
		page.addView(kit.button("Start", GmcpKit.Kind.MAIN, height = 50) { closeIntro(store.connectPage, true) }, kit.line(left = 18, right = 18, top = 6))
		page.addView(kit.button("Use Claude in Chrome", GmcpKit.Kind.QUIET, height = 44) { chooseChrome() }, kit.line(left = 18, right = 18, top = 2, bottom = 6))
		intro = page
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
		if (!signIn.pickAccount()) sheet.tell("No Google accounts", "This phone has no Google account list. Use \"Continue with email\" on the page.", R.drawable.gmcp_info)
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
		val column = kit.column(14).apply {
			background = kit.framed(18, GmcpLook.PANEL)
			elevation = kit.dpf(10f)
			isClickable = true
		}
		column.addView(kit.text(message, 13.5f, GmcpLook.INK), kit.line())
		fun pair(left: View, right: View) {
			val row = kit.row()
			row.addView(left, LinearLayout.LayoutParams(0, MATCH, 1f))
			row.addView(right, LinearLayout.LayoutParams(0, MATCH, 1f).apply { marginStart = dp(8) })
			column.addView(row, kit.line(top = 10))
		}
		pair(kit.button("Open Gmail", GmcpKit.Kind.MAIN, height = 44) { signIn.openGmail() }, kit.button("Paste link", height = 44) { useCopiedLink(true) })
		pair(kit.button("Use Chrome", GmcpKit.Kind.QUIET, height = 40) { chooseChrome() }, kit.button("Close", GmcpKit.Kind.QUIET, height = 40) { hideBanner() })
		banner = column
		body.addView(column, FrameLayout.LayoutParams(MATCH, WRAP, Gravity.BOTTOM).apply { setMargins(dp(10), 0, dp(10), dp(10)) })
		kit.appear(column)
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
			sheet.tell("No login link copied", "Open the mail from Claude, press and hold the login button and choose Copy link. Then tap Paste link again.", R.drawable.gmcp_paste)
		}
	}

	// ------------------------------------------------------------ Claude in Chrome

	private fun chooseChrome() {
		val version = chrome.version
		if (version < 120) {
			sheet.tell(if (version == 0) "Chrome is not installed" else "Chrome is too old", "Install or update Chrome from the Play Store. Gmcp needs Chrome 120 or newer for this.", R.drawable.gmcp_globe)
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
		pageLoads = false
		refreshGlow()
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
		val column = kit.column().apply { setPadding(dp(22), dp(20), dp(22), dp(24)) }
		column.addView(kit.glyph(R.drawable.gmcp_globe, GmcpLook.GOLD), LinearLayout.LayoutParams(dp(30), dp(30)))
		column.addView(kit.text("Claude runs in Chrome", 20f, GmcpLook.INK, 2), kit.line(top = 12))
		column.addView(kit.text("It opens on this side, next to Godot.", 14f, GmcpLook.SOFT), kit.line(top = 4))
		column.addView(kit.button("Open Claude", GmcpKit.Kind.MAIN) { openChrome("https://claude.ai/recents") }, kit.line(top = 20))
		column.addView(kit.button("Add the Gmcp connector") { openChrome(store.connectPage) }, kit.line(top = 10))
		column.addView(kit.button("Use Claude inside Gmcp again", GmcpKit.Kind.QUIET) { leaveChrome() }, kit.line(top = 6))
		val card = ScrollView(activity).apply {
			background = kit.night()
			isVerticalScrollBarEnabled = false
			addView(column)
		}
		chromeCard = card
		body.addView(card, FrameLayout.LayoutParams(MATCH, MATCH))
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
		if (!::root.isInitialized) return
		hideLoading()
		if (!project) showHome()
		if (!store.useChrome || !store.introDone || size == Size.HIDDEN) return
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
			sheet.ask("Connect Godot to Claude?", "Claude opens the page for a new connector with everything filled in. Check it and tap Add.", "Connect", "Later", R.drawable.gmcp_link) { connect() }
		}, 2500)
	}

	private fun showMenu() {
		val at = IntArray(2).also { side.getLocationOnScreen(it) }
		val zero = IntArray(2).also { root.getLocationOnScreen(it) }
		val edge = max(root.width - (at[0] - zero[0] + side.width) + dp(6), dp(6))
		sheet.menu(
			listOf(
				GmcpSheet.Item(R.drawable.gmcp_projects, "Your games") { showHome() },
				GmcpSheet.Item(R.drawable.gmcp_backup, "Backups") { showBackups() },
				GmcpSheet.Item(R.drawable.gmcp_moon, "Work in the background", store.background) { chooseBackground(!store.background) },
				GmcpSheet.Item(R.drawable.gmcp_help, "How to start") { if (intro == null) showIntro() },
				GmcpSheet.Item(R.drawable.gmcp_info, "About") { about() },
			),
			listOfNotNull(
				GmcpSheet.Item(R.drawable.gmcp_chat, "New chat") { if (store.useChrome) openChrome("https://claude.ai/new") else openPage("https://claude.ai/new") },
				GmcpSheet.Item(R.drawable.gmcp_reload, "Reload Claude") { if (store.useChrome) openChrome("https://claude.ai/recents") else web?.reload() ?: openPage(store.lastPage) },
				GmcpSheet.Item(R.drawable.gmcp_link, "Connection to Claude") { showConnection() },
				GmcpSheet.Item(R.drawable.gmcp_globe, if (store.useChrome) "Use Claude inside Gmcp" else "Use Claude in Chrome") { if (store.useChrome) leaveChrome() else chooseChrome() },
				if (store.useChrome) null else GmcpSheet.Item(R.drawable.gmcp_paste, "Paste login link") { useCopiedLink(true) },
			), edge
		)
	}

	private fun showConnection() = sheet.page {
		title("Connection to Claude", R.drawable.gmcp_link)
		say(
			when {
				!online -> "Gmcp has no connection right now. It tries again by itself."
				store.claudeSeen -> "Claude knows this phone. You can also use the connector in the Claude app or on claude.ai, while Gmcp works in the background."
				else -> "Claude does not know this phone yet. Add the connector once, then Claude can use Godot."
			}
		)
		add(kit.button(if (store.claudeSeen) "Add the connector again" else "Add the connector", if (store.claudeSeen) GmcpKit.Kind.PLAIN else GmcpKit.Kind.MAIN) { sheet.close(); connect() }, 18)
		add(kit.button("Copy the connector link") { copyLink() }, 10)
		add(kit.button("Open the Claude app") { sheet.close(); openClaudeApp() }, 10)
		add(kit.button("Make a new link", GmcpKit.Kind.QUIET) { askNewLink() }, 6)
	}

	private fun copyLink() {
		val clip = ClipData.newPlainText("Gmcp connector link", store.connectorUrl)
		(activity.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(clip)
		sheet.tell("Link copied", "In Claude, add a custom connector and paste the link. Choose \"No sign-in\".\n\nKeep the link private. Anyone who has it can control Godot in this app while it is connected.", R.drawable.gmcp_check)
	}

	private fun askNewLink() = sheet.ask(
		"Make a new link?", "The old link stops working at once. Remove the old Gmcp connector in Claude and connect again.", "Make new link", icon = R.drawable.gmcp_link
	) {
		GmcpApp.newLink()
		refreshTitle()
	}

	private fun openClaudeApp() {
		val intent = activity.packageManager.getLaunchIntentForPackage(CLAUDE_APP)
		if (intent == null) {
			sheet.tell("The Claude app is not installed", "Install it from the Play Store, or use Claude in this panel.", R.drawable.gmcp_info)
			return
		}
		intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
		activity.startActivity(intent)
	}

	private fun about() = sheet.page {
		val row = kit.row()
		row.addView(kit.logo(18), LinearLayout.LayoutParams(dp(68), dp(68)))
		val words = kit.column()
		words.addView(kit.text("Gmcp", 22f, GmcpLook.INK, 2))
		words.addView(kit.text("Version ${BuildConfig.VERSION_NAME}", 13.5f, GmcpLook.SOFT), kit.line(top = 3))
		row.addView(words, kit.line(0, weight = 1f, left = 16))
		add(row, 0)
		say("Made with the Godot Engine ${GmcpProjects.GODOT} Android editor, which is free software under the MIT license. Copyright Godot Engine contributors, Juan Linietsky and Ariel Manzur.", 16)
		say("Gmcp is not made by the Godot Foundation or by Anthropic. Claude is a service of Anthropic and you use it with your own account.")
		actions(kit.button("Close", GmcpKit.Kind.MAIN) { sheet.close() })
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
	private fun createWeb(): WebView = WebView(GmcpApp.webContext(activity)).apply {
		// Some pages, like the check before claude.ai, have no background and expect white.
		setBackgroundColor(Color.WHITE)
		settings.javaScriptEnabled = true
		settings.domStorageEnabled = true
		settings.setSupportMultipleWindows(true)
		settings.mediaPlaybackRequiresUserGesture = true
		settings.allowFileAccess = false
		settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
		CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
		// The answer of Claude goes on while nobody looks at the page.
		if (Build.VERSION.SDK_INT >= 26) setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
		isFocusableInTouchMode = true
		// White would flash on the dark app until the first picture of the page.
		alpha = 0f
		postDelayed({ alpha = 1f }, 9000)
		adoptWeb(this)
	}

	/** Connects a page, new or kept from an earlier window, to this window. */
	private fun adoptWeb(view: WebView) {
		GmcpApp.webContext(activity)
		(view.parent as? ViewGroup)?.removeView(view)
		view.webViewClient = Pages()
		view.webChromeClient = Windows()
		view.setDownloadListener { url, _, _, _, _ ->
			val uri = Uri.parse(url)
			if (uri.scheme == "https") openOutside(uri) else Toast.makeText(activity, "Open claude.ai in Chrome to download this file", Toast.LENGTH_LONG).show()
		}
		body.addView(view, 0, FrameLayout.LayoutParams(MATCH, MATCH))
	}

	/** What a page needs while there is no window. */
	private class Parked : WebViewClient() {
		override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
			if (isChat(Uri.parse(url))) GmcpApp.store.lastPage = url
		}

		override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
			view.destroy()
			if (GmcpApp.web === view) GmcpApp.web = null
			return true
		}
	}

	private inner class Pages : WebViewClient() {
		override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
			if (!request.isForMainFrame || isClaude(request.url)) return false
			leavePage(request.url)
			return true
		}

		override fun onPageCommitVisible(view: WebView, url: String) {
			view.animate().alpha(1f).setDuration(200).start()
		}

		override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
			val uri = Uri.parse(url)
			if (uri.host == "claude.ai" && uri.path.orEmpty().startsWith("/login")) sawLogin = true
			// Remember chats, not the sign-in or connector pages.
			if (isChat(uri)) {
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

	private inner class Windows : WebChromeClient() {
		override fun onProgressChanged(view: WebView, value: Int) {
			pageLoads = value < 100
			refreshGlow()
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

	/** An address that does not belong to Claude. */
	private fun leavePage(uri: Uri) {
		when {
			uri.host == "accounts.google.com" -> googleSignIn()
			uri.host == "appleid.apple.com" -> sheet.tell("Sign in with your email", "Apple does not allow signing in inside other apps. Use \"Continue with email\" with the same address, or choose \"Use Claude in Chrome\" in the menu.", R.drawable.gmcp_info)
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
		if (requestCode == POWER_REQUEST) {
			askNotifications()
			if (home.view.parent != null) home.build()
		}
		if (requestCode != FILES_REQUEST) return
		files?.onReceiveValue(if (resultCode == Activity.RESULT_OK) WebChromeClient.FileChooserParams.parseResult(resultCode, data) else null)
		files = null
	}

	private val homeCovers get() = home.view.parent != null && GmcpApp.project != null

	private val pageHasFocus get() = size != Size.HIDDEN && (web?.hasFocus() == true || web != null && size == Size.FULL)

	fun wantsBack(): Boolean = ::root.isInitialized && (sheet.open || homeCovers || pageHasFocus && (size == Size.FULL || web?.canGoBack() == true))

	/** The back button closes what is on top, then goes back in the Claude page when Claude has the focus. */
	fun onBack(): Boolean {
		if (!wantsBack()) return false
		if (sheet.close()) return true
		if (homeCovers) {
			closeHome()
			return true
		}
		if (web?.canGoBack() == true) web?.goBack() else resize(Size.SPLIT)
		return true
	}

	fun onResume() {
		if (size != Size.HIDDEN) web?.onResume()
		refreshTitle()
	}

	fun onPause() = CookieManager.getInstance().flush()

	fun onStop() {
		files?.let { if (activity.isFinishing) { it.onReceiveValue(null); files = null } }
	}

	/** [keep]: the page goes on without this window. */
	fun destroy(keep: Boolean) {
		files?.onReceiveValue(null)
		files = null
		// A newer window may already show the page.
		web?.takeIf { it.parent == null || it.parent === body }?.let {
			(it.parent as? ViewGroup)?.removeView(it)
			if (keep) {
				it.webViewClient = Parked()
				it.webChromeClient = null
				it.setDownloadListener(null)
				it.onResume()
				GmcpApp.parkWeb()
			} else {
				it.destroy()
				web = null
			}
		}
		chrome.destroy()
	}
}

private fun isChat(uri: Uri) = uri.host == "claude.ai" && listOf("/chat/", "/new", "/project/").any { uri.path.orEmpty().startsWith(it) }
