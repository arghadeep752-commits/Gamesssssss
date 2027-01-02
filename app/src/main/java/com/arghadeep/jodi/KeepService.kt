package com.arghadeep.jodi

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

/** Keeps the connection to Claude while the app is closed or the phone is locked. */
class KeepService : Service() {
	companion object {
		private const val TAG = "JodiKeep"
		private const val CHANNEL = "jodi_running"
		private const val ASK = "jodi_ask"
		private const val NOTE = 51
		private const val ASK_NOTE = 52
		private const val STOP = "com.arghadeep.jodi.STOP"
		private const val TICK = "com.arghadeep.jodi.TICK"
		private const val TICK_MS = 10 * 60_000L

		@Volatile var running = false
			private set

		fun start(context: Context) {
			if (!Hub.background) return
			try {
				ContextCompat.startForegroundService(context, Intent(context, KeepService::class.java))
			} catch (e: Exception) {
				Log.w(TAG, "could not start: $e")
			}
		}

		fun stop(context: Context) {
			context.stopService(Intent(context, KeepService::class.java))
		}

		private fun open(context: Context) = PendingIntent.getActivity(
			context, 1, Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
		)

		/** Without automatic mode the user has to tap Send, so tell them that a prompt is waiting. */
		internal fun askToOpen(context: Context) {
			val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
			manager.createNotificationChannel(NotificationChannel(ASK, "Claude needs you", NotificationManager.IMPORTANCE_DEFAULT))
			manager.notify(
				ASK_NOTE, NotificationCompat.Builder(context, ASK).setSmallIcon(R.drawable.ic_chat).setColor(Look.CORAL)
					.setContentTitle("Claude has a prompt for ChatGPT").setContentText("Open Jodi and tap Send.")
					.setContentIntent(open(context)).setAutoCancel(true).build()
			)
		}

		internal fun asked(context: Context) = (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(ASK_NOTE)
	}

	private val awake by lazy {
		(getSystemService(Context.POWER_SERVICE) as PowerManager).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "jodi:check").apply { setReferenceCounted(false) }
	}
	private val network = object : ConnectivityManager.NetworkCallback() {
		override fun onAvailable(network: Network) {
			Hub.main.post { Hub.relay.poke(15_000) }
		}
	}
	private var shown = ""

	override fun onBind(intent: Intent?): IBinder? = null

	override fun onCreate() {
		super.onCreate()
		running = true
		Hub.changed = { note(false) }
		runCatching { (getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).registerDefaultNetworkCallback(network) }
	}

	override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
		note(true)
		if (intent?.action == STOP) {
			stopSelf()
			return START_NOT_STICKY
		}
		if (intent?.action == TICK) {
			// A sleeping phone may not have noticed that the connection is gone.
			awake.acquire(20_000)
			Hub.relay.idle = Hub.quiet
			Hub.relay.poke(100_000)
		}
		Hub.connect()
		alarms.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + TICK_MS, self(2, TICK))
		return START_STICKY
	}

	override fun onDestroy() {
		running = false
		Hub.changed = null
		alarms.cancel(self(2, TICK))
		runCatching { (getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).unregisterNetworkCallback(network) }
		Hub.leave()
		super.onDestroy()
	}

	private val alarms get() = getSystemService(Context.ALARM_SERVICE) as AlarmManager

	private fun self(code: Int, action: String) = PendingIntent.getService(
		this, code, Intent(this, KeepService::class.java).setAction(action), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
	)

	private fun note(first: Boolean) {
		val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
		manager.createNotificationChannel(NotificationChannel(CHANNEL, "Working in the background", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
		val title = when {
			Hub.making -> "Making a picture for Claude"
			!Hub.online && !first -> "Waiting for the internet"
			else -> "Ready for Claude"
		}
		if (!first && title == shown) return
		shown = title
		val note = NotificationCompat.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_chat).setColor(Look.CORAL)
			.setContentTitle(title).setContentText("You can close Jodi or lock the phone")
			.setContentIntent(open(this)).setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false)
			.setCategory(NotificationCompat.CATEGORY_SERVICE)
			.setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
			.setProgress(0, 0, Hub.making)
			.addAction(0, "Stop", self(3, STOP)).build()
		try {
			if (!first) manager.notify(NOTE, note)
			else if (Build.VERSION.SDK_INT >= 34) startForeground(NOTE, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
			else startForeground(NOTE, note)
		} catch (e: Exception) {
			// Android may refuse this while the app is closed. The next start of the app fixes it.
			Log.w(TAG, "no notification: $e")
			if (first) stopSelf()
		}
	}
}

/** After a restart of the phone or an update of Jodi, goes on without being opened. */
class WakeReceiver : BroadcastReceiver() {
	override fun onReceive(context: Context, intent: Intent) {
		if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) KeepService.start(context)
	}
}
