package com.arghadeep.taar

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Keeps Taar going while the app is not on the screen, and always shows that it is. */
class TaarService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val notes by lazy { getSystemService(NotificationManager::class.java) }
    private var asked: Asker.Question? = null
    private var shown = ""

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        notes.createNotificationChannel(NotificationChannel(RUNNING, "Connection", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
        notes.createNotificationChannel(NotificationChannel(QUESTIONS, "Questions from Claude", NotificationManager.IMPORTANCE_HIGH))
        val hub = Hub.start(this)
        ServiceCompat.startForeground(this, 1, running(hub), if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE else 0)
        scope.launch {
            hub.tick.collectLatest {
                delay(150)
                val text = line(hub)
                if (text != shown) {
                    shown = text
                    notes.notify(1, running(hub))
                }
                val q = hub.asker.question
                if (q !== asked) {
                    asked = q
                    if (q == null) notes.cancel(2) else notes.notify(2, question(q))
                }
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            STOP -> {
                Hub.stop()
                stopSelf()
                return START_NOT_STICKY
            }
            YES -> Hub.live.value?.asker?.answer(true)
            NO -> Hub.live.value?.asker?.answer(false)
        }
        return START_STICKY
    }

    override fun onDestroy() {
        scope.cancel()
        notes.cancel(2)
        Hub.stop()
        super.onDestroy()
    }

    private fun line(hub: Hub): String {
        val job = hub.jobs.running().firstOrNull()
        val phone = when (val s = hub.cable.state) {
            is Cable.State.Ready -> "${s.info.name} connected"
            is Cable.State.Bootloader -> "${s.name} in bootloader mode"
            is Cable.State.WaitingForAllow -> "Tap Allow on the old phone"
            is Cable.State.Trouble -> "Connection problem"
            else -> "No phone on the cable"
        }
        return when {
            job != null -> job.title + (job.percent?.let { "  ${it / 5 * 5}%" } ?: "")
            hub.online -> phone
            else -> "$phone. No internet"
        }
    }

    private fun open(): PendingIntent = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)
    private fun self(action: String, code: Int): PendingIntent = PendingIntent.getService(this, code, Intent(this, TaarService::class.java).setAction(action), PendingIntent.FLAG_IMMUTABLE)

    private fun running(hub: Hub): Notification = NotificationCompat.Builder(this, RUNNING)
        .setSmallIcon(R.drawable.ic_mark).setContentTitle("Taar is on").setContentText(line(hub))
        .setOngoing(true).setOnlyAlertOnce(true).setContentIntent(open()).setColor(0xFFB4552D.toInt())
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        .addAction(0, "Switch off", self(STOP, 1)).build()

    private fun question(q: Asker.Question): Notification = NotificationCompat.Builder(this, QUESTIONS)
        .setSmallIcon(R.drawable.ic_mark).setContentTitle(q.title).setContentText(q.text.lines().first())
        .setStyle(NotificationCompat.BigTextStyle().bigText(q.text)).setColor(0xFFB4552D.toInt())
        .setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(NotificationCompat.CATEGORY_REMINDER).setOngoing(true).setContentIntent(open())
        // The phone has to be unlocked for a yes.
        .addAction(NotificationCompat.Action.Builder(0, "Allow", self(YES, 2)).setAuthenticationRequired(true).build())
        .addAction(0, "Don't allow", self(NO, 3)).build()

    companion object {
        private const val RUNNING = "running"
        private const val QUESTIONS = "questions"
        private const val STOP = "stop"
        private const val YES = "yes"
        private const val NO = "no"

        fun start(context: Context) = context.startForegroundService(Intent(context, TaarService::class.java))
        fun stop(context: Context) { context.startService(Intent(context, TaarService::class.java).setAction(STOP)) }
    }
}
