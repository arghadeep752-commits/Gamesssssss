package app.verdland.vm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.LinkProperties
import android.net.Network
import android.net.wifi.WifiManager
import android.os.BatteryManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import app.verdland.MainActivity
import app.verdland.R
import app.verdland.Visits
import app.verdland.ui.explain
import app.verdland.ui.gigabytes
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.launch

/** Keeps the phone from stopping the PC, or its setup, while another app is on the screen. */
class PcService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private lateinit var wake: PowerManager.WakeLock
    private lateinit var wifi: WifiManager.WifiLock
    private var lastKey: Any? = null
    private var justSetUp = false

    private val battery = object : BroadcastReceiver() {
        override fun onReceive(context: Context, i: Intent) {
            val level = i.getIntExtra(BatteryManager.EXTRA_LEVEL, 100) * 100 / maxOf(1, i.getIntExtra(BatteryManager.EXTRA_SCALE, 100))
            val charging = i.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0
            if (level <= 4 && !charging && Pc.state.value is PcState.Running) {
                Pc.notice.value = "Your PC was suspended because the battery was almost empty."
                Pc.suspend()
            }
        }
    }

    private val network = object : ConnectivityManager.NetworkCallback() {
        override fun onLinkPropertiesChanged(n: Network, p: LinkProperties) = Pc.networkChanged()
    }

    override fun onCreate() {
        super.onCreate()
        prepare(this)
        wake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "verdland:pc")
        @Suppress("DEPRECATION")
        wifi = applicationContext.getSystemService(WifiManager::class.java).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "verdland:download")
        try {
            show(notification(Pc.state.value))
        } catch (e: IllegalStateException) {
            stopSelf() // brought back at a time when Android does not allow it; SetupKeeper tries again
        }
        registerReceiver(battery, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(network)
        scope.launch { Pc.state.collect(::follow) }
        // A PC that nobody looks at is suspended: it is back in seconds, and uses no battery until then.
        scope.launch {
            combine(Visits.onScreen, Pc.state, Pc.config) { seen, state, c -> if (!seen && state is PcState.Running) c?.awayMinutes ?: 0 else 0 }
                .distinctUntilChanged().collectLatest { minutes ->
                    if (minutes > 0) {
                        // After its very first start Windows has some work left that the user should not have to wait for.
                        delay((if (justSetUp) maxOf(minutes, 10) else minutes) * 60_000L)
                        Pc.suspend(quietly = true)
                    }
                }
        }
    }

    private fun follow(s: PcState) {
        if (!s.busy) {
            if (s is PcState.SetupStopped && s.message != null) tell(getString(R.string.setup_stopped), s.message)
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return
        }
        // Without a connection there is nothing to do: the phone may sleep, and a new connection or SetupKeeper wakes the download.
        val idle = s is PcState.Downloading && (s.waiting == PcState.Waiting.WIFI || s.waiting == PcState.Waiting.INTERNET)
        if (idle == wake.isHeld) if (idle) wake.release() else @Suppress("WakelockTimeout") wake.acquire()
        val fast = s is PcState.Downloading && !idle
        if (fast != wifi.isHeld) if (fast) wifi.acquire() else wifi.release()
        // Setup reports twice a second; the notification only changes when its text does.
        val key = when (s) {
            is PcState.Downloading -> (if (s.total > 0) s.done * 200 / s.total else 0) to s.waiting
            is PcState.Preparing -> (s.progress * 100).toInt() to s.phase
            is PcState.FirstStart -> s.seconds / 60
            is PcState.Suspending -> "suspending"
            else -> s
        }
        if (key != lastKey) {
            if (s is PcState.Running && lastKey is Long) {
                justSetUp = true
                tell(getString(R.string.ready_title), getString(R.string.ready_text))
            }
            lastKey = key
            show(notification(s))
        }
    }

    private fun show(n: Notification) {
        if (Build.VERSION.SDK_INT >= 34) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE) else startForeground(ID, n)
    }

    private fun tell(title: String, text: String) = tell(this, title, text)

    private fun notification(s: PcState): Notification = base(this).setOngoing(true).setOnlyAlertOnce(true).apply {
        when (s) {
            is PcState.Downloading -> {
                setContentTitle(getString(R.string.downloading))
                if (s.total > 0) {
                    setContentText("${gigabytes(s.done)} of ${gigabytes(s.total)}" + (s.waiting?.let { " · " + explain(it) } ?: ""))
                    setProgress(1000, (s.done * 1000 / s.total).toInt(), false)
                } else {
                    s.waiting?.let { w -> setContentText(explain(w).replaceFirstChar { it.uppercase() }) }
                    setProgress(0, 0, true)
                }
            }
            is PcState.Preparing -> {
                setContentTitle(getString(R.string.preparing))
                setProgress(100, (s.progress * 100).toInt(), s.phase != "apply")
            }
            is PcState.FirstStart -> {
                setContentTitle(getString(R.string.first_start))
                setContentText(getString(R.string.first_start_text))
                setProgress(0, 0, true)
            }
            is PcState.Suspending -> setContentTitle(getString(R.string.suspending))
            is PcState.ShuttingDown -> setContentTitle(getString(R.string.shutting_down))
            is PcState.Starting -> setContentTitle(getString(R.string.starting))
            else -> {
                setContentTitle(getString(R.string.pc_running))
                setContentText(getString(R.string.tap_to_open))
                addAction(action(SUSPEND, R.string.suspend))
                addAction(action(SHUT_DOWN, R.string.shut_down))
            }
        }
    }.build()

    private fun action(name: String, label: Int) = Notification.Action.Builder(
        null, getString(label),
        PendingIntent.getService(this, name.hashCode(), Intent(this, PcService::class.java).setAction(name), PendingIntent.FLAG_IMMUTABLE),
    ).build()

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            SUSPEND -> Pc.suspend()
            SHUT_DOWN -> Pc.shutDown()
        }
        // Android had closed the app in the middle of the setup, and brings the service back.
        if (intent == null) Pc.continueIfWanted()
        if (!Pc.state.value.busy) follow(Pc.state.value)
        return if (Pc.config.value?.stage == Stage.READY) START_NOT_STICKY else START_STICKY
    }

    override fun onDestroy() {
        scope.cancel()
        runCatching { unregisterReceiver(battery) }
        runCatching { getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(network) }
        if (wake.isHeld) wake.release()
        if (wifi.isHeld) wifi.release()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        private const val CHANNEL = "pc"
        private const val ID = 1
        private const val SUSPEND = "app.verdland.SUSPEND"
        private const val SHUT_DOWN = "app.verdland.SHUT_DOWN"

        fun start(context: Context) {
            context.startForegroundService(Intent(context, PcService::class.java))
            context.getSystemService(NotificationManager::class.java).cancel(ID + 1)
        }

        /** Android does not let the setup go on by itself, so one tap is needed. */
        fun askToOpen(context: Context) {
            prepare(context)
            tell(context, context.getString(R.string.setup_waits), context.getString(R.string.setup_waits_text))
        }

        private fun prepare(context: Context) = context.getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL, context.getString(R.string.channel_pc), NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) },
        )

        private fun base(c: Context) = Notification.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(c.getColor(R.color.leaf))
            .setContentIntent(
                PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE),
            )

        private fun tell(c: Context, title: String, text: String) = c.getSystemService(NotificationManager::class.java)
            .notify(ID + 1, base(c).setContentTitle(title).setContentText(text).setStyle(Notification.BigTextStyle().bigText(text)).setAutoCancel(true).build())
    }
}
