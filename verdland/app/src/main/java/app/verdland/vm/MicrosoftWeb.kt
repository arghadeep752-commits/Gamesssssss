package app.verdland.vm

import android.annotation.SuppressLint
import android.content.Context
import android.net.Uri
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/** Microsoft's own download page for Windows 11 on ARM. */
object MicrosoftWeb {
    private const val PAGE = "https://www.microsoft.com/en-us/software-download/windows11arm64"

    sealed interface Answer {
        data class Link(val link: String) : Answer
        /** The page wants something that only a person can do. */
        data object Stuck : Answer
        data object Offline : Answer
        /** The phone closed the page, for example because memory was short. */
        data object Closed : Answer
    }

    /** Only a file from one of Microsoft's own servers counts as Windows. */
    private fun isWindows(link: String): Boolean = Uri.parse(link).let {
        it.scheme == "https" && it.host.orEmpty().endsWith(".microsoft.com") && it.path.orEmpty().endsWith(".iso", ignoreCase = true)
    }

    /** Opens the page and picks the edition and [language] on it, as a visitor would. [onAnswer] can be called several times. */
    @SuppressLint("SetJavaScriptEnabled")
    fun open(context: Context, language: String, onAnswer: (Answer) -> Unit) = WebView(context).apply {
        fun take(link: String) = isWindows(link).also { if (it) onAnswer(Answer.Link(link)) }
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        addJavascriptInterface(object {
            @JavascriptInterface fun link(link: String) { post { take(link) } }
            @JavascriptInterface fun stuck() { post { onAnswer(Answer.Stuck) } }
        }, "Verdland")
        val script = context.assets.open("web/microsoft.js").bufferedReader().use { it.readText() }.replace("@LANGUAGE@", language)
        // On a slow connection the lists are there long before the page is complete. The script runs only once per page.
        webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView, percent: Int) { if (percent > 20) view.evaluateJavascript(script, null) }
        }
        setDownloadListener { url, _, _, _, _ -> take(url) }
        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                // The page is here for the download only, so links to elsewhere stay closed.
                return take(request.url.toString()) || request.url.host?.endsWith("microsoft.com") != true
            }

            override fun onPageFinished(view: WebView, url: String) = view.evaluateJavascript(script, null)

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) onAnswer(Answer.Offline)
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                onAnswer(Answer.Closed)
                return true // without this, Android closes the whole app
            }
        }
        loadUrl(PAGE)
    }

    /** Gets a new download link in the background, without anything on the screen. */
    suspend fun findLink(context: Context, language: String): Answer = withContext(Dispatchers.Main) {
        val answer = CompletableDeferred<Answer>()
        val page = try {
            open(context, language) { answer.complete(it) }
        } catch (e: RuntimeException) {
            return@withContext Answer.Stuck // this phone has no web view
        }
        // A page without a size may leave out what it thinks nobody sees.
        page.layout(0, 0, 1080, 1920)
        page.settings.blockNetworkImage = true // nobody sees the pictures, and a slow connection has better things to do
        try {
            withTimeoutOrNull(900_000) { answer.await() } ?: Answer.Offline
        } finally {
            page.destroy()
        }
    }
}
