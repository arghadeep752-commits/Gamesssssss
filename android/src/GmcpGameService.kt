package org.godotengine.editor.gmcp

import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Binder
import android.os.Bundle
import android.os.IBinder
import android.os.Process
import android.system.Os
import android.util.Log
import org.godotengine.godot.Godot

/**
 * Runs the game without a window and without sound, so that Claude can test it while the app is
 * closed or the phone is locked. The picture is drawn on an invisible surface, so screenshots work.
 * It has its own process, because one process can only run one Godot.
 */
class GmcpGameService : Service() {
	companion object {
		private const val TAG = "GmcpGame"
		const val PROCESS = ":GmcpGame"

		fun intent(context: Context, args: Array<String>, features: String?, width: Int, height: Int): Intent =
			Intent(context, GmcpGameService::class.java)
				.putExtra("args", args)
				.putExtra("features", features)
				.putExtra("width", width)
				.putExtra("height", height)
	}

	private val godot by lazy { Godot.getInstance(applicationContext) }
	private val host by lazy {
		GmcpHost({ godot }, object : GmcpHost.Calls {
			override fun onQuit() = end()
		})
	}

	override fun onBind(intent: Intent): IBinder {
		if (!godot.isInitialized()) {
			try {
				start(intent.extras ?: Bundle())
			} catch (e: Throwable) {
				Log.e(TAG, "The game could not start", e)
				end()
			}
		}
		return Binder()
	}

	private fun start(extras: Bundle) {
		extras.getString("features")?.let { if (it.isNotEmpty()) Os.setenv("GODOT_EDITOR_CUSTOM_FEATURES", it, true) }
		host.arguments.addAll(extras.getStringArray("args") ?: emptyArray())
		// Without a window only OpenGL works for every phone. Nobody listens, and 30 pictures a second are enough.
		host.arguments.addAll(
			listOf("--xr-mode", "off", "--audio-driver", "Dummy", "--max-fps", "30", "--rendering-method", "gl_compatibility", "--rendering-driver", "opengl3")
		)
		Log.i(TAG, "Starting the game out of sight: ${host.arguments}")
		check(godot.initEngine(host, host.commandLine)) { "Godot did not start" }
		checkNotNull(godot.onInitRenderView(host)) { "Godot has no picture" }
		godot.renderView?.startOffscreen(extras.getInt("width", 1280), extras.getInt("height", 720))
		godot.onStart(host)
		godot.onResume(host)
	}

	override fun onUnbind(intent: Intent?): Boolean {
		end()
		return false
	}

	private fun end() {
		stopSelf()
		Process.killProcess(Process.myPid())
	}
}
