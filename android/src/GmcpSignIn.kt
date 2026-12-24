package org.godotengine.editor.gmcp

import android.accounts.AccountManager
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.webkit.WebView
import org.json.JSONObject

/**
 * Signing in to Claude inside the panel.
 *
 * Google does not allow its own login page inside other apps. So "Continue with Google" shows the
 * Google accounts of the phone in Android's own list, and the chosen address is used for Claude's
 * login mail. Gmcp never sees a password, and Android only tells it the account that was tapped.
 */
internal class GmcpSignIn(private val activity: Activity, private val host: Host) {
	interface Host {
		fun page(): WebView?
		fun open(url: String)
		fun isClaude(uri: Uri): Boolean
		fun onMailSent(email: String)
		fun onMailFailed(email: String)
	}

	companion object {
		const val PICK_REQUEST = 4712
		const val LOGIN = "https://claude.ai/login"
		private const val PENDING_MS = 30 * 60 * 1000L
	}

	private val main = Handler(Looper.getMainLooper())
	private val script by lazy { activity.assets.open("gmcp_signin.js").bufferedReader().use { it.readText() } }
	private var since = 0L

	/** Waiting for the link from the mail. */
	val pending: Boolean get() = since > 0 && System.currentTimeMillis() - since < PENDING_MS

	fun finished() {
		since = 0
	}

	@Suppress("DEPRECATION")
	fun pickAccount(): Boolean = try {
		val list = AccountManager.newChooseAccountIntent(null, null, arrayOf("com.google"), null, null, null, null)
		activity.startActivityForResult(list, PICK_REQUEST)
		true
	} catch (_: ActivityNotFoundException) {
		false
	}

	fun onPicked(resultCode: Int, data: Intent?) {
		val email = data?.getStringExtra(AccountManager.KEY_ACCOUNT_NAME)
		if (resultCode == Activity.RESULT_OK && !email.isNullOrBlank()) send(email)
	}

	private fun send(email: String) {
		val page = host.page()
		val here = page?.url?.let { Uri.parse(it) }
		if (here == null || !host.isClaude(here) || !here.path.orEmpty().contains("login")) host.open(LOGIN)
		fill(email, 40)
	}

	/** The page may still be loading, so look for the field for up to 20 seconds. */
	private fun fill(email: String, tries: Int) {
		val page = host.page()
		val here = page?.url?.let { Uri.parse(it) }
		if (page == null || here == null || !host.isClaude(here)) {
			if (tries > 0) main.postDelayed({ fill(email, tries - 1) }, 500) else host.onMailFailed(email)
			return
		}
		page.evaluateJavascript(script.replace("(EMAIL)", "(${JSONObject.quote(email)})")) { answer ->
			when {
				answer == "\"sent\"" -> {
					since = System.currentTimeMillis()
					host.onMailSent(email)
				}
				tries > 0 -> main.postDelayed({ fill(email, tries - 1) }, 500)
				else -> host.onMailFailed(email)
			}
		}
	}

	/** A login link that was copied after the mail was asked for. Reads the clipboard only in that case. */
	fun copiedLink(asked: Boolean): String? {
		if (!asked && !pending) return null
		val board = activity.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
		val about = board.primaryClipDescription ?: return null
		if (!asked && android.os.Build.VERSION.SDK_INT >= 26 && about.timestamp < since) return null
		val text = board.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.let { it.uri?.toString() ?: it.text?.toString() } ?: return null
		val link = Regex("""https://\S+""").find(text)?.value ?: return null
		val uri = Uri.parse(link)
		// Not Gmcp's own connector link and not any other page.
		return if (host.isClaude(uri) && link.length > 40 && !uri.path.orEmpty().startsWith("/customize")) link else null
	}

	fun openGmail() {
		val mail = activity.packageManager.getLaunchIntentForPackage("com.google.android.gm")
			?: Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_EMAIL)
		try {
			activity.startActivity(mail.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
		} catch (_: ActivityNotFoundException) {
			// No mail app: the user reads the mail somewhere else.
		}
	}
}
