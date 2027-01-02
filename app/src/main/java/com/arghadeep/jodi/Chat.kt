package com.arghadeep.jodi

import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.util.Log
import android.webkit.CookieManager
import android.webkit.WebView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.UUID
import kotlin.concurrent.thread

/**
 * What Jodi does with the ChatGPT page.
 *
 * It writes a prompt into the message box, and it loads a picture when the user presses and holds it
 * or taps ChatGPT's own Download button. It never sends a message and never collects anything by
 * itself: OpenAI's terms do not allow pulling answers out of ChatGPT automatically.
 */
internal class Chat(private val page: () -> WebView?) {
	companion object {
		const val TEST_HOST = "10.0.2.2"
		val HOME: String = BuildConfig.CHATGPT
		val HOSTS = listOf("chatgpt.com", "openai.com")
		private const val TAG = "JodiChat"
		private const val LIMIT = 30_000_000
		/** Longer addresses are refused by some servers. */
		private const val LONGEST = 6000

		/** Opens a new chat with the text in the message box. Null when the text is too long for an address. */
		fun promptPage(text: String): String? =
			(HOME + "?q=" + URLEncoder.encode(text, "UTF-8").replace("+", "%20")).takeIf { it.length <= LONGEST }

		/** Only a guess, used for hints. */
		fun signedIn(): Boolean = CookieManager.getInstance().getCookie(HOME).orEmpty().contains("session-token")

		// Pages drop a "blob:" download at once. Keep the last ones, so a tap on Download can be saved.
		private const val KEEP = """(function () {
  if (window.__jodiKept) return;
  var kept = new Map(), make = URL.createObjectURL.bind(URL);
  URL.createObjectURL = function (o) {
    var u = make(o);
    if (o instanceof Blob) { kept.set(u, o); if (kept.size > 12) kept.delete(kept.keys().next().value); }
    return u;
  };
  // A page often forgets the address right after the tap, before Android has seen the download.
  var forget = URL.revokeObjectURL.bind(URL);
  URL.revokeObjectURL = function (u) { setTimeout(function () { forget(u); }, 60000); };
  Object.defineProperty(window, '__jodiKept', { value: function (u) { return kept.get(u); } });
})();"""

		private const val LOAD = """(async function (url, id) {
  var say = function (o) { o.id = id; jodi.postMessage(JSON.stringify(o)); };
  try {
    var blob = window.__jodiKept && window.__jodiKept(url);
    if (!blob) {
      var r = await fetch(url, { credentials: new URL(url, location.href).origin === location.origin ? 'include' : 'omit' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      blob = await r.blob();
    }
    if (blob.size > MAX) throw new Error('too large');
    var f = new FileReader();
    f.onload = function () { say({ data: f.result }); };
    f.onerror = function () { say({ error: 'unreadable' }); };
    f.readAsDataURL(blob);
  } catch (e) { say({ error: String(e) }); }
})(URL_, ID_)"""

		private const val WRITE = """(function (text) {
  var box = document.querySelector('#prompt-textarea, form [contenteditable=true], form textarea');
  if (!box) return 'none';
  box.focus();
  if (box.tagName === 'TEXTAREA') {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  } else if (!document.execCommand('insertText', false, text)) return 'none';
  box.blur();
  return 'written';
})(TEXT_)"""
	}

	private val main = Handler(Looper.getMainLooper())
	private val waiting = HashMap<String, (ByteArray?) -> Unit>()
	private var early = true

	/** Call once for every new page, before it loads. */
	fun prepare(view: WebView) {
		val origins = setOf(HOME.trimEnd('/'))
		if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
			WebViewCompat.addWebMessageListener(view, "jodi", origins) { _, message, _, isMainFrame, _ ->
				if (isMainFrame) onMessage(message.data ?: return@addWebMessageListener)
			}
		}
		early = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
		if (early) WebViewCompat.addDocumentStartJavaScript(view, KEEP, origins)
	}

	/** An older Android WebView cannot run the script before the page, so it comes right after the page opens. */
	fun opened(url: String) {
		if (!early && url.startsWith(HOME)) page()?.evaluateJavascript(KEEP, null)
	}

	private fun onMessage(text: String) {
		val json = runCatching { JSONObject(text) }.getOrNull() ?: return
		val done = waiting.remove(json.optString("id")) ?: return
		val data = json.optString("data")
		if (json.has("error")) Log.w(TAG, "page: ${json.optString("error")}")
		done(if (data.isEmpty()) null else decode(data))
	}

	private fun decode(data: String): ByteArray? = runCatching {
		val comma = data.indexOf(',')
		if (!data.substring(0, comma).endsWith(";base64")) null else Base64.decode(data.substring(comma + 1), Base64.DEFAULT)
	}.getOrNull()

	/** Writes into the chat that is open. */
	fun write(text: String, done: (Boolean) -> Unit) {
		val view = page() ?: return done(false)
		view.evaluateJavascript(WRITE.replace("TEXT_", JSONObject.quote(text))) { done(it == "\"written\"") }
	}

	/** Loads what the user tapped. First inside the page, which knows the login, then directly. */
	fun load(url: String, done: (ByteArray?) -> Unit) {
		if (url.startsWith("data:")) return done(decode(url))
		val view = page()
		if (view == null || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return direct(url, view?.settings?.userAgentString, done)
		val agent = view.settings.userAgentString
		val id = UUID.randomUUID().toString()
		waiting[id] = { bytes -> if (bytes != null) done(bytes) else direct(url, agent, done) }
		main.postDelayed({ waiting.remove(id)?.invoke(null) }, 45_000)
		view.evaluateJavascript(LOAD.replace("MAX", LIMIT.toString()).replace("URL_", JSONObject.quote(url)).replace("ID_", JSONObject.quote(id)), null)
	}

	private fun direct(url: String, agent: String?, done: (ByteArray?) -> Unit) {
		if (!url.startsWith("https://")) return done(null)
		thread {
			val bytes = runCatching {
				val http = URL(url).openConnection() as HttpURLConnection
				http.connectTimeout = 15_000
				http.readTimeout = 30_000
				agent?.let { http.setRequestProperty("User-Agent", it) }
				CookieManager.getInstance().getCookie(url)?.let { http.setRequestProperty("Cookie", it) }
				http.instanceFollowRedirects = false
				try {
					if (http.responseCode != 200) error("HTTP ${http.responseCode}")
					http.inputStream.use { input ->
						val out = java.io.ByteArrayOutputStream()
						val part = ByteArray(65536)
						while (true) {
							val n = input.read(part)
							if (n < 0) break
							out.write(part, 0, n)
							if (out.size() > LIMIT) error("too large")
						}
						out.toByteArray()
					}
				} finally {
					http.disconnect()
				}
			}.onFailure { Log.w(TAG, "direct: $it") }.getOrNull()
			main.post { done(bytes) }
		}
	}
}
