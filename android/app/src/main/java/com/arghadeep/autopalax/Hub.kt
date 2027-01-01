package com.arghadeep.autopalax

import android.Manifest
import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import com.arghadeep.autopalax.link.Starter
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.util.concurrent.Executors

/** One line in the list of what Claude did. */
data class Entry(val id: String, val at: Long, val text: String, val running: Boolean, val ok: Boolean)

/** Everything that lives as long as Auto Palax is switched on. The screens only show it. */
class Hub private constructor(val context: Context) : Relay.Listener {
    /** Goes up whenever something changed that can be seen. */
    val tick = MutableStateFlow(0L)
    val store = Store(context)
    val jobs = Jobs(::changed)
    val projects = Projects(context)
    val media = Media(context)
    val stage = Stage(context, store, ::changed)
    val starter = Starter(context, store)
    private val tools = Tools(this)
    private val relay = Relay(store.secret, store::firstTime, this)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    // Claude works in one app, so one thing happens after the other. Waiting for downloads does not block.
    private val hands = Executors.newSingleThreadExecutor()
    private val others = Executors.newCachedThreadPool()
    private val power = context.getSystemService(PowerManager::class.java)
    private val awake = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "AutoPalax:work").apply { setReferenceCounted(false) }
    @Suppress("DEPRECATION")
    private val lit = power.newWakeLock(PowerManager.SCREEN_DIM_WAKE_LOCK, "AutoPalax:dark").apply { setReferenceCounted(false) }

    @Volatile var online = false
        private set
    @Volatile private var stopped = false
    @Volatile private var lastWork = 0L
    /** The panel of the phone is off, but Android believes it is on, so that everything goes on. */
    @Volatile var dark = false
        private set
    private val entries = ArrayDeque<Entry>()
    val log: List<Entry> get() = synchronized(entries) { entries.toList() }
    val working: Entry? get() = synchronized(entries) { entries.firstOrNull { it.running } }

    val mayReadMedia: Boolean
        get() = (if (Build.VERSION.SDK_INT >= 33) listOf(Manifest.permission.READ_MEDIA_VIDEO, Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_AUDIO) else listOf(Manifest.permission.READ_EXTERNAL_STORAGE))
            .all { context.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }

    private val screenOff = object : BroadcastReceiver() {
        override fun onReceive(c: Context, intent: Intent) = onPhoneSleeps()
    }

    private fun begin() {
        context.registerReceiver(screenOff, IntentFilter(Intent.ACTION_SCREEN_OFF))
        relay.start()
        others.execute { if (Helper.live.value == null) Helper.knock() }
        scope.launch {
            Helper.live.collect { helper ->
                stage.helperChanged()
                // A hidden screen that was there before goes on.
                runCatching { helper?.on(true); if (helper != null && helper.screen() > 0) stage.open() }
                if (dark && helper == null) endDark()
                changed()
            }
        }
        scope.launch { starter.state.collect { changed() } }
        scope.launch {
            while (true) {
                delay(5 * 60_000)
                // Fewer signs of life while nothing is going on save battery.
                if (SystemClock.elapsedRealtime() - lastWork > 20 * 60_000) relay.idle = true
            }
        }
    }

    private fun changed() = tick.update { it + 1 }

    fun poke() = relay.poke(45_000)

    fun newLink() {
        relay.stop()
        relay.secret = store.newSecret()
        online = false
        relay.start()
        changed()
    }

    fun battery(): Int = context.getSystemService(BatteryManager::class.java).getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)

    // ------------------------------------------------------------ Claude

    override fun onOnline(online: Boolean) {
        this.online = online
        changed()
    }

    override fun onClaudeSeen() {
        store.claudeSeen = true
        changed()
    }

    override fun onCommand(id: String, tool: String, args: JSONObject) {
        store.claudeSeen = true
        lastWork = SystemClock.elapsedRealtime()
        // Long enough for Claude to think about the next step. After that a new command wakes the phone.
        awake.acquire(20 * 60_000L)
        if (relay.idle) { relay.idle = false }
        val quiet = tool == "get_job"
        if (!quiet) add(Entry(id, System.currentTimeMillis(), Tools.describe(tool, args), running = true, ok = true))
        (if (tool in SLOW) others else hands).execute {
            val result = try {
                tools.run(tool, args)
            } catch (e: Throwable) {
                Log.e("AutoPalax", "$tool failed", e)
                Tools.failed("Auto Palax had a problem: $e")
            }
            if (!stopped) relay.sendResult(id, result)
            if (!quiet) finish(id, result.optBoolean("ok"))
        }
    }

    private fun add(entry: Entry) {
        synchronized(entries) {
            entries.addFirst(entry)
            while (entries.size > 80) entries.removeLast()
        }
        changed()
    }

    private fun finish(id: String, ok: Boolean) {
        synchronized(entries) {
            val i = entries.indexOfFirst { it.id == id }
            if (i >= 0) entries[i] = entries[i].copy(running = false, ok = ok)
        }
        changed()
    }

    // ------------------------------------------------------------ the phone in the pocket

    /** Up to Android 12 the hidden screen stops when the phone is locked. There the panel goes dark instead. */
    val needsDark: Boolean get() = Build.VERSION.SDK_INT < 33 || stage.display == 0
    val hasLock: Boolean get() = context.getSystemService(KeyguardManager::class.java).isDeviceSecure

    fun goDark(): Boolean {
        val helper = Helper.live.value ?: return false
        lit.acquire(12 * 3_600_000L)
        dark = runCatching { helper.dark(true) }.getOrDefault(false)
        if (!dark) lit.release()
        changed()
        return dark
    }

    private fun endDark() {
        dark = false
        if (lit.isHeld) lit.release()
        changed()
    }

    /** The power button was pressed, or nobody has touched the phone for a while. */
    private fun onPhoneSleeps() {
        others.execute {
            val helper = Helper.live.value ?: return@execute
            if (dark) {
                // It looked off, so the user wants to have it on.
                endDark()
                runCatching { helper.dark(false); helper.wake() }
            } else if (needsDark && !hasLock && stage.display >= 0 && lastWork > 0 && SystemClock.elapsedRealtime() - lastWork < 5 * 60_000) {
                // Claude is in the middle of something, and there is no lock that would be in the way.
                runCatching {
                    helper.wake()
                    SystemClock.sleep(900)
                    goDark()
                }
            }
        }
    }

    private fun end() {
        stopped = true
        runCatching { context.unregisterReceiver(screenOff) }
        scope.cancel()
        jobs.running().forEach { it.cancel() }
        relay.stop()
        starter.stopLooking()
        stage.close()
        runCatching { Helper.live.value?.let { if (dark) it.dark(false); it.on(false) } }
        endDark()
        if (awake.isHeld) awake.release()
        hands.shutdown()
        others.shutdown()
    }

    companion object {
        private val SLOW = setOf("get_status", "get_job", "add_media", "look_at_media", "analyze_sound", "list_media", "list_project_files", "read_project_file")

        /** The hub that is running, if Auto Palax is switched on. */
        val live = MutableStateFlow<Hub?>(null)

        @Synchronized
        fun start(context: Context): Hub = live.value ?: Hub(context.applicationContext).also {
            it.store.on = true
            it.begin()
            live.value = it
        }

        @Synchronized
        fun stop() {
            live.value?.let {
                it.store.on = false
                it.end()
            }
            live.value = null
        }
    }
}
