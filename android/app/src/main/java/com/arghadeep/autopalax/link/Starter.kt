package com.arghadeep.autopalax.link

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Process
import android.provider.Settings
import android.util.Log
import com.arghadeep.autopalax.Helper
import com.arghadeep.autopalax.Store
import com.arghadeep.autopalax.server.Server
import kotlinx.coroutines.flow.MutableStateFlow
import java.io.IOException
import java.net.NetworkInterface
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

/** Pairs with the debugging service of this phone and starts the helper through it. */
class Starter(private val context: Context, private val store: Store) {
    sealed interface State {
        data object Idle : State
        /** Waits until the user opens "Pair device with pairing code". */
        data object Looking : State
        /** The window is open, the code is missing. */
        data class NeedsCode(val port: Int, val problem: String? = null) : State
        data class Busy(val text: String) : State
        data class Failed(val text: String) : State
    }

    val state = MutableStateFlow<State>(State.Idle)
    private val worker = Executors.newSingleThreadExecutor()
    private val key by lazy { AdbKey.at(store.keyFile) }
    private var search: Search? = null

    // ------------------------------------------------------------ pairing

    @Synchronized
    fun lookForPairing() {
        if (search != null) return
        state.value = State.Looking
        search = Search(context, PAIRING, { port -> if (state.value !is State.Busy) state.value = State.NeedsCode(port) }) {
            if (state.value is State.NeedsCode) state.value = State.Looking
        }.also { it.start() }
    }

    @Synchronized
    fun stopLooking() {
        search?.stop()
        search = null
        if (state.value !is State.Busy) state.value = State.Idle
    }

    fun enter(code: String) {
        val port = (state.value as? State.NeedsCode)?.port ?: return
        val digits = code.filter { it.isDigit() }
        if (digits.length != 6) {
            state.value = State.NeedsCode(port, "The code has 6 digits.")
            return
        }
        state.value = State.Busy("Pairing")
        worker.execute {
            try {
                Pairing.pair("127.0.0.1", port, digits, key, NAME)
                store.paired = true
                synchronized(this) { search?.stop(); search = null }
                launch()
            } catch (e: WrongCodeException) {
                state.value = State.NeedsCode(port, "That code was not right. Close the window in Android, open it again and use the new code.")
            } catch (e: Exception) {
                Log.w(TAG, "Pairing failed", e)
                synchronized(this) { search?.stop(); search = null }
                state.value = State.Failed("Pairing did not work: ${e.message}")
            }
        }
    }

    // ------------------------------------------------------------ starting

    /** Starts the helper, if it does not run already. */
    fun start() {
        if (state.value is State.Busy) return
        state.value = State.Busy("Starting")
        worker.execute {
            try {
                launch()
            } catch (e: Exception) {
                Log.w(TAG, "Start failed", e)
                if (e is NotAllowedException) store.paired = false
                state.value = State.Failed(e.message ?: e.toString())
            }
        }
    }

    private fun launch() {
        state.value = State.Busy("Starting")
        if (Helper.live.value != null || Helper.knock() && waitForHelper(5_000)) {
            state.value = State.Idle
            return
        }
        switchOnDebugging()
        val port = findPort() ?: throw IOException(
            "Android's wireless debugging did not answer. It needs Wi-Fi: connect to any Wi-Fi, or to the hotspot of another phone, and switch Wireless debugging off and on."
        )
        run("127.0.0.1", port)
        state.value = State.Idle
    }

    /** Also used by the tests, which have a debugging service without pairing. */
    fun run(host: String, port: Int) {
        val adb = AdbConnection(SocketPipe.open(host, port, key), key, NAME)
        try {
            adb.connect()
            // Later the app can switch on wireless debugging by itself, when the user starts it after a restart of the phone.
            adb.shell("pm grant --user ${Process.myUid() / 100_000} ${context.packageName} ${Manifest.permission.WRITE_SECURE_SETTINGS}")
            adb.shell("kill \$(pidof auto_palax) 2>/dev/null; rm -f ${Server.LOG}; true")
            adb.shell(Server.command(context.applicationInfo.sourceDir, Process.myUid()) + " sleep 0.5")
            if (!waitForHelper(20_000)) {
                val log = runCatching { adb.shell("tail -c 600 ${Server.LOG}").text.trim() }.getOrDefault("")
                throw IOException("The helper did not start." + if (log.isEmpty()) "" else " It said: $log")
            }
        } finally {
            adb.close()
        }
    }

    private fun waitForHelper(ms: Long): Boolean {
        val until = System.currentTimeMillis() + ms
        while (System.currentTimeMillis() < until) {
            if (Helper.live.value != null) return true
            Thread.sleep(100)
        }
        return false
    }

    /** Works only after the first start, and only because the user has just tapped "Turn on". */
    private fun switchOnDebugging() {
        if (context.checkSelfPermission(Manifest.permission.WRITE_SECURE_SETTINGS) != PackageManager.PERMISSION_GRANTED) return
        runCatching {
            if (Settings.Global.getInt(context.contentResolver, WIRELESS, 0) != 1) Settings.Global.putInt(context.contentResolver, WIRELESS, 1)
        }.onFailure { Log.w(TAG, "Wireless debugging stays off: $it") }
    }

    private fun findPort(): Int? {
        val found = LinkedBlockingQueue<Int>()
        val search = Search(context, CONNECT, { found.offer(it) }, {})
        search.start()
        try {
            return found.poll(12, TimeUnit.SECONDS)
        } finally {
            search.stop()
        }
    }

    /** Looks for a service that this phone itself announces in the network. */
    private class Search(context: Context, private val type: String, private val found: (Int) -> Unit, private val lost: () -> Unit) : NsdManager.DiscoveryListener {
        private val nsd = context.getSystemService(NsdManager::class.java)
        @Volatile private var on = false
        private var current = ""

        fun start() {
            on = true
            nsd.discoverServices(type, NsdManager.PROTOCOL_DNS_SD, this)
        }

        fun stop() {
            if (on) {
                on = false
                runCatching { nsd.stopServiceDiscovery(this) }
            }
        }

        override fun onServiceFound(info: NsdServiceInfo) = resolve(info, 6)

        @Suppress("DEPRECATION")
        private fun resolve(info: NsdServiceInfo, tries: Int) {
            if (!on) return
            nsd.resolveService(info, object : NsdManager.ResolveListener {
                override fun onServiceResolved(answer: NsdServiceInfo) {
                    val mine = NetworkInterface.getNetworkInterfaces().asSequence().any { card -> card.inetAddresses.asSequence().any { it == answer.host } }
                    if (on && mine && answer.port > 0) {
                        current = answer.serviceName
                        found(answer.port)
                    }
                }

                override fun onResolveFailed(failed: NsdServiceInfo, code: Int) {
                    Log.w(TAG, "$type: resolving failed with $code")
                    if (tries > 0) android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({ resolve(info, tries - 1) }, 400)
                }
            })
        }

        override fun onServiceLost(info: NsdServiceInfo) {
            if (on && info.serviceName == current) lost()
        }

        override fun onDiscoveryStarted(type: String) = Unit
        override fun onDiscoveryStopped(type: String) = Unit
        override fun onStartDiscoveryFailed(type: String, code: Int) { Log.w(TAG, "$type: search failed with $code"); on = false }
        override fun onStopDiscoveryFailed(type: String, code: Int) = Unit
    }

    private companion object {
        const val TAG = "AutoPalaxStarter"
        const val NAME = "Auto Palax"
        const val PAIRING = "_adb-tls-pairing._tcp"
        const val CONNECT = "_adb-tls-connect._tcp"
        const val WIRELESS = "adb_wifi_enabled"
    }
}
