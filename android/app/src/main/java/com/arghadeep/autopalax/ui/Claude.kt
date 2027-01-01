package com.arghadeep.autopalax.ui

import android.accounts.AccountManager
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.MutableContextWrapper
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.Message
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
import com.arghadeep.autopalax.Store
import kotlinx.coroutines.flow.MutableStateFlow
import org.json.JSONObject

/**
 * The page of Claude. It stays alive while the app is closed, so that an answer goes on.
 *
 * Google does not allow its own login page inside other apps. So "Continue with Google" shows the
 * accounts of the phone in Android's own list, and the chosen address is used for Claude's login mail.
 * Auto Palax never sees a password.
 */
@SuppressLint("ViewConstructor", "StaticFieldLeak")
internal class ClaudePage private constructor(private val shell: MutableContextWrapper, private val store: Store) : FrameLayout(shell) {
    interface Host {
        fun pickFiles(intent: Intent): Boolean
        fun pickAccount(intent: Intent): Boolean
        fun outside(uri: Uri)
        fun tell(title: String, text: String)
    }

    var host: Host? = null
    val progress = MutableStateFlow(1f)
    /** The address to which Claude has sent a login mail, or an empty one when the user has to type it. */
    val mail = MutableStateFlow<Mail?>(null)
    val signedIn = MutableStateFlow(false)
    class Mail(val address: String, val sent: Boolean)

    private val main = Handler(Looper.getMainLooper())
    private val script by lazy { shell.assets.open("signin.js").bufferedReader().use { it.readText() } }
    private var web: WebView? = null
    private var files: ValueCallback<Array<Uri>>? = null

    fun open(url: String) {
        (web ?: create().also { web = it; addView(it, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)) }).loadUrl(url)
    }

    fun openLast() { if (web == null) open(store.lastPage) }
    fun reload() { web?.reload() ?: open(store.lastPage) }
    fun back(): Boolean = web?.takeIf { it.canGoBack() }?.let { it.goBack(); true } ?: false

    @SuppressLint("SetJavaScriptEnabled")
    private fun create(): WebView = WebView(shell).apply {
        // Some pages, like the check before claude.ai, have no background and expect white.
        setBackgroundColor(Color.WHITE)
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.setSupportMultipleWindows(true)
        settings.allowFileAccess = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
        setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        webViewClient = Pages()
        webChromeClient = Windows()
        setDownloadListener { url, _, _, _, _ ->
            val uri = Uri.parse(url)
            if (uri.scheme == "https") host?.outside(uri) else host?.tell("This file cannot be saved here", "Open the chat in the Claude app or in Chrome to download it.")
        }
    }

    private inner class Pages : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (!request.isForMainFrame || isClaude(request.url)) return false
            leave(request.url)
            return true
        }

        override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
            // Remember chats, not the sign-in or connector pages.
            if (isChat(Uri.parse(url))) {
                store.lastPage = url
                mail.value = null
                signedIn.value = true
            }
            CookieManager.getInstance().flush()
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            // Low on memory: Android closed the page, not the app. Load it again when it is looked at.
            removeView(view)
            view.destroy()
            if (web === view) web = null
            if (isAttachedToWindow) main.postDelayed({ openLast() }, 1500)
            return true
        }
    }

    private inner class Windows : WebChromeClient() {
        override fun onProgressChanged(view: WebView, value: Int) { progress.value = value / 100f }

        /** Links and logins that want a new window, "Continue with Google" for example. */
        override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, result: Message): Boolean {
            val probe = WebView(shell)
            var done = false
            fun route(uri: Uri) {
                if (done || uri.scheme == "about") return
                done = true
                main.post {
                    probe.destroy()
                    if (isClaude(uri)) view.loadUrl(uri.toString()) else leave(uri)
                }
            }
            probe.webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(window: WebView, request: WebResourceRequest): Boolean { route(request.url); return true }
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
            val shown = host?.pickFiles(params.createIntent()) == true
            if (!shown) files = null
            return shown
        }
    }

    fun onFiles(code: Int, data: Intent?) {
        files?.onReceiveValue(if (code == Activity.RESULT_OK) WebChromeClient.FileChooserParams.parseResult(code, data) else null)
        files = null
    }

    /** An address that does not belong to Claude. */
    private fun leave(uri: Uri) {
        when {
            uri.host == "accounts.google.com" -> {
                val list = AccountManager.newChooseAccountIntent(null, null, arrayOf("com.google"), null, null, null, null)
                if (host?.pickAccount(list) != true) host?.tell("No Google accounts", "Use \"Continue with email\" on the page.")
            }
            uri.host == "appleid.apple.com" -> host?.tell("Sign in with your email", "Apple does not allow signing in inside other apps. Use \"Continue with email\" with the same address.")
            uri.scheme == "https" || uri.scheme == "http" || uri.scheme == "mailto" -> host?.outside(uri)
        }
    }

    // ------------------------------------------------------------ signing in

    fun onAccount(code: Int, data: Intent?) {
        val email = data?.getStringExtra(AccountManager.KEY_ACCOUNT_NAME)
        if (code != Activity.RESULT_OK || email.isNullOrBlank()) return
        val here = web?.url?.let { Uri.parse(it) }
        if (here == null || !isClaude(here) || !here.path.orEmpty().contains("login")) open(LOGIN)
        fill(email, 40)
    }

    /** The page may still be loading, so look for the field for up to 20 seconds. */
    private fun fill(email: String, tries: Int) {
        val page = web
        val here = page?.url?.let { Uri.parse(it) }
        fun again() { if (tries > 0) main.postDelayed({ fill(email, tries - 1) }, 500) else mail.value = Mail(email, false) }
        if (page == null || here == null || !isClaude(here)) return again()
        page.evaluateJavascript(script.replace("(EMAIL)", "(${JSONObject.quote(email)})")) { if (it == "\"sent\"") mail.value = Mail(email, true) else again() }
    }

    fun openMail() {
        val app = shell.packageManager.getLaunchIntentForPackage("com.google.android.gm") ?: Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_APP_EMAIL)
        try {
            shell.startActivity(app.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: ActivityNotFoundException) {
            host?.tell("No mail app", "Read the mail where you usually do, and copy the link.")
        }
    }

    /** Opened in this page, the link from the mail signs in at once. */
    fun useCopiedLink() {
        val text = shell.getSystemService(ClipboardManager::class.java).primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(shell)?.toString().orEmpty()
        val link = Regex("https://[^\\s<>\"]+").find(text)?.value?.let { Uri.parse(it) }
        if (link != null && isClaude(link)) {
            mail.value = null
            open(link.toString())
        } else host?.tell("No login link copied", "Open the mail from Claude, press and hold the login button and choose Copy link. Then tap Paste link again.")
    }

    companion object {
        private const val LOGIN = "https://claude.ai/login"
        private var live: ClaudePage? = null

        /** The page, with the window in which it is now. */
        fun of(activity: Activity, store: Store): ClaudePage {
            val page = live ?: ClaudePage(MutableContextWrapper(activity), store).also { live = it }
            page.shell.baseContext = activity
            (page.parent as? ViewGroup)?.removeView(page)
            return page
        }

        fun leaveWindow(activity: Activity) {
            val page = live ?: return
            if (page.shell.baseContext !== activity) return
            (page.parent as? ViewGroup)?.removeView(page)
            page.host = null
            page.shell.baseContext = activity.applicationContext
        }

        fun isClaude(uri: Uri): Boolean {
            val host = uri.host ?: return false
            return uri.scheme == "https" && listOf("claude.ai", "claude.com", "anthropic.com").any { host == it || host.endsWith(".$it") }
        }

        private fun isChat(uri: Uri) = uri.host == "claude.ai" && listOf("/chat/", "/new", "/project/").any { uri.path.orEmpty().startsWith(it) }

    }
}
