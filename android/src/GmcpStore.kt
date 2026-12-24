package org.godotengine.editor.gmcp

import android.content.Context
import android.util.Base64
import java.security.MessageDigest
import java.security.SecureRandom

/** Settings of the app: the secret of this phone, the panel size and the last Claude page. */
internal class GmcpStore(context: Context) {
	companion object {
		const val RELAY = "https://sfiwtrkmyzewdthdztbv.supabase.co/functions/v1/gmcp"
		// The relay talks to its database many times per command, so it should run next to it.
		const val REGION = "?forceFunctionRegion=ap-south-1"
		private const val B64 = Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
	}

	private val prefs = context.getSharedPreferences("gmcp", Context.MODE_PRIVATE)

	/** Known only to this phone. The connector link contains a hash of it, never the secret itself. */
	val secret: String
		@Synchronized get() = prefs.getString("secret", null) ?: newSecret()

	/** Several threads ask for the secret on the first start, and all must get the same one. */
	@Synchronized
	fun newSecret(): String {
		val bytes = ByteArray(32).also { SecureRandom().nextBytes(it) }
		val value = Base64.encodeToString(bytes, B64)
		prefs.edit().putString("secret", value).putBoolean("claude_seen", false).commit()
		return value
	}

	val connectorUrl: String
		get() {
			val hash = MessageDigest.getInstance("SHA-256").digest("gmcp-connector:$secret".toByteArray())
			return "$RELAY/c/${Base64.encodeToString(hash, B64)}/mcp$REGION"
		}

	var claudeSeen: Boolean
		get() = prefs.getBoolean("claude_seen", false)
		set(value) = prefs.edit().putBoolean("claude_seen", value).apply()

	var introDone: Boolean
		get() = prefs.getBoolean("intro_done", false)
		set(value) = prefs.edit().putBoolean("intro_done", value).apply()

	/** Claude runs in Chrome next to Godot instead of inside the panel. */
	var useChrome: Boolean
		get() = prefs.getBoolean("use_chrome", false)
		set(value) {
			prefs.edit().putBoolean("use_chrome", value).commit()
		}

	/** Adds the connector with everything filled in. Claude asks for the login first if needed. */
	val connectPage: String
		get() = "https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Gmcp&connectorUrl=" +
			java.net.URLEncoder.encode(connectorUrl, "UTF-8")

	/** Share of the screen that Claude gets. */
	var split: Float
		get() = prefs.getFloat("split", 0.42f)
		set(value) = prefs.edit().putFloat("split", value).apply()

	var panelHidden: Boolean
		get() = prefs.getBoolean("panel_hidden", false)
		set(value) = prefs.edit().putBoolean("panel_hidden", value).apply()

	/** commit, because opening a project ends the process. */
	var lastPage: String
		get() = prefs.getString("last_page", null) ?: "https://claude.ai/new"
		set(value) {
			prefs.edit().putString("last_page", value).commit()
		}

	/** The size Gmcp last gave to the floating game window, to notice when the user changed it. */
	var gameWindow: String
		get() = prefs.getString("game_window", "") ?: ""
		set(value) = prefs.edit().putString("game_window", value).apply()
}
