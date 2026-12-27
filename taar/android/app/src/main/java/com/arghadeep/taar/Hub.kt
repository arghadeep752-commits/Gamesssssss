package com.arghadeep.taar

import android.content.Context
import android.os.BatteryManager
import android.os.PowerManager
import android.util.Log
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import org.json.JSONObject
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** One line in the list of what Claude did. */
data class Entry(val id: String, val at: Long, val text: String, val running: Boolean, val ok: Boolean)

/** Everything that lives as long as Taar is switched on. The screen only shows it. */
class Hub private constructor(private val context: Context) : Relay.Listener {
    /** Goes up whenever something changed that can be seen. */
    val tick = MutableStateFlow(0L)
    val store = Store(context)
    val jobs = Jobs(::changed)
    val asker = Asker(store, ::changed)
    val cable = Cable(context, store, ::cableChanged)
    private val tools = Tools(this)
    private val relay = Relay(store.secret, this)
    private val workers = Executors.newCachedThreadPool()
    private val wake = (context.getSystemService(Context.POWER_SERVICE) as PowerManager)
        .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "taar:cable").apply { setReferenceCounted(false) }

    @Volatile var online = false
        private set
    @Volatile var stopped = false
        private set
    private val entries = ArrayDeque<Entry>()
    val log: List<Entry> get() = synchronized(entries) { entries.toList() }

    private fun begin() {
        cable.start()
        relay.start()
    }

    private fun changed() = tick.update { it + 1 }

    private fun cableChanged() {
        val connected = cable.state is Cable.State.Ready || cable.state is Cable.State.Bootloader
        // The processor of this phone has to stay awake while it is responsible for another phone.
        if (connected) wake.acquire(6 * 3_600_000L) else if (wake.isHeld) wake.release()
        val wasIdle = relay.idle
        relay.idle = !connected
        if (wasIdle && connected) relay.poke(15_000)
        changed()
    }

    fun poke() = relay.poke(45_000)

    fun newLink() {
        relay.stop()
        relay.secret = store.newSecret()
        online = false
        relay.start()
        changed()
    }

    fun battery(): Int = (context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager).getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)

    override fun onOnline(online: Boolean) {
        this.online = online
        changed()
    }

    override fun onClaudeSeen() {
        if (!store.claudeSeen) store.claudeSeen = true
        changed()
    }

    override fun onCommand(id: String, tool: String, args: JSONObject) {
        store.claudeSeen = true
        // Waiting for a job is not worth a line.
        val quiet = tool == "get_job"
        if (!quiet) add(Entry(id, System.currentTimeMillis(), Tools.describe(tool, args), running = true, ok = true))
        workers.execute {
            val result = try {
                tools.run(tool, args)
            } catch (e: Throwable) {
                Log.e("Taar", "$tool failed", e)
                JSONObject().put("ok", false).put("content", org.json.JSONArray().put(JSONObject().put("type", "text").put("text", "Taar had a problem: $e")))
            }
            if (!stopped) relay.sendResult(id, result)
            if (!quiet) finish(id, result.optBoolean("ok"))
        }
    }

    private fun add(entry: Entry) {
        synchronized(entries) {
            entries.addFirst(entry)
            while (entries.size > 60) entries.removeLast()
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

    private fun end() {
        stopped = true
        jobs.running().forEach { it.cancel() }
        asker.answer(false)
        relay.stop()
        cable.stop()
        if (wake.isHeld) wake.release()
        workers.shutdown()
    }

    companion object {
        /** The hub that is running, if Taar is switched on. */
        val live = MutableStateFlow<Hub?>(null)

        @Synchronized
        fun start(context: Context): Hub = live.value ?: Hub(context.applicationContext).also {
            it.begin()
            live.value = it
        }

        @Synchronized
        fun stop() {
            live.value?.end()
            live.value = null
        }
    }
}

/** Asks the user before something that cannot be undone. */
class Asker(private val store: Store, private val changed: () -> Unit) {
    class Question(val title: String, val text: String) {
        internal val answered = CountDownLatch(1)
        @Volatile internal var yes = false
        internal val key get() = "$title\n$text"
    }

    @Volatile var question: Question? = null
        private set
    private var trustUntil = 0L
    /** Answers that came after Claude had stopped waiting. */
    private val late = HashMap<String, Pair<Long, Boolean>>()

    /** True or false is the user's answer. Null when there is none yet: the question stays on the screen. */
    fun ask(title: String, text: String): Boolean? {
        val q: Question
        synchronized(this) {
            val now = System.currentTimeMillis()
            if (!store.askFirst || now < trustUntil) return true
            val mine = Question(title, text)
            late.values.removeAll { now - it.first > LATE_MS }
            late.remove(mine.key)?.let { return it.second }
            q = question?.takeIf { it.key == mine.key } ?: mine
            question?.takeIf { it !== q }?.answered?.countDown()
            question = q
        }
        changed()
        if (!q.answered.await(WAIT_MS, TimeUnit.MILLISECONDS)) return null
        synchronized(this) { late.remove(q.key) }
        return q.yes
    }

    fun answer(yes: Boolean, trustMinutes: Int = 0) {
        synchronized(this) {
            val q = question ?: return
            question = null
            q.yes = yes
            late[q.key] = System.currentTimeMillis() to yes
            if (yes && trustMinutes > 0) trustUntil = System.currentTimeMillis() + trustMinutes * 60_000L
            q.answered.countDown()
        }
        changed()
    }

    private companion object {
        const val WAIT_MS = 80_000L
        const val LATE_MS = 10 * 60_000L
    }
}
