package com.arghadeep.jodi

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Message
import android.view.Gravity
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
import android.widget.TextView

/** One side of the screen: a small bar, a line for hints, and a web page. */
internal class Pane(
	private val activity: Activity,
	private val kit: Kit,
	val name: String,
	private val accent: Int,
	private val hosts: List<String>,
	private val host: Host,
) {
	interface Host {
		fun onTouched(pane: Pane)
		fun onAddress(pane: Pane, url: String)
		/** An address that does not belong to this side. */
		fun onLeave(pane: Pane, uri: Uri)
		fun onDownload(pane: Pane, url: String)
		/** The user pressed and held a picture. */
		fun onPictureHeld(pane: Pane, url: String)
		fun onFiles(callback: ValueCallback<Array<Uri>>, params: WebChromeClient.FileChooserParams): Boolean
		fun onPageCreated(pane: Pane, page: WebView)
		fun onPageLost(pane: Pane)
	}

	val view: LinearLayout = kit.column().apply { setBackgroundColor(Look.PANEL) }
	val body = FrameLayout(activity)
	private val bar = kit.row()
	private val dot = View(activity)
	private val title = kit.text(name, 14f, Look.INK, 2, 1)
	private val subtitle = kit.text("", 11.5f, Look.SOFT, 0, 1)
	private val glow = Glow(activity)
	private val hint = FrameLayout(activity)
	private lateinit var sizeButton: ImageView
	var page: WebView? = null
		private set

	val focused get() = page?.hasFocus() == true

	init {
		bar.setPadding(kit.dp(12), 0, kit.dp(2), 0)
		bar.addView(dot, LinearLayout.LayoutParams(kit.dp(8), kit.dp(8)).apply { marginEnd = kit.dp(8) })
		val words = kit.column()
		words.addView(title, kit.line())
		words.addView(subtitle, kit.line(top = 1))
		bar.addView(words, kit.line(0, weight = 1f, right = 4))
		view.addView(bar, LinearLayout.LayoutParams(MATCH, kit.dp(44)))
		view.addView(glow, LinearLayout.LayoutParams(MATCH, kit.dp(2)))
		view.addView(hint, LinearLayout.LayoutParams(MATCH, WRAP))
		view.addView(body, LinearLayout.LayoutParams(MATCH, 0, 1f))
		status("", accent)
	}

	fun buttons(onSize: () -> Unit, onMenu: () -> Unit) {
		sizeButton = kit.iconButton(R.drawable.ic_expand, "Make $name bigger", 44) { onSize() }
		bar.addView(sizeButton)
		bar.addView(kit.iconButton(R.drawable.ic_more, "$name menu", 44) { onMenu() })
	}

	fun setFull(full: Boolean) {
		sizeButton.setImageResource(if (full) R.drawable.ic_shrink else R.drawable.ic_expand)
		sizeButton.contentDescription = if (full) "Show both chats" else "Make $name bigger"
	}

	fun status(text: String, color: Int = accent) {
		subtitle.text = text
		subtitle.visibility = if (text.isEmpty()) View.GONE else View.VISIBLE
		dot.background = kit.fill(color, 4)
	}

	fun busy(on: Boolean) {
		glow.running = on
	}

	// ------------------------------------------------------------ hints

	fun say(message: String, action: String? = null, run: (() -> Unit)? = null) {
		hint.removeAllViews()
		val row = kit.row().apply {
			setPadding(kit.dp(12), kit.dp(6), kit.dp(2), kit.dp(6))
			setBackgroundColor(Look.RAISED)
		}
		val words: TextView = kit.text(message, 14f, Look.INK, 1)
		words.accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
		row.addView(words, kit.line(0, weight = 1f))
		if (action != null && run != null) row.addView(kit.button(action, Kit.Kind.MAIN, height = 40) { run() }, LinearLayout.LayoutParams(WRAP, WRAP).apply { marginStart = kit.dp(8) })
		row.addView(kit.iconButton(R.drawable.ic_close, "Close hint", 44) { quiet() })
		hint.addView(row)
	}

	fun quiet() = hint.removeAllViews()

	// ------------------------------------------------------------ the page

	fun owns(uri: Uri): Boolean {
		val at = uri.host ?: return false
		if (uri.scheme != "https" && !(BuildConfig.DEBUG && at == Chat.TEST_HOST)) return false
		return hosts.any { at == it || at.endsWith(".$it") } || BuildConfig.DEBUG && at == Chat.TEST_HOST
	}

	fun open(url: String) {
		val view = page ?: create()
		view.loadUrl(url)
	}

	@SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
	private fun create(): WebView = WebView(activity).also { view ->
		page = view
		view.setBackgroundColor(Color.WHITE)
		view.settings.apply {
			javaScriptEnabled = true
			domStorageEnabled = true
			setSupportMultipleWindows(true)
			mediaPlaybackRequiresUserGesture = true
			allowFileAccess = false
			allowContentAccess = false
			mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
		}
		CookieManager.getInstance().setAcceptThirdPartyCookies(view, true)
		view.isFocusableInTouchMode = true
		view.webViewClient = Pages()
		view.webChromeClient = Windows()
		view.setDownloadListener { url, _, _, _, _ -> host.onDownload(this, url) }
		view.setOnTouchListener { _, _ ->
			host.onTouched(this)
			false
		}
		view.setOnLongClickListener {
			val hit = view.hitTestResult
			val url = hit.extra
			if (url != null && (hit.type == WebView.HitTestResult.IMAGE_TYPE || hit.type == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE)) {
				host.onPictureHeld(this, url)
				true
			} else {
				false
			}
		}
		body.addView(view, 0, FrameLayout.LayoutParams(MATCH, MATCH))
		host.onPageCreated(this, view)
	}

	fun close() {
		page?.let {
			body.removeView(it)
			it.destroy()
		}
		page = null
		busy(false)
	}

	fun cover(view: View) = body.addView(view, FrameLayout.LayoutParams(MATCH, MATCH))

	fun below(view: View) = body.addView(view, FrameLayout.LayoutParams(MATCH, WRAP, Gravity.BOTTOM).apply { setMargins(kit.dp(10), 0, kit.dp(10), kit.dp(10)) })

	private inner class Pages : WebViewClient() {
		override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
			if (!request.isForMainFrame || owns(request.url)) return false
			host.onLeave(this@Pane, request.url)
			return true
		}

		override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) = host.onAddress(this@Pane, url)

		override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
			// Low on memory: Android closed the page, not the app.
			(view.parent as? ViewGroup)?.removeView(view)
			view.destroy()
			if (page === view) page = null
			host.onPageLost(this@Pane)
			return true
		}
	}

	private inner class Windows : WebChromeClient() {
		override fun onProgressChanged(view: WebView, value: Int) = busy(value < 100)

		/** Links and logins that want a new window. */
		override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, result: Message): Boolean {
			val probe = WebView(activity)
			var done = false
			fun route(uri: Uri) {
				if (done || uri.scheme == "about") return
				done = true
				body.post {
					probe.destroy()
					if (owns(uri)) view.loadUrl(uri.toString()) else host.onLeave(this@Pane, uri)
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

		override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams) = host.onFiles(callback, params)
	}
}
