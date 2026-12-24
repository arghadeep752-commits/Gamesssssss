package org.godotengine.editor.gmcp

import android.app.Activity
import android.os.Handler
import android.os.Looper
import org.godotengine.godot.Godot
import org.godotengine.godot.GodotHost

/** What Godot talks to while there is no window. */
internal class GmcpHost(private val engine: () -> Godot, private val calls: Calls) : GodotHost {
	interface Calls {
		fun onSetupCompleted() {}
		fun onMainLoopStarted() {}

		/** Godot wants to start a game or another editor. Returns the id of the new instance. */
		fun onNewInstance(args: Array<String>): Int = -1
		fun onStopInstance(id: Int): Boolean = false
		fun onQuit()
		fun onRestart() = onQuit()
	}

	private val main = Handler(Looper.getMainLooper())
	val arguments = ArrayList<String>()

	override fun getActivity(): Activity? = null

	override fun getGodot(): Godot = engine()

	override fun getCommandLine(): List<String> = arguments

	override fun runOnHostThread(action: Runnable) {
		if (Looper.myLooper() == Looper.getMainLooper()) action.run() else main.post(action)
	}

	override fun onGodotSetupCompleted() = calls.onSetupCompleted()

	override fun onGodotMainLoopStarted() = calls.onMainLoopStarted()

	override fun onNewGodotInstanceRequested(args: Array<String>): Int = calls.onNewInstance(args)

	override fun onGodotForceQuit(godotInstanceId: Int): Boolean = calls.onStopInstance(godotInstanceId)

	override fun onGodotForceQuit(instance: Godot) = calls.onQuit()

	override fun onGodotRestartRequested(instance: Godot) = calls.onRestart()
}
