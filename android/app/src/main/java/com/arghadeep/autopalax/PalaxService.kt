package com.arghadeep.autopalax

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.RemoteInput
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import com.arghadeep.autopalax.link.Starter
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch

/** Keeps Auto Palax going while the app is not on the screen, and always shows that it is. */
class PalaxService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val notes by lazy { getSystemService(NotificationManager::class.java) }
    private var shown = ""
    private var asked: Starter.State? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        notes.createNotificationChannel(NotificationChannel(RUNNING, "Connection", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
        notes.createNotificationChannel(NotificationChannel(SETUP, "Setup", NotificationManager.IMPORTANCE_HIGH))
        val hub = Hub.start(this)
        ServiceCompat.startForeground(this, 1, running(hub), if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0)
        scope.launch {
            hub.tick.collectLatest {
                delay(200)
                val text = line(hub) + hub.needsDark + hub.dark
                if (text != shown) {
                    shown = text
                    notes.notify(1, running(hub))
                }
                val state = hub.starter.state.value
                if (state != asked) {
                    asked = state
                    when (state) {
                        is Starter.State.Looking, is Starter.State.NeedsCode, is Starter.State.Busy -> notes.notify(2, pairing(state))
                        else -> notes.cancel(2)
                    }
                }
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val hub = Hub.live.value
        when (intent?.action) {
            STOP -> {
                Hub.stop()
                stopSelf()
                return START_NOT_STICKY
            }
            CODE -> RemoteInput.getResultsFromIntent(intent)?.getCharSequence("code")?.let {
                asked = null
                hub?.starter?.enter(it.toString())
            }
            DARK -> hub?.let { Thread { it.goDark() }.start() }
        }
        return START_STICKY
    }

    override fun onDestroy() {
        scope.cancel()
        notes.cancel(2)
        // Android may end the service without the user wanting it, so that is not "switched off".
        super.onDestroy()
    }

    private fun line(hub: Hub): String = when {
        hub.working != null -> "Claude: ${hub.working?.text}"
        !hub.online -> "Waiting for the internet"
        Helper.live.value == null -> "The hidden screen is off"
        hub.stage.display >= 0 -> "Alight Motion is open for Claude"
        else -> "Ready for Claude"
    }

    private fun open(): PendingIntent = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)
    private fun self(action: String, code: Int, flag: Int = PendingIntent.FLAG_IMMUTABLE): PendingIntent =
        PendingIntent.getService(this, code, Intent(this, PalaxService::class.java).setAction(action), flag or PendingIntent.FLAG_UPDATE_CURRENT)

    private fun running(hub: Hub): Notification = NotificationCompat.Builder(this, RUNNING)
        .setSmallIcon(R.drawable.ic_mark).setContentTitle("Auto Palax is on").setContentText(line(hub))
        .setOngoing(true).setOnlyAlertOnce(true).setContentIntent(open()).setColor(COLOR)
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        .apply { if (Helper.live.value != null && hub.needsDark && !hub.dark) addAction(0, "Dark screen", self(DARK, 4)) }
        .addAction(0, "Switch off", self(STOP, 1)).build()

    private fun pairing(state: Starter.State): Notification {
        val note = NotificationCompat.Builder(this, SETUP).setSmallIcon(R.drawable.ic_mark).setColor(COLOR)
            .setPriority(NotificationCompat.PRIORITY_HIGH).setContentIntent(open()).setOngoing(true)
        when (state) {
            is Starter.State.NeedsCode -> {
                val input = androidx.core.app.RemoteInput.Builder("code").setLabel("6 digits").build()
                val action = NotificationCompat.Action.Builder(0, "Enter the code", self(CODE, 3, if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)).addRemoteInput(input).build()
                note.setContentTitle("Type the pairing code here").setContentText(state.problem ?: "It is the 6-digit number in the window that is open now.")
                    .setStyle(NotificationCompat.BigTextStyle().bigText(state.problem ?: "It is the 6-digit number in the window that is open now.")).addAction(action)
            }
            is Starter.State.Busy -> note.setContentTitle(state.text).setContentText("One moment").setProgress(0, 0, true).setOnlyAlertOnce(true)
            else -> note.setContentTitle("Waiting for the pairing code").setContentText("In Wireless debugging tap \"Pair device with pairing code\".").setOnlyAlertOnce(true)
        }
        return note.build()
    }

    companion object {
        private const val RUNNING = "running"
        private const val SETUP = "setup"
        private const val STOP = "stop"
        private const val CODE = "code"
        private const val DARK = "dark"
        private const val COLOR = 0xFFE4572E.toInt()

        fun start(context: Context) = context.startForegroundService(Intent(context, PalaxService::class.java))
        fun stop(context: Context) { context.startService(Intent(context, PalaxService::class.java).setAction(STOP)) }
    }
}
