package org.godotengine.editor.gmcp

import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import org.godotengine.editor.BaseGodotEditor
import org.godotengine.editor.BuildConfig
import org.godotengine.godot.Godot
import org.godotengine.godot.plugin.GodotPlugin
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/**
 * Everything Gmcp adds to the Godot editor window: the Claude panel, the connection to the relay
 * and the tools that work without an open project.
 */
internal class Gmcp(internal val activity: BaseGodotEditor) : GmcpRelay.Listener, DefaultLifecycleObserver {
	companion object {
		private const val TAG = "Gmcp"
		private const val CLOSE = "gmcp:close"
		private const val BACKGROUND_MS = 3 * 60 * 1000L
	}

	internal val store = GmcpStore(activity)
	private val projects = GmcpProjects(activity)
	private val relay = GmcpRelay(store, this)
	private val main = Handler(Looper.getMainLooper())
	private val worker = Executors.newSingleThreadExecutor()
	private val panel by lazy { GmcpPanel(this) }

	private var bridge: GmcpBridge? = null
	private var prepared = false

	@Volatile internal var project: File? = null
	@Volatile private var editorReady = false
	@Volatile private var started = false
	@Volatile private var resumed = false
	@Volatile private var closing: (() -> Unit)? = null

	private val goOffline = Runnable { relay.stop() }

	fun onCreate() {
		panel.attach()
		activity.lifecycle.addObserver(this)
		activity.onBackPressedDispatcher.addCallback(activity, object : OnBackPressedCallback(true) {
			override fun handleOnBackPressed() {
				if (panel.onBack()) return
				isEnabled = false
				activity.onBackPressedDispatcher.onBackPressed()
				isEnabled = true
			}
		})
		Godot.windowInsetsHook = { insets: WindowInsetsCompat -> panel.onInsets(insets) }
	}

	fun plugins(godot: Godot): Set<GodotPlugin> = setOf(GmcpBridge(godot, this).also { bridge = it })

	/** Called with the command line before the engine starts. */
	fun prepareProject(commandLine: List<String>) {
		if (prepared) return
		val at = commandLine.indexOf("--path")
		if (at < 0 || at + 1 >= commandLine.size || commandLine.none { it == "--editor" || it == "-e" }) return
		prepared = true
		val dir = File(commandLine[at + 1])
		project = runCatching { dir.canonicalFile }.getOrDefault(dir)
		projects.prepare(dir)
	}

	// ------------------------------------------------------------ life of the window

	override fun onStart(owner: LifecycleOwner) {
		started = true
		main.removeCallbacks(goOffline)
		relay.start()
	}

	override fun onResume(owner: LifecycleOwner) {
		resumed = true
		panel.onResume()
		sendState()
	}

	override fun onPause(owner: LifecycleOwner) {
		resumed = false
		panel.onPause()
	}

	override fun onStop(owner: LifecycleOwner) {
		started = false
		sendState()
		main.postDelayed(goOffline, BACKGROUND_MS)
	}

	override fun onDestroy(owner: LifecycleOwner) {
		main.removeCallbacks(goOffline)
		relay.stop()
		Godot.windowInsetsHook = null
		panel.destroy()
	}

	/** Another window may only cover Godot after its first frame, or its renderer never starts. */
	fun onMainLoopStarted() {
		main.postDelayed({ panel.onGodotStarted(project != null) }, 800)
	}

	fun onConfigurationChanged(config: Configuration) = panel.onConfigurationChanged(config)

	fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) = panel.onActivityResult(requestCode, resultCode, data)

	private fun sendState() = relay.sendState(
		JSONObject()
			.put("project", project?.path ?: JSONObject.NULL)
			.put("editor_ready", editorReady)
			.put("foreground", started)
			.put("app_version", BuildConfig.VERSION_NAME)
	)

	// ------------------------------------------------------------ messages from the relay

	override fun onOnline(online: Boolean) {
		if (online) sendState()
		main.post { panel.setOnline(online) }
	}

	override fun onClaudeSeen() {
		main.post { panel.setClaudeSeen() }
	}

	override fun onCommand(id: String, tool: String, args: JSONObject) {
		Log.i(TAG, "Claude uses $tool")
		main.post { panel.showTool(tool) }
		worker.execute {
			try {
				handle(id, tool, args)
			} catch (e: IllegalArgumentException) {
				fail(id, e.message ?: "That did not work.")
			} catch (e: Exception) {
				Log.e(TAG, "Tool $tool failed", e)
				fail(id, "Gmcp could not do that: $e")
			}
		}
	}

	private fun handle(id: String, tool: String, args: JSONObject) {
		when (tool) {
			"get_status" -> ok(id, status())
			"list_projects" -> {
				val all = projects.list()
				ok(id, if (all.isEmpty()) "No Godot projects found. Use create_project to make one." else
					all.joinToString("\n") { "${it.name}: ${it.dir.path} (Godot ${it.godot}${if (it.dir == project) ", open now" else ""})" })
			}
			"create_project" -> {
				val made = projects.create(args.getString("name"), args.optString("renderer", "gl_compatibility"), args.optString("orientation") == "portrait")
				open(id, made)
			}
			"open_project" -> {
				val wanted = projects.find(args.getString("path"))
					?: throw IllegalArgumentException("There is no Godot project at ${args.getString("path")}. Use list_projects.")
				require(wanted.godot != "3") { "${wanted.name} was made with Godot 3. It has to be converted by hand in the project manager first." }
				require(wanted.godot == GmcpProjects.GODOT || args.optBoolean("allow_upgrade")) {
					"${wanted.name} was made with Godot ${wanted.godot}. Opening it here updates its files to Godot ${GmcpProjects.GODOT}, and older versions may not open it afterwards. " +
						"Ask the user first, suggest a backup copy, then call open_project again with allow_upgrade true."
				}
				if (wanted.dir == project && editorReady) ok(id, "${wanted.name} is already open.") else open(id, wanted)
			}
			else -> {
				val editor = bridge
				when {
					project == null -> fail(id, "No project is open. Use list_projects and open_project, or create_project.")
					!editorReady || editor == null -> fail(id, "The editor is still loading ${project?.name}. Try again in a few seconds.")
					!started -> fail(id, "Gmcp is in the background, so Godot is paused. Ask the user to bring the Gmcp app back to the screen.")
					else -> editor.send(id, tool, args.toString())
				}
			}
		}
	}

	private fun status(): String = buildString {
		append("Gmcp ${BuildConfig.VERSION_NAME} is connected. ")
		append(if (started) "The app is on screen.\n" else "The app is in the background.\n")
		append(
			when {
				project == null -> "No project is open, the project manager is showing."
				editorReady -> "Open project: ${project?.path}. The editor is ready."
				else -> "Opening project: ${project?.path}. The editor is still loading."
			}
		)
	}

	private fun open(id: String, target: GmcpProjects.Project) {
		// Android only lets an app that is on screen start a new window.
		require(started) { "Gmcp is in the background. Ask the user to bring it back to the screen, then open the project ${target.dir.path}." }
		val go = {
			editorReady = false
			sendState()
			relay.sendResult(id, JSONObject().put("ok", true).put("wait_for_project", target.dir.path).toString()) {
				main.post { panel.flush() }
				activity.godot?.runOnRenderThread {
					activity.onNewGodotInstanceRequested(arrayOf("--editor", "--path", target.dir.path))
				}
			}
			Unit
		}
		val editor = bridge
		if (editorReady && editor != null) {
			// Let the editor stop the game and save first, but do not wait forever.
			var done = false
			val once = { if (!done) { done = true; closing = null; go() } }
			closing = { main.post { once() } }
			main.postDelayed({ once() }, 8000)
			editor.send(CLOSE, "prepare_close", "{}")
		} else {
			go()
		}
	}

	private fun ok(id: String, text: String) = answer(id, true, text)

	private fun fail(id: String, text: String) = answer(id, false, text)

	private fun answer(id: String, ok: Boolean, text: String) {
		val content = JSONArray().put(JSONObject().put("type", "text").put("text", text))
		relay.sendResult(id, JSONObject().put("ok", ok).put("content", content).toString())
	}

	// ------------------------------------------------------------ calls from the editor plugin

	internal fun onEditorAnswer(id: String, json: String) {
		if (id == CLOSE) closing?.invoke() else relay.sendResult(id, json)
	}

	internal fun onEditorReady(path: String) {
		project = runCatching { File(path).canonicalFile }.getOrDefault(File(path))
		editorReady = true
		sendState()
		main.post { panel.placeGameWindow() }
	}

	/** While the user types to Claude the floating game window is hidden behind the editor. */
	internal fun bringGameToFront() {
		if (resumed || store.useChrome) main.post { activity.gmcpBringGameToFront() }
	}

	internal fun isPortraitGame() = project?.let { projects.isPortrait(it) } ?: false

	internal fun newLink() {
		relay.stop()
		store.newSecret()
		relay.start()
	}

	internal fun prefs(name: String) = activity.getSharedPreferences(name, Context.MODE_PRIVATE)
}
