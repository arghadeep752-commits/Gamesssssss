package app.verdland.vm

import android.annotation.SuppressLint
import android.content.Context
import android.icu.util.TimeZone
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.system.Os
import android.util.Log
import app.verdland.Visits
import app.verdland.core.DeployError
import app.verdland.core.Deployer
import app.verdland.core.Downloader
import app.verdland.core.GuestFiles
import app.verdland.core.GuestSetup
import app.verdland.core.LinkExpired
import app.verdland.core.PhoneDrive
import app.verdland.core.VmCommand
import app.verdland.core.VmSpec
import app.verdland.core.WindowsEdition
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.File
import java.io.FileDescriptor
import java.io.IOException
import java.util.Locale

sealed interface PcState {
    /** There is no PC on this phone yet. */
    data object None : PcState
    data class Off(val suspended: Boolean) : PcState

    /** [waiting]: why nothing is coming in right now. It goes on by itself. */
    data class Downloading(val done: Long, val total: Long, val bytesPerSecond: Long, val waiting: Waiting? = null) : PcState
    data class Preparing(val phase: String, val progress: Float) : PcState
    /** Windows sets itself up. [seconds] since its first start. */
    data class FirstStart(val seconds: Long) : PcState
    /** Setup stopped. [needsLink]: the user has to get a new download link. */
    data class SetupStopped(val message: String?, val needsLink: Boolean = false) : PcState

    enum class Waiting { LINK, INTERNET, WIFI, RETRY }

    data class Starting(val resuming: Boolean) : PcState
    data object Running : PcState
    data object ShuttingDown : PcState
    data class Suspending(val progress: Float) : PcState
}

/** The phone keeps the app alive while the PC is in one of these states. */
val PcState.busy
    get() = when (this) {
        PcState.None, is PcState.Off, is PcState.SetupStopped -> false
        else -> true
    }

/** The one PC on this phone: creating it, starting it, and putting it away. */
@SuppressLint("StaticFieldLeak") // holds the application context only
object Pc {
    private lateinit var context: Context
    lateinit var phone: Phone private set
    private lateinit var engine: Engine
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var job: Job? = null
    private var deployer: Deployer? = null

    private val folder get() = File(context.filesDir, "pc")
    private val configFile get() = File(folder, "pc.json")
    private val iso get() = File(context.filesDir, "windows.iso")
    /** The last picture of the PC's screen. */
    val picture get() = File(folder, "screen.png")

    private val mutableState = MutableStateFlow<PcState>(PcState.None)
    val state = mutableState.asStateFlow()
    private val mutableConfig = MutableStateFlow<PcConfig?>(null)
    val config = mutableConfig.asStateFlow()
    /** Why the PC stopped, if that was not on purpose. Shown once. */
    val notice = MutableStateFlow<String?>(null)
    /** Changes whenever [picture] does. */
    val pictureVersion = MutableStateFlow(0)

    @Volatile var machine: VirtualMachine? = null
        private set

    fun init(app: Context) {
        context = app.applicationContext
        phone = Phone(context)
        engine = Engine(context)
        val c = PcConfig.load(configFile)
        mutableConfig.value = c
        mutableState.value = when {
            c == null -> PcState.None
            c.stage == Stage.READY -> off()
            else -> PcState.SetupStopped(null)
        }
        scope.launch { runCatching { engine.prepare() } }
    }

    private fun off() = PcState.Off(File(folder, VmCommand.STATE).exists())

    fun update(change: (PcConfig) -> PcConfig) {
        val c = mutableConfig.value?.let(change) ?: return
        c.save(configFile)
        mutableConfig.value = c
    }

    // ---- Creating the PC ----

    fun create(c: PcConfig) {
        if (state.value.busy) return
        folder.deleteRecursively()
        folder.mkdirs()
        c.save(configFile)
        mutableConfig.value = c
        continueSetup()
    }

    fun continueSetup(newLink: String? = null) {
        if (job?.isActive == true) return
        val before = state.value
        mutableState.value = if (config.value?.stage == Stage.DOWNLOAD) PcState.Downloading(0, 0, 0) else PcState.Preparing("start", 0f)
        try {
            PcService.start(context)
        } catch (e: IllegalStateException) {
            // Android does not let the app start anything from the background right now. SetupKeeper tries again.
            Log.i("Verdland", "setup has to wait", e)
            mutableState.value = before
            PcService.askToOpen(context)
            return
        }
        update { it.copy(link = newLink ?: it.link, paused = false) }
        SetupKeeper.watch(context, true)
        job = scope.launch {
            try {
                setUp()
            } catch (e: LinkExpired) {
                mutableState.value = PcState.SetupStopped("Microsoft’s download page needs you for a moment. What is downloaded so far is kept.", needsLink = true)
            } catch (e: Exception) {
                Log.w("Verdland", "setup stopped", e)
                if (isActive) mutableState.value = PcState.SetupStopped(explain(e))
            }
        }
    }

    /** Goes on with an unfinished setup that the user did not stop, for example after the phone was restarted. */
    fun continueIfWanted() {
        val c = config.value ?: return
        val s = state.value
        if (c.stage != Stage.READY && !c.paused && s is PcState.SetupStopped && s.message == null) continueSetup()
    }

    private suspend fun CoroutineScope.setUp() {
        if (config.value!!.stage == Stage.DOWNLOAD) {
            if (config.value!!.isoUri == null) getWindows()
            if (!isActive) return
            update { it.copy(stage = Stage.PREPARE) }
        }
        // A first start that was interrupted cannot be continued: Windows insists on a fresh copy.
        prepare()
        if (!isActive) return
        update { it.copy(stage = Stage.FIRST_START) }
        firstStart()
    }

    /** Downloads Windows, and gets new links for as long as it takes: each is valid for one day. */
    private suspend fun CoroutineScope.getWindows() {
        var useless = 0
        while (isActive && !iso.exists()) {
            val before = downloaded
            try {
                download(config.value!!.link ?: findLink() ?: return)
            } catch (e: LinkExpired) {
                useless = if (downloaded > before) 0 else useless + 1
                if (useless >= 3) throw e
                update { it.copy(link = null) }
            }
        }
    }

    private suspend fun CoroutineScope.findLink(): String? {
        var stuck = 0
        var closed = 0
        while (isActive) {
            if (!connected()) { waitFor(waiting()); delay(1000); continue }
            waitFor(PcState.Waiting.LINK)
            when (val answer = MicrosoftWeb.findLink(context, config.value!!.language ?: "English (United States)")) {
                is MicrosoftWeb.Answer.Link -> { update { it.copy(link = answer.link) }; return answer.link }
                MicrosoftWeb.Answer.Offline -> { waitFor(waiting()); delay(15_000) }
                MicrosoftWeb.Answer.Closed -> {
                    if (++closed >= 5) throw LinkExpired()
                    waitFor(waiting())
                    delay(closed * 10_000L)
                }
                MicrosoftWeb.Answer.Stuck -> {
                    if (++stuck >= 4 || Visits.onScreen.value) throw LinkExpired()
                    // Microsoft lets nobody ask too often.
                    waitFor(waiting())
                    delay(stuck * 10 * 60_000L)
                }
            }
        }
        return null
    }

    private val downloaded get() = Downloader.part(iso).length()

    private fun connected() = phone.connection.let { it == Phone.Connection.FREE || it == Phone.Connection.METERED && config.value?.mobileData == true }

    private fun waiting() = when {
        connected() -> PcState.Waiting.RETRY
        phone.connection == Phone.Connection.METERED -> PcState.Waiting.WIFI
        else -> PcState.Waiting.INTERNET
    }

    private fun CoroutineScope.waitFor(what: PcState.Waiting) {
        if (isActive) mutableState.update { PcState.Downloading(downloaded, (it as? PcState.Downloading)?.total ?: 0, 0, what) }
    }

    private fun CoroutineScope.download(link: String) {
        var lastBytes = -1L
        var lastTime = 0L
        var speed = 0.0
        Downloader(link, iso, WebAgent.get(context), ::connected).run({ !isActive }, { waitFor(waiting()) }) { done, total ->
            val now = System.nanoTime()
            if (lastBytes in 0..done && now > lastTime) {
                val current = (done - lastBytes) * 1e9 / (now - lastTime)
                speed = if (speed == 0.0) current else speed * 0.9 + current * 0.1
            }
            lastBytes = done
            lastTime = now
            if (isActive) mutableState.value = PcState.Downloading(done, total, speed.toLong())
        }
    }

    private fun prepare() {
        val c = config.value!!
        mutableState.value = PcState.Preparing("start", 0f)
        engine.prepare()
        listOf("disk.raw", "state.bin", "tpm", "run", "overlay").forEach { File(folder, it).deleteRecursively() }
        engine.newVariables(File(folder, "vars.fd"))

        val edition = openIso(c).use { source ->
            val editions = tool(source).probe(source.name)
            editions.firstOrNull { it.edition == c.edition } ?: editions.first()
        }
        update { it.copy(windowsName = edition.name) }

        val overlay = File(folder, "overlay")
        val settings = if (c.fewerApps) engine.asset("guest/fewer-apps.txt") else ""
        GuestFiles.write(overlay, guestSetup(c, edition), engine.asset("guest/unattend.xml"), settings) { engine.copyAssets("guest/files", it) }
        try {
            openIso(c).use { source ->
                tool(source).apply(
                    source.name, edition.index, File(folder, "disk.raw"), c.diskGb.toLong() shl 30, engine.bootStore, overlay, File(folder, "temp"),
                ) { phase, progress -> mutableState.value = PcState.Preparing(phase, progress) }
            }
        } finally {
            overlay.deleteRecursively()
            File(folder, "temp").deleteRecursively()
        }
    }

    private fun guestSetup(c: PcConfig, edition: WindowsEdition) = GuestSetup(
        user = c.user,
        password = c.password,
        computer = GuestFiles.computerName(c.user),
        timeZone = runCatching { TimeZone.getWindowsID(java.util.TimeZone.getDefault().id) }.getOrNull() ?: "UTC",
        region = Locale.getDefault().let { if (it.language.isNotEmpty() && it.country.length == 2) "${it.language}-${it.country}" else "en-US" },
        uiLanguage = edition.language.ifEmpty { "en-US" },
    )

    private suspend fun CoroutineScope.firstStart() {
        boot(resume = false)
        while (isActive && machine != null && state.value !is PcState.Running) {
            machine?.let { vm -> mutableState.update { if (it is PcState.Running) it else PcState.FirstStart(vm.seconds) } }
            delay(1000)
        }
    }

    /** The ISO file under a name that the preparing program can read. */
    private class IsoSource(val name: String, val fd: ParcelFileDescriptor?) : AutoCloseable {
        override fun close() { fd?.close() }
    }

    private fun openIso(c: PcConfig): IsoSource {
        val uri = c.isoUri ?: return IsoSource(iso.path, null)
        val fd = try {
            context.contentResolver.openFileDescriptor(Uri.parse(uri), "r")
        } catch (e: Exception) {
            throw IOException("The ISO file cannot be opened any more. Choose it again.", e)
        }
        return IsoSource("-", fd ?: throw IOException("The ISO file cannot be opened"))
    }

    private fun tool(source: IsoSource) = Deployer { arguments ->
        if (source.fd == null) engine.start("deploy", arguments, folder)
        else synchronized(FileDescriptor.`in`) {
            // The program reads the image from its standard input, which it inherits from us.
            Os.dup2(source.fd.fileDescriptor, 0)
            engine.start("deploy", arguments, folder) { redirectInput(ProcessBuilder.Redirect.INHERIT) }
        }
    }.also { deployer = it }

    /** Stops setting up. What was downloaded so far is kept. */
    fun pauseSetup() {
        update { it.copy(paused = true) }
        SetupKeeper.watch(context, false)
        job?.cancel()
        deployer?.cancel()
        val running = machine
        if (running != null) running.kill() else mutableState.value = PcState.SetupStopped(null)
    }

    private fun explain(e: Exception): String = when {
        e is DeployError -> when (e.code) {
            "not_windows" -> "This file is not a Windows 11 installation image."
            "damaged", "truncated" -> "The Windows image is damaged or incomplete. Delete this PC and get Windows again."
            "no_space", "disk_small" -> "There is not enough free storage on the phone. Free some space and try again."
            else -> "Windows could not be put onto the PC's disk: ${e.message}"
        }
        phone.freeBytes < 1 * Phone.GB -> "There is not enough free storage on the phone. Free some space and try again."
        else -> e.message ?: e.javaClass.simpleName
    }

    // ---- Using the PC ----

    private fun boot(resume: Boolean) {
        val c = config.value!!
        val vm = VirtualMachine(
            engine, folder,
            VmSpec(c.ramMb, c.cores, c.width, c.height, c.network, phone.kvm, resume),
            PhoneDrive(
                "/phone",
                root = { if (config.value?.sharePhone == true && phone.canUseFiles) phone.storage else null },
                extra = { if (config.value?.sharePhone == true && phone.canUseFiles) phone.otherStorage() else emptyMap() },
            ),
            onReady = ::windowsIsReady,
            onEnd = ::ended,
        )
        vm.start()
        machine = vm
    }

    /** Windows reports this from the desktop of its first start. */
    private fun windowsIsReady() {
        if (config.value?.stage != Stage.FIRST_START) return
        update { it.copy(stage = Stage.READY, password = "", link = null, isoUri = null) }
        iso.delete()
        SetupKeeper.watch(context, false)
        mutableState.value = PcState.Running
        savePicture()
    }

    fun start() {
        val off = state.value as? PcState.Off ?: return
        mutableState.value = PcState.Starting(off.suspended)
        PcService.start(context)
        job = scope.launch {
            try {
                try {
                    boot(off.suspended)
                } catch (e: Exception) {
                    if (!off.suspended) throw e
                    // The disk is intact; only the open programs are lost.
                    Log.w("Verdland", "could not continue", e)
                    File(folder, VmCommand.STATE).delete()
                    mutableState.value = PcState.Starting(false)
                    notice.value = "The suspended PC could not be continued, so Windows starts again. Your files are safe."
                    boot(false)
                }
                mutableState.value = PcState.Running
            } catch (e: Exception) {
                Log.w("Verdland", "start failed", e)
                machine = null
                notice.value = "The PC could not start: ${e.message}"
                mutableState.value = off()
            }
        }
    }

    private fun ended(end: VmEnd) {
        machine = null
        val c = config.value ?: return
        if (c.stage != Stage.READY) {
            mutableState.value = PcState.SetupStopped((end as? VmEnd.Crashed)?.reason)
            return
        }
        if (end is VmEnd.Crashed) notice.value = end.reason
        mutableState.value = off()
    }

    /** [quietly]: nobody asked for it, so a lack of storage is no news. */
    fun suspend(quietly: Boolean = false) {
        val vm = machine ?: return
        if (state.value !is PcState.Running) return
        val needed = (config.value!!.ramMb.toLong() shl 20)
        if (phone.freeBytes < needed) {
            if (!quietly) notice.value = "Suspending needs up to ${needed / Phone.GB + 1} GB of free storage. Shut the PC down instead."
            return
        }
        mutableState.value = PcState.Suspending(0f)
        scope.launch {
            try {
                savePicture()
                vm.saveAndStop { mutableState.value = PcState.Suspending(it) }
            } catch (e: IOException) {
                notice.value = e.message
                if (machine != null) mutableState.value = PcState.Running
            }
        }
    }

    /** Forgets the open programs of a suspended PC; its disk stays as it is. */
    fun discardSuspended() {
        if (state.value !is PcState.Off) return
        File(folder, VmCommand.STATE).delete()
        mutableState.value = off()
    }

    fun shutDown() {
        val vm = machine ?: return
        if (state.value !is PcState.Running) return
        mutableState.value = PcState.ShuttingDown
        scope.launch {
            savePicture()
            runCatching { vm.pressPower() }
        }
    }

    /** Windows did not react to the power button, or the user cannot wait. */
    fun forceOff() { machine?.kill() }

    fun restart() { machine?.let { vm -> scope.launch { runCatching { vm.restart() } } } }

    fun networkChanged() { scope.launch { machine?.refreshNameServers() } }

    fun savePicture() {
        if (machine?.screenshot(picture) == true) pictureVersion.value++
    }

    fun savePictureLater() { scope.launch { savePicture() } }

    /** Bytes that the PC really takes on the phone; its disk file has large empty parts. */
    fun usedBytes(): Long = listOf(folder, iso, Downloader.part(iso)).sumOf { top ->
        top.walkBottomUp().filter { it.isFile }.sumOf { f -> runCatching { Os.stat(f.path).st_blocks * 512 }.getOrDefault(0L) }
    }

    fun delete() {
        job?.cancel()
        deployer?.cancel()
        machine?.kill()
        scope.launch {
            repeat(50) { if (machine != null) delay(100) }
            folder.deleteRecursively()
            iso.delete()
            Downloader.discard(iso)
            SetupKeeper.watch(context, false)
            mutableConfig.value = null
            mutableState.value = PcState.None
        }
    }
}
