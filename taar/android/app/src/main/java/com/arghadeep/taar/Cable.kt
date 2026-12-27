package com.arghadeep.taar

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.usb.UsbConstants
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import android.os.Build
import android.util.Log
import androidx.core.content.ContextCompat
import com.arghadeep.taar.engine.AdbConnection
import com.arghadeep.taar.engine.AdbDevice
import com.arghadeep.taar.engine.AdbKey
import com.arghadeep.taar.engine.AdbPipe
import com.arghadeep.taar.engine.Fastboot
import com.arghadeep.taar.engine.FastbootPipe
import com.arghadeep.taar.engine.NotAllowedException
import java.io.Closeable
import java.io.IOException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Finds the phone at the other end of the cable and keeps the connection to it. */
class Cable(private val context: Context, private val store: Store, private val changed: () -> Unit) {
    sealed interface State {
        /** Nothing there. [reversed] when this phone is the one that is being controlled by the cable. */
        data class Empty(val reversed: Boolean) : State
        /** A phone, but its USB debugging is switched off. */
        data class NoDebugging(val name: String) : State
        /** Android on this phone has to allow the use of the cable. */
        data class NeedsPermission(val name: String) : State
        data class Connecting(val name: String) : State
        /** The question "Allow USB debugging?" is on the screen of the other phone. */
        data class WaitingForAllow(val name: String) : State
        class Ready(val device: AdbDevice, val info: PhoneInfo) : State
        class Bootloader(val fastboot: Fastboot, val name: String, val unlocked: String?, val userspace: Boolean) : State
        data class SamsungDownload(val name: String) : State
        data class Trouble(val message: String) : State
    }

    @Volatile var state: State = State.Empty(false)
        private set(value) {
            field = value
            changed()
        }

    /** The job that must not be disturbed, for example while an image is being written. */
    @Volatile var busy: Job? = null

    /** What went wrong lately. Helps Claude to help. */
    @Volatile var lastProblem: String? = null
        private set

    private val usb = context.getSystemService(Context.USB_SERVICE) as UsbManager
    private val work = Executors.newSingleThreadScheduledExecutor()
    private var current: String? = null
    private var session: Closeable? = null
    private var asked: String? = null
    private var reversed = false

    private val receiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, intent: Intent) {
            when (intent.action) {
                USB_STATE -> reversed = intent.getBooleanExtra("connected", false) && intent.getBooleanExtra("host_connected", false).not() &&
                    intent.getBooleanExtra("configured", false)
                UsbManager.ACTION_USB_DEVICE_DETACHED -> {
                    val gone = device(intent)?.deviceName
                    work.execute { if (gone == null || gone == current) end() }
                }
            }
            look()
        }
    }

    fun start() {
        val filter = IntentFilter(UsbManager.ACTION_USB_DEVICE_ATTACHED).apply {
            addAction(UsbManager.ACTION_USB_DEVICE_DETACHED)
            addAction(USB_STATE)
        }
        ContextCompat.registerReceiver(context, receiver, filter, ContextCompat.RECEIVER_EXPORTED)
        ContextCompat.registerReceiver(context, receiver, IntentFilter(PERMISSION), ContextCompat.RECEIVER_NOT_EXPORTED)
        work.scheduleWithFixedDelay({ runCatching { scan() } }, 0, 3, TimeUnit.SECONDS)
    }

    fun stop() {
        runCatching { context.unregisterReceiver(receiver) }
        work.execute { end() }
        work.shutdown()
    }

    fun look() { if (!work.isShutdown) work.execute { runCatching { scan() } } }

    /** Starts over, after an error or when the user wants to. */
    fun again() { if (!work.isShutdown) work.execute { end(); asked = null; runCatching { scan() } } }

    /** Asks Android for the cable. Only useful while the app is on the screen. */
    fun askPermission(force: Boolean) = work.execute {
        val device = pick() ?: return@execute
        if (usb.hasPermission(device) || (!force && asked == device.deviceName)) return@execute
        asked = device.deviceName
        val flags = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
        usb.requestPermission(device, PendingIntent.getBroadcast(context, 0, Intent(PERMISSION).setPackage(context.packageName), flags))
    }

    private fun pick(): UsbDevice? {
        val phones = usb.deviceList.values.filter { isPhone(it) }
        return phones.firstOrNull { it.find(ADB) != null || it.find(FASTBOOT) != null } ?: phones.firstOrNull()
    }

    private fun isPhone(d: UsbDevice): Boolean {
        val classes = (0 until d.interfaceCount).map { d.getInterface(it).interfaceClass }
        return classes.any { it == UsbConstants.USB_CLASS_VENDOR_SPEC || it == UsbConstants.USB_CLASS_STILL_IMAGE } || isSamsungDownload(d)
    }

    private fun isSamsungDownload(d: UsbDevice) = d.vendorId == 0x04e8 && d.productId == 0x685d

    private fun nameOf(d: UsbDevice): String {
        val maker = d.manufacturerName?.trim().orEmpty()
        val product = d.productName?.trim().orEmpty()
        return (if (product.startsWith(maker, true)) product else "$maker $product").trim().ifEmpty { "Phone" }
    }

    private fun scan() {
        if (session != null && current?.startsWith(TCP) == true) return
        val device = pick()
        if (device == null) {
            if (current != null) end()
            val now = State.Empty(reversed)
            if (state != now) state = now
            return
        }
        if (device.deviceName == current && session != null) return
        if (device.deviceName == current && state is State.Trouble) return
        if (device.deviceName != current) end()
        val name = nameOf(device)
        val adb = device.find(ADB)
        val fastboot = device.find(FASTBOOT)
        val next = when {
            isSamsungDownload(device) -> State.SamsungDownload(name)
            adb == null && fastboot == null -> State.NoDebugging(name)
            !usb.hasPermission(device) -> State.NeedsPermission(name)
            else -> null
        }
        if (next != null) {
            if (state != next) state = next
            return
        }
        current = device.deviceName
        try {
            val connection = usb.openDevice(device) ?: throw IOException("Android did not open the cable connection")
            if (adb != null) connectAdb(name, UsbAdbPipe(connection, adb)) else connectFastboot(name, Fastboot(UsbFastbootPipe(connection, fastboot!!)))
        } catch (e: Exception) {
            trouble(e)
        }
    }

    /** Only used by the test build, which has no cable. */
    internal fun connectTest(address: String, adb: (() -> AdbPipe)?, fastboot: (() -> FastbootPipe)?) = work.execute {
        end()
        current = TCP + address
        try {
            if (adb != null) connectAdb("Test", adb())
            if (fastboot != null) connectFastboot("Test", Fastboot(fastboot()))
        } catch (e: Exception) {
            trouble(e)
        }
    }

    private fun trouble(e: Throwable) {
        Log.w(TAG, "Cable problem", e)
        lastProblem = e.message ?: e.toString()
        state = State.Trouble(lastProblem!!)
    }

    private fun connectAdb(name: String, pipe: AdbPipe) {
        val adb = AdbConnection(pipe, AdbKey.at(store.keyFile), "Taar@" + Build.MODEL.replace(Regex("[^A-Za-z0-9_-]"), "_"))
        session = adb
        state = State.Connecting(name)
        Thread({
            try {
                adb.connect(ALLOW_MS) { state = State.WaitingForAllow(name) }
                adb.onClosed = { why ->
                    if (why != null) lastProblem = why.message
                    if (!work.isShutdown) work.execute { if (session === adb) { end(); scan() } }
                }
                if (adb.closed) throw IOException("The other phone ended the connection")
                val device = AdbDevice(adb)
                if ("shell_v2" !in adb.features) device.hasExec = runCatching { device.shell("true", 5000).ok }.getOrDefault(false)
                val info = PhoneInfo.read(device, name)
                if (session === adb && !adb.closed) state = State.Ready(device, info)
            } catch (e: Exception) {
                if (session !== adb) return@Thread
                adb.close()
                if (!work.isShutdown) work.execute {
                    if (session === adb) {
                        session = null
                        trouble(if (e is NotAllowedException) IOException("Nobody tapped Allow on the other phone.") else e)
                    }
                }
            }
        }, "cable").start()
    }

    private fun connectFastboot(name: String, fastboot: Fastboot) {
        session = fastboot
        state = State.Connecting(name)
        // The first question also shows whether the bootloader answers at all.
        val product = try {
            fastboot.command("getvar:product", 8000).value.trim()
        } catch (_: com.arghadeep.taar.engine.FastbootException) {
            ""
        }
        val unlocked = fastboot.variable("unlocked")
        val userspace = fastboot.variable("is-userspace") == "yes"
        state = State.Bootloader(fastboot, product.ifEmpty { name }, unlocked, userspace)
    }

    private fun end() {
        runCatching { session?.close() }
        session = null
        current = null
        state = State.Empty(reversed)
    }

    fun device(): AdbDevice {
        refuseIfBusy()
        return (state as? State.Ready)?.device ?: throw IOException(explain())
    }

    fun fastboot(): Fastboot {
        refuseIfBusy()
        return (state as? State.Bootloader)?.fastboot ?: throw IOException(
            if (state is State.Ready) "The phone is not in bootloader mode. Use reboot with target bootloader first." else explain(),
        )
    }

    fun refuseIfBusy() {
        busy?.let { if (it.state == Job.State.RUNNING) throw IOException("The phone is busy with job ${it.id}: ${it.title}. Wait for it with get_job.") }
    }

    /** What is going on, and what to do about it. */
    fun explain(): String = when (val s = state) {
        is State.Empty -> if (s.reversed) {
            "The cable is connected, but the wrong way round: the phone with Taar is not in control of the cable. Ask the user to open the USB notification on either phone and to choose \"USB controlled by: this device\" on the phone with Taar, or to plug the OTG adapter into the phone with Taar."
        } else {
            "No phone is on the cable. Ask the user to connect the other phone. The OTG adapter belongs into the phone with Taar, and the cable must be one that carries data."
        }
        is State.NoDebugging -> "${s.name} is on the cable, but its USB debugging is off. Ask the user to do this on that phone: Settings, About phone, tap \"Build number\" seven times, go back, Developer options, switch on \"USB debugging\"."
        is State.NeedsPermission -> "${s.name} is on the cable. Ask the user to tap OK or Allow on the phone with Taar, so that Taar may use the cable."
        is State.Connecting -> "Connecting to ${s.name}. Try again in a few seconds."
        is State.WaitingForAllow -> "${s.name} is on the cable and asks \"Allow USB debugging?\". Ask the user to unlock that phone, tick \"Always allow from this computer\" and tap Allow."
        is State.Ready -> "Connected to ${s.info.name}."
        is State.Bootloader -> "${s.name} is in bootloader mode. Only the fastboot tools and reboot work now."
        is State.SamsungDownload -> "${s.name} is in Samsung's Download mode. Taar cannot work with it. To leave it, the user holds Volume down and Power for about ten seconds."
        is State.Trouble -> "The connection failed: ${s.message} Ask the user to pull out the cable, plug it in again and open Taar."
    }

    @Suppress("DEPRECATION")
    private fun device(intent: Intent): UsbDevice? = intent.getParcelableExtra(UsbManager.EXTRA_DEVICE)

    companion object {
        private const val TAG = "TaarCable"
        private const val PERMISSION = "com.arghadeep.taar.USB_PERMISSION"
        private const val USB_STATE = "android.hardware.usb.action.USB_STATE"
        private const val TCP = "tcp:"
        private const val ADB = 1
        private const val FASTBOOT = 3
        private const val ALLOW_MS = 10 * 60_000L
    }
}

/** Facts about the connected phone that matter for finding software for it. */
class PhoneInfo(val name: String, val mode: String, val props: Map<String, String>, val width: Int, val height: Int) {
    val android: String get() = props["ro.build.version.release"].orEmpty()
    val sdk: Int get() = props["ro.build.version.sdk"]?.toIntOrNull() ?: 0

    fun describe(): String = buildString {
        fun line(what: String, vararg keys: String) {
            val value = keys.firstNotNullOfOrNull { props[it]?.takeIf { v -> v.isNotBlank() } } ?: return
            append(what).append(": ").append(value).append('\n')
        }
        append("Phone: ").append(name).append('\n')
        line("Model (ro.product.model)", "ro.product.model")
        line("Code name (ro.product.device)", "ro.product.device", "ro.product.vendor.device")
        line("Product (ro.product.name)", "ro.product.name")
        line("Chip", "ro.board.platform", "ro.hardware")
        line("Processor type", "ro.product.cpu.abi")
        line("Android", "ro.build.version.release")
        line("SDK", "ro.build.version.sdk")
        line("Security update", "ro.build.version.security_patch")
        line("System build", "ro.build.display.id")
        line("Came with SDK", "ro.product.first_api_level")
        line("Treble (generic system images possible)", "ro.treble.enabled")
        line("Two system slots (A/B)", "ro.build.ab_update")
        line("Slot in use", "ro.boot.slot_suffix")
        line("Partitions inside super", "ro.boot.dynamic_partitions")
        line("Bootloader locked (1 = yes)", "ro.boot.flash.locked")
        line("Verified boot (green = original, orange = unlocked)", "ro.boot.verifiedbootstate")
        line("Unlocking supported by the maker (1 = yes)", "ro.oem_unlock_supported")
        line("OEM unlocking switched on (1 = yes)", "sys.oem_unlock_allowed")
        if (width > 0) append("Screen: $width x $height\n")
    }

    companion object {
        private val PROP = Regex("\\[(.+?)]: \\[(.*?)]")

        fun parse(getprop: String): Map<String, String> = PROP.findAll(getprop).associate { it.groupValues[1] to it.groupValues[2] }

        fun read(device: AdbDevice, usbName: String): PhoneInfo {
            val mode = device.adb.mode
            if (mode == "sideload" || mode == "rescue") return PhoneInfo(usbName, mode, emptyMap(), 0, 0)
            val props = runCatching { parse(device.shell("getprop", 15_000).text) }.getOrDefault(emptyMap())
            val size = runCatching { device.shell("wm size", 10_000).text }.getOrDefault("")
            // An "Override size" comes last and is the one in use.
            val wh = Regex("(\\d+)x(\\d+)").findAll(size).lastOrNull()?.groupValues
            val brand = (props["ro.product.brand"] ?: props["ro.product.manufacturer"]).orEmpty()
            val model = (props["ro.product.marketname"] ?: props["ro.config.marketing_name"] ?: props["ro.product.model"]).orEmpty()
            val name = (if (model.startsWith(brand, true)) model else "${brand.replaceFirstChar { it.uppercase() }} $model").trim().ifEmpty { usbName }
            return PhoneInfo(name, mode, props, wh?.get(1)?.toInt() ?: 0, wh?.get(2)?.toInt() ?: 0)
        }
    }
}
