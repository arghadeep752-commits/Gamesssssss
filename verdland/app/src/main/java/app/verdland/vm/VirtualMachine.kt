package app.verdland.vm

import android.util.Log
import app.verdland.core.Connection
import app.verdland.core.GuestLink
import app.verdland.core.PhoneDrive
import app.verdland.core.Qmp
import app.verdland.core.SavedState
import app.verdland.core.VmCommand
import app.verdland.core.VmSpec
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit

/** How a running PC came to its end. */
sealed interface VmEnd {
    data object ShutDown : VmEnd
    data object Suspended : VmEnd
    data class Crashed(val reason: String) : VmEnd
}

/** One run of the PC: from power on, or from a saved state, until it is off again. */
class VirtualMachine(
    private val engine: Engine,
    private val folder: File,
    private val spec: VmSpec,
    private val drive: PhoneDrive,
    private val onReady: () -> Unit,
    private val onEnd: (VmEnd) -> Unit,
) {
    private val run = File(folder, "run")
    private val log = File(folder, "vm.log")
    private val state = File(folder, VmCommand.STATE)
    private var tpm: Process? = null
    private var vm: Process? = null
    private var link: GuestLink? = null
    private var qmp: Qmp? = null
    @Volatile private var guestShutDown = false
    @Volatile private var suspended = false
    @Volatile private var killed = false
    private val startedAt = System.nanoTime()
    val seconds get() = (System.nanoTime() - startedAt) / 1_000_000_000

    /** Returns once Windows starts to run, or throws. */
    fun start() {
        try {
            launch()
        } catch (e: Exception) {
            killed = true
            stopAll()
            throw if (e is IOException) IOException(explain() ?: e.message, e) else e
        }
    }

    private fun launch() {
        run.deleteRecursively()
        run.mkdirs()
        File(folder, "tpm").mkdirs()
        engine.prepare()
        refreshNameServers()

        tpm = engine.start(
            "tpm",
            listOf("socket", "--tpm2", "--tpmstate", "dir=tpm", "--ctrl", "type=unixio,path=${VmCommand.TPM}", "--terminate"),
            folder,
        ) { redirectErrorStream(true).redirectOutput(File(folder, "tpm.log")) }
        waitFor(File(folder, VmCommand.TPM), tpm!!)

        link = GuestLink(UnixSockets.listen(File(folder, VmCommand.LINK)), drive, spec.resume, onReady)

        val command = VmCommand.build(
            engine.program("vm").path, engine.program("link").path, engine.folder.path, engine.firmware.path, spec,
        )
        vm = engine.start("vm", command.drop(1), folder) { redirectErrorStream(true).redirectOutput(log) }
        waitFor(File(folder, VmCommand.QMP), vm!!)
        val control = Qmp(connect(VmCommand.QMP)) { name, data ->
            if (name == "SHUTDOWN" && data.optString("reason") == "guest-shutdown") guestShutDown = true
        }
        qmp = control
        if (spec.resume) restore(control)
        Thread({ watch(vm!!) }, "vm-watch").start()
    }

    private fun restore(control: Qmp) {
        SavedState.repair(state)
        control.command("migrate-incoming", JSONObject().put("uri", "file:${state.path}"))
        while (true) {
            when (control.status()) {
                "inmigrate" -> Thread.sleep(100)
                "running" -> break
                "paused", "postmigrate", "prelaunch" -> { control.command("cont"); break }
                else -> throw IOException("The saved state could not be read")
            }
        }
        // From here on the disk moves ahead of the saved state, so it must never be used again.
        state.delete()
        Thread({ runCatching { replugNetwork(control) } }, "replug").start()
    }

    /** All of Windows' connections are gone after a while; it finds out at once this way, and sets its clock (clock.xml). */
    private fun replugNetwork(control: Qmp) {
        control.command("set_link", JSONObject().put("name", "net").put("up", false))
        Thread.sleep(1500)
        control.command("set_link", JSONObject().put("name", "net").put("up", true))
    }

    private fun waitFor(socket: File, process: Process) {
        val end = System.nanoTime() + 30_000_000_000
        while (!socket.exists()) {
            if (!process.isAlive) throw IOException("The engine stopped with code ${process.exitValue()}")
            if (System.nanoTime() > end) throw IOException("The engine did not start")
            Thread.sleep(20)
        }
    }

    private fun connect(name: String): Connection {
        var error: IOException? = null
        repeat(100) {
            try {
                return UnixSockets.connect(File(folder, name))
            } catch (e: IOException) {
                error = e
                Thread.sleep(50)
            }
        }
        throw error!!
    }

    private fun watch(process: Process) {
        val code = process.waitFor()
        stopAll()
        val end = when {
            suspended -> VmEnd.Suspended
            guestShutDown || killed -> VmEnd.ShutDown
            code == 137 || code == 9 -> VmEnd.Crashed("Android closed the PC to free memory. Give the PC less memory in its settings, or close other apps.")
            else -> VmEnd.Crashed(explain() ?: "The PC stopped unexpectedly (code $code)")
        }
        Log.i("Verdland", "PC ended with code $code: $end")
        onEnd(end)
    }

    private fun explain(): String? = runCatching {
        log.readLines().lastOrNull { it.isNotBlank() && !it.startsWith("libc:") }?.substringAfter(".so: ")?.take(300)
    }.getOrNull()

    private fun stopAll() {
        runCatching { qmp?.close() }
        runCatching { link?.close() }
        vm?.destroyForcibly()
        tpm?.let { if (!it.waitFor(3, TimeUnit.SECONDS)) it.destroyForcibly() }
        run.deleteRecursively()
    }

    fun openScreen(): Connection = UnixSockets.connect(File(folder, VmCommand.SCREEN))

    fun refreshNameServers() = engine.writeNameServers(File(folder, "resolv.conf"))

    fun screenshot(target: File): Boolean = runCatching {
        val temp = File(target.path + ".tmp")
        qmp!!.screenshot(temp.path)
        temp.renameTo(target)
    }.getOrDefault(false)

    /** Presses the power button. Windows then shuts down by itself. */
    fun pressPower() { qmp?.command("system_powerdown") }

    fun restart() { qmp?.command("system_reset") }

    /** Pulls the plug. */
    fun kill() {
        killed = true
        vm?.destroyForcibly()
    }

    /** Saves memory and processor state to a file and ends the run. */
    fun saveAndStop(onProgress: (Float) -> Unit) {
        val control = qmp ?: throw IOException("The PC is not running")
        state.delete()
        control.command("stop")
        try {
            control.command("migrate-set-parameters", JSONObject().put("max-bandwidth", 1L shl 40))
            control.command("migrate", JSONObject().put("uri", "file:${state.path}"))
            while (true) {
                val info = control.command("query-migrate") as JSONObject
                when (info.optString("status")) {
                    "completed" -> break
                    "failed", "cancelled" -> throw IOException(info.optString("error-desc", "the state could not be saved"))
                }
                info.optJSONObject("ram")?.let {
                    val total = it.optDouble("total", 1.0)
                    onProgress((1 - it.optDouble("remaining", total) / total).toFloat().coerceIn(0f, 1f))
                }
                Thread.sleep(150)
            }
        } catch (e: IOException) {
            state.delete()
            runCatching { control.command("cont") }
            throw IOException("The PC could not be suspended: ${e.message}", e)
        }
        suspended = true
        runCatching { control.command("quit") }
        // Everything is saved; an engine that does not leave by itself only keeps the memory occupied.
        vm?.let { if (!it.waitFor(10, TimeUnit.SECONDS)) it.destroyForcibly() }
    }
}
