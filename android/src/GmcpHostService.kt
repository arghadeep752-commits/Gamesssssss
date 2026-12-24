package org.godotengine.editor.gmcp

import android.app.Service
import android.content.Intent
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Messenger

/** The end of the link in the process that runs Godot. Being bound here keeps that process alive. */
class GmcpHostService : Service() {
	private val inbox by lazy { Messenger(Handler(Looper.getMainLooper()) { GmcpApp.onCoreMessage(it); true }) }

	override fun onCreate() {
		super.onCreate()
		GmcpApp.init(applicationContext)
	}

	override fun onBind(intent: Intent?): IBinder = inbox.binder
}
