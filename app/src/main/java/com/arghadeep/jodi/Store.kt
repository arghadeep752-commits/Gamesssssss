package com.arghadeep.jodi

import android.content.Context
import android.util.Base64
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom

/** Settings of the app and the secret of this phone. */
internal class Store(context: Context) {
	companion object {
		const val RELAY = "https://sfiwtrkmyzewdthdztbv.supabase.co/functions/v1/jodi"
		// The relay talks to its database many times per command, so it should run next to it.
		const val REGION = "?forceFunctionRegion=ap-south-1"
		private const val B64 = Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
	}

	private val prefs = context.getSharedPreferences("jodi", Context.MODE_PRIVATE)

	/** Known only to this phone. The connector link contains a hash of it, never the secret itself. */
	val secret: String
		@Synchronized get() = prefs.getString("secret", null) ?: newSecret()

	@Synchronized
	fun newSecret(): String {
		val bytes = ByteArray(32).also { SecureRandom().nextBytes(it) }
		val value = Base64.encodeToString(bytes, B64)
		prefs.edit().putString("secret", value).putBoolean("claude_seen", false).commit()
		return value
	}

	val connectorUrl: String
		get() {
			val hash = MessageDigest.getInstance("SHA-256").digest("jodi-connector:$secret".toByteArray())
			return "$RELAY/c/${Base64.encodeToString(hash, B64)}/mcp$REGION"
		}

	/** Claude's page for a new connector, with everything filled in. Claude asks for the login first if needed. */
	val connectPage: String
		get() = "https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Jodi&connectorUrl=" +
			URLEncoder.encode(connectorUrl, "UTF-8")

	var claudeSeen: Boolean
		get() = prefs.getBoolean("claude_seen", false)
		set(value) = prefs.edit().putBoolean("claude_seen", value).apply()

	var introDone: Boolean
		get() = prefs.getBoolean("intro_done", false)
		set(value) = prefs.edit().putBoolean("intro_done", value).apply()

	/** Prompts go to the ChatGPT app of the phone instead of the page inside Jodi. */
	var useApp: Boolean
		get() = prefs.getBoolean("use_app", false)
		set(value) = prefs.edit().putBoolean("use_app", value).apply()

	/** Share of the screen that Claude gets. */
	var split: Float
		get() = prefs.getFloat("split", 0.5f)
		set(value) = prefs.edit().putFloat("split", value).apply()

	/** The ChatGPT chat that was open last. */
	var gptPage: String?
		get() = prefs.getString("gpt_page", null)
		set(value) = prefs.edit().putString("gpt_page", value).apply()

	/** Go on while the app is closed or the phone is locked. */
	var background: Boolean
		get() = prefs.getBoolean("background", true)
		set(value) = prefs.edit().putBoolean("background", value).apply()

	/** Which side was big. */
	var size: String
		get() = prefs.getString("size", null) ?: "BOTH"
		set(value) = prefs.edit().putString("size", value).apply()

	/** The open request and the last picture, so that nothing is lost when Android closes the app. */
	var work: String
		get() = prefs.getString("work", null) ?: "{}"
		set(value) {
			prefs.edit().putString("work", value).commit()
		}

	var claudePage: String
		get() = prefs.getString("claude_page", null) ?: "https://claude.ai/new"
		set(value) = prefs.edit().putString("claude_page", value).apply()
}
