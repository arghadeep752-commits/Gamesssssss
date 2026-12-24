package org.godotengine.editor.gmcp

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Message
import android.os.Messenger
import android.os.PowerManager
import android.os.Process
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import org.godotengine.editor.BuildConfig
import org.godotengine.editor.R
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Keeps Gmcp working when the app is closed or the phone is locked.
 *
 * It runs in its own small process, holds the connection to Claude and shows the notification that
 * Android asks for. The process with Godot is bound to it, so Android keeps that one alive too and
 * starts it again if it ends. Godot may therefore restart, for another project for example, while
 * the connection to Claude stays open.
 */
class GmcpCoreService : Service() {
	companion object {
		private const val TAG = "GmcpCore"
		private const val CHANNEL = "gmcp_running"
		private const val NOTE = 47
		private const val ACTION_STOP = "com.arghadeep.gmcp.STOP"
		private const val ACTION_TICK = "com.arghadeep.gmcp.TICK"
		private const val AWAKE_MS = 3 * 60_000L
		private const val IDLE_MS = 10 * 60_000L
		private const val TICK_MS = 10 * 60_000L
		private const val OFFLINE_AFTER_MS = 3 * 60_000L

		/** Only while the app is on screen, otherwise Android refuses. */
		fun start(context: Context) {
			try {
				ContextCompat.startForegroundService(context, Intent(context, GmcpCoreService::class.java))
			} catch (e: Exception) {
				Log.e(TAG, "Could not start", e)
			}
		}
	}

	private class Waiting(val id: String, val tool: String, val args: String)

	private val main = Handler(Looper.getMainLooper())
	private val inbox = Messenger(Handler(Looper.getMainLooper()) { onHostMessage(it); true })
	private lateinit var relay: GmcpRelay
	private var host: Messenger? = null
	private var bound = false
	private var greeted = false
	private var restarting = false
	private var stopping = false

	private var state = JSONObject()
	private var background = true
	private var online = false
	private var claudeSeen = false
	private var lastCommand = 0L
	private var tool: String? = null
	private var noteText = ""
	private val waiting = ArrayList<Waiting>()
	private val pending = LinkedHashMap<String, String>()

	private val wakeLock by lazy {
		(getSystemService(Context.POWER_SERVICE) as PowerManager)
			.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "gmcp:working").apply { setReferenceCounted(false) }
	}

	private val onScreen get() = state.optBoolean("foreground", false)
	private val projectName get() = state.optString("project_name").ifEmpty { null }

	override fun onCreate() {
		super.onCreate()
		val store = GmcpStore(this)
		background = store.background
		showNote(true)
		GmcpWire.clean(this)
		val secret = store.existingSecret
		relay = GmcpRelay(secret ?: "", object : GmcpRelay.Listener {
			override fun onOnline(online: Boolean) = main.post { changeOnline(online) }.let { }
			override fun onClaudeSeen() = main.post { claudeSeen = true; tell("claude") }.let { }
			override fun onCommand(id: String, tool: String, args: JSONObject) = main.post { command(id, tool, args) }.let { }
		})
		if (secret != null) relay.start()
		bindHost()
		watchNetwork()
		tickLater()
	}

	override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
		showNote(true)
		when (intent?.action) {
			ACTION_STOP -> stopEverything()
			ACTION_TICK -> tick()
			else -> stopping = false
		}
		return START_STICKY
	}

	override fun onBind(intent: Intent?): IBinder? = null

	override fun onDestroy() {
		main.removeCallbacksAndMessages(null)
		relay.stop()
		unbindHost()
		if (wakeLock.isHeld) wakeLock.release()
		super.onDestroy()
		// Nothing is left to do here. The next start of the app gets a fresh process.
		if (stopping) Process.killProcess(Process.myPid())
	}

	// ------------------------------------------------------------ the process with Godot

	private val link = object : ServiceConnection {
		override fun onServiceConnected(name: ComponentName, binder: IBinder) {
			host = Messenger(binder)
			greeted = false
			tell("hello", JSONObject().put("online", online).put("claude_seen", claudeSeen))
		}

		override fun onServiceDisconnected(name: ComponentName) = hostGone()

		override fun onBindingDied(name: ComponentName) = hostGone()
	}

	private fun bindHost() {
		if (bound || stopping) return
		bound = bindService(Intent(this, GmcpHostService::class.java), link, Context.BIND_AUTO_CREATE or Context.BIND_IMPORTANT)
		if (!bound) main.postDelayed(::bindHost, 3000)
	}

	private fun unbindHost() {
		if (bound) runCatching { unbindService(link) }
		bound = false
		host = null
		greeted = false
	}

	private fun hostGone() {
		if (!bound) return
		unbindHost()
		if (stopping) {
			finishStop()
			return
		}
		Log.i(TAG, "Godot's process ended, restarting: $restarting")
		state.put("editor_ready", false).put("foreground", false)
		if (!restarting) {
			for ((id, name) in pending) {
				answer(id, false, "Godot closed itself during $name. The phone may be low on memory. Gmcp starts it again by itself. Saved work is kept. Call get_status, check what is there, and go on in smaller steps.")
			}
			pending.clear()
			tool = null
			relay.sendState(relayState())
		}
		restarting = false
		// Binding again brings the process back at once, instead of after Android's own waiting time.
		main.postDelayed(::bindHost, 250)
		showNote()
	}

	private fun tell(type: String, data: JSONObject = JSONObject(), body: String? = null): Boolean {
		val message = GmcpWire.pack(this, type, data, body)
		message.replyTo = inbox
		return GmcpWire.send(host, message)
	}

	private fun onHostMessage(message: Message) {
		val wire = GmcpWire.read(this, message) ?: return
		when (wire.type) {
			"state" -> {
				greeted = true
				state = wire.data
				if (stopping && onScreen) {
					// The user opened the app again before everything had stopped.
					stopping = false
					main.removeCallbacks(finish)
				}
				background = wire.data.optBoolean("background", true)
				relay.sendState(relayState())
				for (item in waiting) forward(item)
				waiting.clear()
				main.removeCallbacks(goOffline)
				if (!background && !onScreen) main.postDelayed(goOffline, OFFLINE_AFTER_MS)
				if (onScreen) relay.idle = false
				showNote()
			}
			"result" -> {
				val id = wire.data.optString("id")
				pending.remove(id)
				if (wire.body != null) relay.sendResult(id, wire.body)
				if (pending.isEmpty()) {
					tool = null
					showNote()
				}
			}
			"restart" -> {
				restarting = true
				// These answers come from the next Godot.
				pending.clear()
			}
			"secret" -> {
				relay.stop()
				relay.secret = wire.data.getString("secret")
				claudeSeen = false
				relay.start()
			}
			"bye" -> {
				stopping = true
				main.postDelayed(finish, 1500)
			}
		}
	}

	private fun relayState() = JSONObject()
		.put("project", state.opt("project") ?: JSONObject.NULL)
		.put("editor_ready", state.optBoolean("editor_ready"))
		.put("foreground", onScreen)
		.put("background", background)
		.put("app_version", BuildConfig.VERSION_NAME)

	// ------------------------------------------------------------ messages from the relay

	private fun changeOnline(value: Boolean) {
		online = value
		if (value && greeted) relay.sendState(relayState())
		tell("online", JSONObject().put("online", value))
		main.removeCallbacks(refreshNote)
		// Short gaps are normal, because the connection is renewed every two minutes.
		main.postDelayed(refreshNote, if (value) 0 else 8000)
	}

	private fun command(id: String, name: String, args: JSONObject) {
		Log.i(TAG, "Claude uses $name")
		lastCommand = SystemClock.elapsedRealtime()
		claudeSeen = true
		relay.idle = false
		keepAwake()
		tool = name
		pending[id] = name
		val item = Waiting(id, name, args.toString())
		if (greeted) {
			forward(item)
		} else {
			waiting.add(item)
			main.postDelayed({
				if (waiting.remove(item)) {
					pending.remove(id)
					answer(id, false, "Godot is still starting on the phone. Try again in a few seconds.")
				}
			}, 60_000)
		}
		main.postDelayed({ if (pending.remove(id) != null && pending.isEmpty()) { tool = null; showNote() } }, 125_000)
		showNote()
	}

	private fun forward(item: Waiting) {
		if (!tell("command", JSONObject().put("id", item.id).put("tool", item.tool), item.args)) waiting.add(item)
	}

	private fun answer(id: String, ok: Boolean, text: String) {
		val content = JSONArray().put(JSONObject().put("type", "text").put("text", text))
		relay.sendResult(id, JSONObject().put("ok", ok).put("content", content).toString())
	}

	// ------------------------------------------------------------ power

	private val sleepAgain = Runnable { if (wakeLock.isHeld) wakeLock.release() }

	/** Keeps the processor on while Claude works, also between two steps. */
	private fun keepAwake() {
		wakeLock.acquire(AWAKE_MS * 3)
		main.removeCallbacks(sleepAgain)
		main.postDelayed(sleepAgain, AWAKE_MS)
	}

	/** Now and then, also in deep sleep: is the connection still there? */
	private fun tick() {
		if (stopping) return
		if (!wakeLock.isHeld) wakeLock.acquire(20_000)
		val quiet = SystemClock.elapsedRealtime() - lastCommand > IDLE_MS
		relay.idle = quiet && !onScreen
		relay.poke(100_000)
		tickLater()
	}

	private fun tickLater() {
		val alarms = getSystemService(Context.ALARM_SERVICE) as AlarmManager
		alarms.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + TICK_MS, tickIntent())
	}

	private fun tickIntent() = PendingIntent.getService(
		this, 2, Intent(this, GmcpCoreService::class.java).setAction(ACTION_TICK), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
	)

	private fun watchNetwork() {
		val net = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
		runCatching {
			net.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
				private var known: Network? = null

				override fun onAvailable(network: Network) {
					// Another network: the old connection is dead, even if nobody has noticed yet.
					main.post {
						if (known != null || !online) relay.poke(if (known != null && known != network) 0 else 5000)
						known = network
					}
				}
			})
		}
	}

	// ------------------------------------------------------------ ending

	/** Working in the background is switched off: only the connection ends, Godot stays paused as it is. */
	private val goOffline = Runnable {
		stopping = true
		finishStop()
	}

	/** Saves first, then ends Godot and the connection. The next start of the app begins again. */
	private fun stopEverything() {
		if (stopping) return
		stopping = true
		Log.i(TAG, "Stopping")
		if (host != null && tell("quit")) main.postDelayed(finish, 12_000) else finishStop()
	}

	private val finish = Runnable { finishStop() }

	private fun finishStop() {
		if (!stopping) return
		(getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(tickIntent())
		relay.stop()
		unbindHost()
		if (wakeLock.isHeld) wakeLock.release()
		@Suppress("DEPRECATION")
		stopForeground(true)
		stopSelf()
	}

	// ------------------------------------------------------------ notification

	private val refreshNote = Runnable { showNote() }

	private fun showNote(first: Boolean = false) {
		if (stopping && !first) return
		val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
		if (Build.VERSION.SDK_INT >= 26 && manager.getNotificationChannel(CHANNEL) == null) {
			manager.createNotificationChannel(NotificationChannel(CHANNEL, "Working in the background", NotificationManager.IMPORTANCE_LOW).apply {
				description = "Shown while Gmcp is connected to Claude"
				setShowBadge(false)
			})
		}
		val name = projectName
		val working = tool
		val title: String
		val text: String
		if (working != null) {
			title = if (name != null) "Claude is working on $name" else "Claude is working"
			text = GmcpWords.doing(working)
		} else if (!online && !first) {
			title = "Waiting for the internet"
			text = "Gmcp connects again by itself"
		} else {
			title = if (name != null) "$name is ready for Claude" else "Ready for Claude"
			text = if (onScreen || background) "You can close the app or lock the phone" else "Working in the background is off"
		}
		val key = "$title|$text|$onScreen"
		if (!first && key == noteText) return
		noteText = key
		val open = PendingIntent.getActivity(
			this, 1,
			packageManager.getLaunchIntentForPackage(packageName) ?: Intent(),
			PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
		)
		val stop = PendingIntent.getService(
			this, 3, Intent(this, GmcpCoreService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
		)
		val note: Notification = NotificationCompat.Builder(this, CHANNEL)
			.setSmallIcon(R.drawable.gmcp_note)
			.setColor(GmcpLook.ORANGE)
			.setContentTitle(title)
			.setContentText(text)
			.setContentIntent(open)
			.setOngoing(true)
			.setOnlyAlertOnce(true)
			.setShowWhen(false)
			.setCategory(NotificationCompat.CATEGORY_SERVICE)
			.setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
			.setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
			.setProgress(0, 0, working != null)
			.apply { if (!onScreen) addAction(0, "Save and stop", stop) }
			.build()
		try {
			if (first) {
				if (Build.VERSION.SDK_INT >= 34) startForeground(NOTE, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE) else startForeground(NOTE, note)
			} else {
				manager.notify(NOTE, note)
			}
		} catch (e: Exception) {
			// Android restarted this service while the app may not start one. The next start of the app fixes it.
			Log.w(TAG, "No notification: $e")
			if (first) stopSelf()
		}
	}
}

/** What a tool does, in words for people. */
internal object GmcpWords {
	private val words = mapOf(
		"get_status" to "Checking the phone",
		"list_projects" to "Looking for projects",
		"create_project" to "Creating a project",
		"open_project" to "Opening a project",
		"get_project_info" to "Reading the project",
		"list_files" to "Looking through the files",
		"read_file" to "Reading a file",
		"search_files" to "Searching the files",
		"write_file" to "Writing a script",
		"edit_file" to "Editing a script",
		"delete_file" to "Removing a file",
		"move_file" to "Moving a file",
		"download_asset" to "Downloading an asset",
		"describe_class" to "Reading the Godot manual",
		"new_scene" to "Making a new scene",
		"open_scene" to "Opening a scene",
		"save_scene" to "Saving the scene",
		"get_scene_tree" to "Looking at the scene",
		"build_nodes" to "Building the scene",
		"edit_node" to "Changing a node",
		"set_properties" to "Adjusting details",
		"get_properties" to "Checking details",
		"connect_signal" to "Connecting signals",
		"add_input_action" to "Setting up controls",
		"set_project_settings" to "Changing the settings",
		"play_game" to "Starting the game",
		"stop_game" to "Stopping the game",
		"send_game_input" to "Playing the game",
		"inspect_game" to "Checking the running game",
		"take_screenshot" to "Taking a screenshot",
		"get_log" to "Reading the log",
	)

	fun doing(tool: String) = words[tool] ?: tool.replace('_', ' ').replaceFirstChar { it.uppercase() }
}
