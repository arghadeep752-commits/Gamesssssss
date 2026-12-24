package org.godotengine.editor.gmcp

import android.content.Context
import android.util.Base64
import java.security.MessageDigest
import java.security.SecureRandom

/**
 * Settings of the app: the secret of this phone, the panel size, the last project and the last
 * Claude page. Only the process with Godot writes them.
 */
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

	/** For the other process, which must never make or write a secret of its own. */
	val existingSecret: String? get() = prefs.getString("secret", null)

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

	/** Keep working when the app is closed or the phone is locked. */
	var background: Boolean
		get() = prefs.getBoolean("background", true)
		set(value) {
			prefs.edit().putBoolean("background", value).commit()
		}

	/** The user has seen what working in the background means. */
	var backgroundAsked: Boolean
		get() = prefs.getBoolean("background_asked", false)
		set(value) = prefs.edit().putBoolean("background_asked", value).apply()

	/** The project to go on with. commit, because opening a project ends the process. */
	var project: String?
		get() = prefs.getString("project", null)
		set(value) {
			prefs.edit().putString("project", value).commit()
		}

	/** Open the last project when the app starts. */
	var continueLast: Boolean
		get() = prefs.getBoolean("continue_last", true)
		set(value) = prefs.edit().putBoolean("continue_last", value).apply()

	/** Counts openings that never became ready, so a broken project cannot lock the user out. */
	var openTries: Int
		get() = prefs.getInt("open_tries", 0)
		set(value) {
			prefs.edit().putInt("open_tries", value).commit()
		}

	/** After ending the process: start Godot again without a window. */
	var startOffscreen: Boolean
		get() = prefs.getBoolean("start_offscreen", false)
		set(value) {
			prefs.edit().putBoolean("start_offscreen", value).commit()
		}

	/** The last size of the editor, for an editor that starts without a window. */
	var editorSize: Pair<Int, Int>
		get() = prefs.getInt("editor_w", 1280) to prefs.getInt("editor_h", 720)
		set(value) = prefs.edit().putInt("editor_w", value.first).putInt("editor_h", value.second).apply()

	/** The projects found last time, to show them at once: path, tab, name, tab, Godot version. */
	var knownProjects: List<String>
		get() = prefs.getString("known_projects", null)?.split("\n")?.filter { it.isNotEmpty() } ?: emptyList()
		set(value) = prefs.edit().putString("known_projects", value.joinToString("\n")).apply()
}
