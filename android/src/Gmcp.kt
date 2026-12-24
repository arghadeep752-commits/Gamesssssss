package org.godotengine.editor.gmcp

import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.os.Environment
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.KeyEvent
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import org.godotengine.editor.BaseGodotEditor
import org.godotengine.godot.Godot
import org.godotengine.godot.plugin.GodotPlugin
import java.io.File

/** The window of Gmcp: Claude on one side, Godot on the other. What has to go on without it is in [GmcpApp]. */
internal class Gmcp(internal val activity: BaseGodotEditor) : DefaultLifecycleObserver {
	private val main = Handler(Looper.getMainLooper())
	private val panel by lazy { GmcpPanel(this) }
	private var prepared = false

	/** Android made this window again, with the command line of long ago. */
	var restored = false

	@Volatile var started = false
		private set
	private var resumed = false

	init {
		GmcpApp.init(activity.applicationContext)
	}

	fun onCreate() {
		GmcpApp.attach(this)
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

	private var backIsMine = false

	/** True when the back button closes something of Gmcp and Godot must not see it. */
	fun onBackKey(event: KeyEvent): Boolean {
		if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) backIsMine = panel.wantsBack()
		if (!backIsMine) return false
		if (event.action == KeyEvent.ACTION_UP) {
			backIsMine = false
			if (!event.isCanceled) panel.onBack()
		}
		return true
	}

	fun plugins(godot: Godot): Set<GodotPlugin> = GmcpApp.plugins(godot)

	/** Called with the command line before the engine starts. May add the last project to it. */
	fun prepareProject(commandLine: MutableList<String>) {
		if (prepared || GmcpApp.engineRuns) return
		prepared = true
		val store = GmcpApp.store
		var at = commandLine.indexOf("--path")
		val editor = commandLine.any { it == "--editor" || it == "-e" }
		val manager = commandLine.any { it == "--project-manager" || it == "-p" }
		val last = store.project?.let { File(it) }
		if (restored && editor && last != null && at >= 0 && at + 1 < commandLine.size) commandLine[at + 1] = last.path
		if (!editor && !manager && at < 0 && last != null && store.continueLast && store.openTries < 2 && readable() && File(last, "project.godot").isFile) {
			// Go on where the user stopped.
			commandLine.addAll(listOf("--editor", "--path", last.path))
			at = commandLine.indexOf("--path")
		}
		if (at < 0 || at + 1 >= commandLine.size || commandLine.none { it == "--editor" || it == "-e" }) return
		GmcpApp.beginProject(File(commandLine[at + 1]))
	}

	private fun readable() = Build.VERSION.SDK_INT < 30 || Environment.isExternalStorageManager()

	// ------------------------------------------------------------ life of the window

	override fun onStart(owner: LifecycleOwner) {
		started = true
		GmcpApp.onWindowStart()
	}

	override fun onResume(owner: LifecycleOwner) {
		resumed = true
		panel.onResume()
	}

	override fun onPause(owner: LifecycleOwner) {
		resumed = false
		panel.onPause()
	}

	override fun onStop(owner: LifecycleOwner) {
		started = false
		panel.onStop()
		GmcpApp.onWindowStop()
	}

	override fun onDestroy(owner: LifecycleOwner) {
		if (GmcpApp.isCurrent(this)) Godot.windowInsetsHook = null
		val goesOn = GmcpApp.detach(this)
		panel.destroy(goesOn)
		if (!goesOn) GmcpApp.bye()
	}

	/** Another window may only cover Godot after its first frame, or its renderer never starts. */
	fun onMainLoopStarted() {
		main.postDelayed({ panel.onGodotStarted(GmcpApp.project != null) }, 800)
	}

	fun onConfigurationChanged(config: Configuration) = panel.onConfigurationChanged(config)

	fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) = panel.onActivityResult(requestCode, resultCode, data)

	// ------------------------------------------------------------ news from GmcpApp, on the UI thread

	fun onOnline(online: Boolean) = panel.setOnline(online)

	fun onClaudeSeen() = panel.setClaudeSeen()

	fun onTool(tool: String) = panel.showTool(tool)

	fun onToolDone() = panel.toolDone()

	fun onEditorReady() = panel.onEditorReady()

	fun onGameOutOfSight(runs: Boolean) = panel.onGameOutOfSight(runs)

	fun bringGameToFront() {
		if (resumed || GmcpApp.store.useChrome) activity.gmcpBringGameToFront()
	}

	fun prefs(name: String) = activity.getSharedPreferences(name, Context.MODE_PRIVATE)
}
