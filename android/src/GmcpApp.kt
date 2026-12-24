package org.godotengine.editor.gmcp

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.content.ComponentName
import android.content.Context
import android.content.MutableContextWrapper
import android.content.ServiceConnection
import android.graphics.Point
import android.hardware.display.DisplayManager
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Message
import android.os.Messenger
import android.os.Process
import android.os.SystemClock
import android.system.Os
import android.util.Log
import android.view.Display
import android.webkit.CookieManager
import android.webkit.WebView
import org.godotengine.editor.BuildConfig
import org.godotengine.godot.Godot
import org.godotengine.godot.plugin.GodotPlugin
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.min

/**
 * Everything in the process with Godot that does not need a window: the open project, Claude's
 * commands, Godot without a window, and the game that runs out of sight. The window ([Gmcp])
 * comes and goes.
 */
@SuppressLint("StaticFieldLeak") // Only ever holds the application context, and the window while it exists.
internal object GmcpApp {
	private const val TAG = "Gmcp"
	private const val SAVE = "gmcp:save"
	private const val QUIET = "gmcp:quiet"
	private const val REST_AFTER_MS = 45_000L
	private const val GAME_ALONE_MS = 5 * 60_000L
	private const val BACKUP_EVERY_MS = 20 * 60_000L

	/** The number under which Godot knows a game that runs out of sight. */
	const val GAME_ID = 4747
	private val GAME_WINDOWS = listOf(":EmbeddedGodotGame", ":GodotGame0", ":GodotGame1")
	private val NEEDS_GAME = setOf("take_screenshot", "send_game_input", "inspect_game")

	lateinit var context: Context
		private set
	val store by lazy { GmcpStore(context) }
	val projects by lazy { GmcpProjects(context) }
	val backups by lazy { GmcpBackups(context) }

	private val main = Handler(Looper.getMainLooper())
	private val worker = Executors.newSingleThreadExecutor()
	val slowWorker = Executors.newSingleThreadExecutor { job -> Thread(job, "GmcpSlow").apply { priority = Thread.MIN_PRIORITY } }

	/** The window, or null while the app is closed. */
	var window: Gmcp? = null
		private set
	@Volatile var project: File? = null
		private set
	@Volatile var projectName: String? = null
		private set
	@Volatile var editorReady = false
		private set
	var online = false
		private set
	var workingOn: String? = null
		private set

	/** The Claude page. It lives longer than the window, so an answer goes on while the app is closed. */
	var web: WebView? = null
	private var webContext: MutableContextWrapper? = null

	private var core: Messenger? = null
	private val unsent = ArrayList<Message>()
	private var bridge: GmcpBridge? = null
	private var saved: (() -> Unit)? = null
	private class Waiting(val id: String, val tool: String, val args: JSONObject)
	private val waiting = ArrayList<Waiting>()
	private val active = HashSet<String>()
	private var lastBusy = 0L
	private var resting = false
	private var lastBackup = 0L
	private var gameLink: ServiceConnection? = null
	private var gameWindowed = false

	/** This process ends because Godot opens something else, not because the user wants to quit. */
	@Volatile private var changing = false

	private val engine get() = Godot.getInstance(context)
	val engineRuns get() = engine.isInitialized()
	private val started get() = window?.started == true

	fun init(app: Context) {
		if (::context.isInitialized) return
		context = app
		// Made here, before the other process starts and reads it.
		store.secret
		if (store.startOffscreen) {
			store.startOffscreen = false
			// Godot was ended to open another project while nobody was looking.
			main.post { startOffscreen() }
		}
		main.postDelayed(::look, 15_000)
	}

	// ------------------------------------------------------------ the engine without a window

	private val host by lazy {
		GmcpHost({ engine }, object : GmcpHost.Calls {
			override fun onSetupCompleted() = Unit

			override fun onNewInstance(args: Array<String>): Int = newInstance(args, false) ?: -1

			override fun onStopInstance(id: Int): Boolean = if (id == GAME_ID) stopGame() else stopGameWindows()

			override fun onQuit() {
				bye()
				main.postDelayed(::die, 300)
			}

			override fun onRestart() = main.post { restartOffscreen() }.let { }
		})
	}

	/** While Gmcp may work in the background, closing the window does not end Godot. */
	fun keepRunning(on: Boolean) {
		Godot.backgroundHost = if (on) host else null
	}

	/** Opens the last project without a window. */
	private fun startOffscreen() {
		if (engineRuns || window != null) return
		val dir = store.project?.let { File(it) } ?: return
		if (projects.read(dir) == null) return
		if (store.openTries >= 3) {
			Log.w(TAG, "$dir did not open three times")
			return
		}
		Log.i(TAG, "Opening $dir without a window")
		beginProject(dir)
		host.arguments.clear()
		// Without a window only OpenGL works on every phone. The project itself is not changed.
		host.arguments.addAll(listOf("--editor", "--path", dir.path, "--rendering-method", "gl_compatibility", "--rendering-driver", "opengl3"))
		keepRunning(true)
		lastBusy = SystemClock.uptimeMillis()
		try {
			check(engine.initEngine(host, host.commandLine, plugins(engine))) { "Godot did not start" }
			checkNotNull(engine.onInitRenderView(host)) { "Godot has no picture" }
			val (w, h) = store.editorSize
			engine.renderView?.startOffscreen(w, h)
			engine.onStart(host)
			engine.onResume(host)
		} catch (e: Throwable) {
			Log.e(TAG, "Godot could not start without a window", e)
			main.postDelayed(::die, 500)
		}
		sendState()
	}

	/** Ends this process. The other process starts it again, and [init] opens the project. */
	private fun restartOffscreen() {
		store.startOffscreen = true
		tell("restart")
		stopGame()
		CookieManager.getInstance().flush()
		main.postDelayed(::die, 400)
	}

	private fun die() = Process.killProcess(Process.myPid())

	/** Called before the engine reads the project. */
	fun beginProject(dir: File) {
		val real = runCatching { dir.canonicalFile }.getOrDefault(dir)
		project = real
		projectName = projects.read(real)?.name ?: real.name
		editorReady = false
		store.project = real.path
		store.openTries = store.openTries + 1
		projects.prepare(real)
	}

	fun plugins(godot: Godot): Set<GodotPlugin> = setOf(bridge ?: GmcpBridge(godot).also { bridge = it })

	/**
	 * Godot wants to start a game or an editor. Returns null when the window should do it in the
	 * normal way.
	 */
	fun newInstance(args: Array<String>, fromWindow: Boolean): Int? {
		val editor = args.any { it == "--editor" || it == "-e" }
		val manager = args.any { it == "--project-manager" || it == "-p" }
		if (editor || manager) {
			val at = args.indexOf("--path")
			if (manager) {
				store.project = null
			} else if (at >= 0 && at + 1 < args.size) {
				if (args[at + 1] != store.project) store.openTries = 0
				store.project = args[at + 1]
			}
			changing = true
			tell("restart")
			if (fromWindow) return null
			main.post { restartOffscreen() }
			return 777
		}
		if (visible()) {
			gameWindowed = true
			// Between two apps Android sometimes refuses the window. Then the game runs out of sight instead.
			main.postDelayed({
				if (gameWindowed && !gameRuns && !gameWindowExists()) {
					gameWindowed = false
					startGame(args)
				}
			}, 5000)
			return null
		}
		gameWindowed = false
		main.post { startGame(args) }
		return GAME_ID
	}

	// ------------------------------------------------------------ the game out of sight

	val gameRuns get() = gameLink != null

	private fun startGame(args: Array<String>) {
		stopGame()
		val size = Point()
		@Suppress("DEPRECATION")
		(context.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager).getDisplay(Display.DEFAULT_DISPLAY)?.getRealSize(size)
		val long = max(size.x, size.y).coerceIn(640, 1600)
		val short = (long.toLong() * max(min(size.x, size.y), 1) / max(max(size.x, size.y), 1)).toInt().coerceIn(360, 1600)
		val upright = project?.let { projects.isPortrait(it) } ?: false
		val link = object : ServiceConnection {
			override fun onServiceConnected(name: ComponentName, binder: IBinder) = Unit

			override fun onServiceDisconnected(name: ComponentName) {
				if (gameLink === this) stopGame()
			}
		}
		val features = runCatching { Os.getenv("GODOT_EDITOR_CUSTOM_FEATURES") }.getOrNull()
		val intent = GmcpGameService.intent(context, args, features, if (upright) short else long, if (upright) long else short)
		if (context.bindService(intent, link, Context.BIND_AUTO_CREATE or Context.BIND_IMPORTANT)) gameLink = link
		window?.onGameOutOfSight(gameRuns)
	}

	fun stopGame(): Boolean {
		val link = gameLink ?: return false
		gameLink = null
		runCatching { context.unbindService(link) }
		processes().filter { it.processName.endsWith(GmcpGameService.PROCESS) }.forEach { Process.killProcess(it.pid) }
		main.post { window?.onGameOutOfSight(false) }
		return true
	}

	private fun stopGameWindows(): Boolean {
		val games = processes().filter { p -> GAME_WINDOWS.any { p.processName.endsWith(it) } }
		games.forEach { Process.killProcess(it.pid) }
		return games.isNotEmpty()
	}

	private fun gameWindowExists() = processes().any { p -> GAME_WINDOWS.any { p.processName.endsWith(it) } }

	private fun processes() =
		(context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).runningAppProcesses.orEmpty()

	/** True while the user sees Gmcp or a game window. Android allows new windows only then. */
	private fun visible() = started || processes().any { p ->
		p.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_VISIBLE && GAME_WINDOWS.any { p.processName.endsWith(it) }
	}

	// ------------------------------------------------------------ the window comes and goes

	fun attach(next: Gmcp) {
		window = next
		keepRunning(store.background)
	}

	fun onWindowStart() {
		resting = false
		lastBusy = SystemClock.uptimeMillis()
		GmcpCoreService.start(context)
		sendState()
	}

	fun onWindowStop() {
		lastBusy = SystemClock.uptimeMillis()
		sendState()
		CookieManager.getInstance().flush()
		// Android may end the app at any time from now on.
		save { backup(true) }
	}

	/** Returns true when Godot goes on without the window. */
	fun detach(old: Gmcp): Boolean {
		if (window !== old && window != null) return true
		window = null
		if (Godot.backgroundHost != null && engineRuns) {
			if (gameWindowed) stopGameWindows()
			sendState()
			return true
		}
		return false
	}

	/** Godot restarts itself, after a change in its settings for example. True when Gmcp does it. */
	fun restart(): Boolean {
		changing = true
		if (started) {
			tell("restart")
			return false
		}
		main.post { restartOffscreen() }
		return true
	}

	/** The user ended Godot, or the app closes and may not work in the background. */
	fun bye() {
		if (changing) return
		tell("bye")
		stopGame()
	}

	fun setBackground(on: Boolean) {
		store.background = on
		keepRunning(on)
		sendState()
	}

	/** Every few seconds: is there still something to do? */
	private fun look() {
		main.postDelayed(::look, 15_000)
		if (started || !engineRuns || active.isNotEmpty()) return
		val quiet = SystemClock.uptimeMillis() - lastBusy
		if (gameRuns) {
			if (quiet > GAME_ALONE_MS) bridge?.send(QUIET, "stop_game", "{}")
			return
		}
		if (!resting && editorReady && quiet > REST_AFTER_MS && !visible()) {
			// Godot keeps everything in memory but draws nothing until the next command.
			resting = true
			engine.renderView?.onActivityStopped()
		}
	}

	private fun wake() {
		lastBusy = SystemClock.uptimeMillis()
		if (resting) {
			resting = false
			engine.renderView?.onActivityStarted()
		}
	}

	// ------------------------------------------------------------ the Claude page

	fun webContext(activity: Context): MutableContextWrapper =
		(webContext ?: MutableContextWrapper(activity).also { webContext = it }).apply { baseContext = activity }

	/** The page outlives the window, so it must not hold on to it. */
	fun parkWeb() {
		webContext?.baseContext = context
	}

	/** The window's own cleaning up, unless a newer window is already there. */
	fun isCurrent(some: Gmcp) = window == null || window === some

	// ------------------------------------------------------------ messages from the core process

	fun onCoreMessage(message: Message) {
		val wire = GmcpWire.read(context, message) ?: return
		if (message.replyTo != null && message.replyTo != core) {
			val next = message.replyTo
			core = next
			// Without the other process there is no connection. While the app is on the screen it starts again.
			runCatching {
				next.binder.linkToDeath({
					main.post {
						if (core == next) core = null
						if (started) GmcpCoreService.start(context)
					}
				}, 0)
			}
		}
		when (wire.type) {
			"hello" -> {
				online = wire.data.optBoolean("online")
				val old = ArrayList(unsent)
				unsent.clear()
				old.forEach { GmcpWire.send(core, it) }
				sendState()
				window?.onOnline(online)
			}
			"online" -> {
				online = wire.data.optBoolean("online")
				window?.onOnline(online)
			}
			"claude" -> {
				store.claudeSeen = true
				window?.onClaudeSeen()
			}
			"command" -> onCommand(wire.data.getString("id"), wire.data.getString("tool"), JSONObject(wire.body ?: "{}"))
			"quit" -> quit()
		}
	}

	private fun tell(type: String, data: JSONObject = JSONObject(), body: String? = null) {
		val message = GmcpWire.pack(context, type, data, body)
		main.post { if (!GmcpWire.send(core, message)) unsent.add(message) }
	}

	private fun sendState() = tell(
		"state",
		JSONObject()
			.put("project", project?.path ?: JSONObject.NULL)
			.put("project_name", projectName ?: "")
			.put("editor_ready", editorReady)
			.put("foreground", started)
			.put("background", store.background)
	)

	/** From the notification: save, then end everything. */
	private fun quit() {
		Log.i(TAG, "Saving and stopping")
		CookieManager.getInstance().flush()
		save {
			// The user may have opened the app again in the meantime.
			if (started) {
				sendState()
				return@save
			}
			stopGame()
			stopGameWindows()
			window?.activity?.finishAndRemoveTask()
			main.postDelayed({ if (!started) die() }, 600)
		}
	}

	fun newLink() {
		tell("secret", JSONObject().put("secret", store.newSecret()))
	}

	// ------------------------------------------------------------ Claude's commands

	private fun onCommand(id: String, tool: String, args: JSONObject) {
		workingOn = tool
		store.claudeSeen = true
		wake()
		window?.onTool(tool)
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
				remember(all)
				ok(id, if (all.isEmpty()) "No Godot projects found. Use create_project to make one." else
					all.joinToString("\n") { "${it.name}: ${it.dir.path} (Godot ${it.godot}${if (it.dir == project) ", open now" else ""})" })
			}
			"create_project" -> {
				val made = projects.create(args.getString("name"), args.optString("renderer", "gl_compatibility"), args.optString("orientation") == "portrait")
				main.post { open(id, made) }
			}
			"open_project" -> {
				val wanted = projects.find(args.getString("path"))
					?: throw IllegalArgumentException("There is no Godot project at ${args.getString("path")}. Use list_projects.")
				require(wanted.godot != "3") { "${wanted.name} was made with Godot 3. It has to be converted by hand in the project manager first." }
				require(wanted.godot == GmcpProjects.GODOT || args.optBoolean("allow_upgrade")) {
					"${wanted.name} was made with Godot ${wanted.godot}. Opening it here updates its files to Godot ${GmcpProjects.GODOT}, and older versions may not open it afterwards. " +
						"Ask the user first, then call open_project again with allow_upgrade true. Gmcp makes a backup before it opens the project."
				}
				if (wanted.dir == project && editorReady) {
					ok(id, "${wanted.name} is already open.")
				} else {
					if (wanted.godot != GmcpProjects.GODOT) backups.make(wanted.dir, "before the update to Godot ${GmcpProjects.GODOT}")
					main.post { open(id, wanted) }
				}
			}
			else -> main.post { forEditor(Waiting(id, tool, args)) }
		}
	}

	private fun forEditor(command: Waiting) {
		val editor = bridge
		if (!started && !store.background && !visible()) {
			fail(command.id, "Gmcp is not on the screen, and working in the background is switched off. Ask the user to open the Gmcp app, or to switch on \"Work in the background\" in it.")
			return
		}
		if (!engineRuns && project == null && store.project != null && window == null) startOffscreen()
		when {
			project == null -> fail(command.id, "No project is open. Use list_projects and open_project, or create_project.")
			!engineRuns -> fail(command.id, "${project?.name} did not open. Ask the user to open the Gmcp app and look at it, or open another project.")
			!editorReady || editor == null -> {
				waiting.add(command)
				main.postDelayed({
					if (waiting.remove(command)) fail(command.id, "The editor is still loading $projectName. Try again in a few seconds.")
				}, 50_000)
			}
			command.tool in NEEDS_GAME && command.args.optString("target", "game") == "game" && gameWindowed && !visible() ->
				fail(command.id, "The game window is paused, because the app is not on the screen. Call play_game again: the game then runs out of sight and can be tested.")
			else -> {
				active.add(command.id)
				editor.send(command.id, command.tool, command.args.toString())
			}
		}
	}

	private fun status(): String = buildString {
		append("Gmcp ${BuildConfig.VERSION_NAME} is connected. ")
		append(
			when {
				started -> "The app is on the screen.\n"
				store.background -> "The app is closed or in the background and keeps working. Everything can be used, games run out of sight and without sound.\n"
				else -> "The app is in the background, and working there is switched off.\n"
			}
		)
		append(
			when {
				project != null && editorReady -> "Open project: ${project?.path}. The editor is ready."
				project != null -> "Opening project: ${project?.path}. The editor is still loading."
				store.project != null && window == null -> "Last project: ${store.project}. It opens by itself with the next command."
				else -> "No project is open, the project manager is showing."
			}
		)
	}

	/** Opens a project for Claude, or for the user when [id] is null. */
	fun open(id: String?, target: GmcpProjects.Project) {
		save {
			editorReady = false
			project = target.dir
			projectName = target.name
			store.project = target.dir.path
			store.openTries = 0
			sendState()
			if (id != null) result(id, JSONObject().put("ok", true).put("wait_for_project", target.dir.path).toString())
			val shown = window
			when {
				shown != null && shown.started -> {
					CookieManager.getInstance().flush()
					// The message above has to leave this process before it ends.
					main.postDelayed({
						engine.runOnRenderThread { shown.activity.onNewGodotInstanceRequested(arrayOf("--editor", "--path", target.dir.path)) }
					}, 200)
				}
				engineRuns -> restartOffscreen()
				else -> startOffscreen()
			}
		}
	}

	/** Lets the editor stop the game and save, but does not wait forever. */
	fun save(then: () -> Unit) {
		val editor = bridge
		if (!editorReady || editor == null || !engineRuns) {
			then()
			return
		}
		saved?.invoke()
		var done = false
		val once = { if (!done) { done = true; saved = null; then() } }
		saved = once
		main.postDelayed({ once() }, 8000)
		wake()
		editor.send(SAVE, if (window == null || started) "prepare_close" else "save_all", "{}")
	}

	private fun ok(id: String, text: String) = answer(id, true, text)

	private fun fail(id: String, text: String) = answer(id, false, text)

	private fun answer(id: String, ok: Boolean, text: String) {
		val content = JSONArray().put(JSONObject().put("type", "text").put("text", text))
		result(id, JSONObject().put("ok", ok).put("content", content).toString())
	}

	private fun result(id: String, json: String) {
		tell("result", JSONObject().put("id", id), json)
		main.post {
			active.remove(id)
			lastBusy = SystemClock.uptimeMillis()
			workingOn = null
			window?.onToolDone()
		}
	}

	// ------------------------------------------------------------ calls from the editor plugin

	fun onEditorAnswer(id: String, json: String) {
		when (id) {
			SAVE -> main.post { saved?.invoke() }
			QUIET -> Unit
			else -> {
				result(id, json)
				main.post { backup(false) }
			}
		}
	}

	fun onEditorReady(path: String) {
		val dir = runCatching { File(path).canonicalFile }.getOrDefault(File(path))
		main.post {
			project = dir
			projectName = projects.read(dir)?.name ?: dir.name
			editorReady = true
			lastBusy = SystemClock.uptimeMillis()
			store.project = dir.path
			store.openTries = 0
			sendState()
			val old = ArrayList(waiting)
			waiting.clear()
			old.forEach { forEditor(it) }
			window?.onEditorReady()
		}
	}

	/** While the user types to Claude the floating game window is hidden behind the editor. */
	fun bringGameToFront() {
		if (gameRuns) return
		main.post { window?.bringGameToFront() }
	}

	// ------------------------------------------------------------ copies

	private fun backup(now: Boolean) {
		val dir = project ?: return
		val at = SystemClock.elapsedRealtime()
		if (!now && lastBackup != 0L && at - lastBackup < BACKUP_EVERY_MS) return
		if (!now && lastBackup == 0L) {
			lastBackup = at
			return
		}
		lastBackup = at
		slowWorker.execute { backups.make(dir) }
	}

	fun remember(all: List<GmcpProjects.Project>) {
		store.knownProjects = all.take(60).map { "${it.dir.path}\t${it.name}\t${it.godot}" }
	}
}
