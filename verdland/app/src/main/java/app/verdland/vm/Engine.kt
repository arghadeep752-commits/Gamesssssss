package app.verdland.vm

import android.content.Context
import android.net.ConnectivityManager
import app.verdland.BuildConfig
import java.io.File
import java.io.RandomAccessFile
import java.net.Inet4Address
import java.util.zip.GZIPInputStream

/** The programs and data files that come with the app. */
class Engine(private val context: Context) {
    private val libraries = File(context.applicationInfo.nativeLibraryDir)
    val folder = File(context.filesDir, "engine")
    val firmware = File(folder, "uefi-code.fd")
    val bootStore = File(folder, "BCD")

    fun program(name: String) = File(libraries, "libverdland_$name.so")
    val present get() = program("vm").exists()

    /** Starts one of the engine's programs in [workDir]. */
    fun start(name: String, arguments: List<String>, workDir: File, configure: ProcessBuilder.() -> Unit = {}): Process =
        ProcessBuilder(listOf(program(name).path) + arguments).directory(workDir).apply {
            environment().apply {
                clear()
                put("LD_LIBRARY_PATH", libraries.path)
                put("HOME", workDir.path)
                put("TMPDIR", context.cacheDir.path)
                put("PATH", "/system/bin")
            }
            configure()
        }.start()

    /** Unpacks the data files after the app was installed or updated. */
    @Synchronized
    fun prepare() {
        val stamp = File(folder, "version")
        val version = "${BuildConfig.VERSION_CODE} ${context.packageManager.getPackageInfo(context.packageName, 0).lastUpdateTime}"
        if (stamp.exists() && stamp.readText() == version) return
        folder.deleteRecursively()
        copyAssets("engine/keymaps", File(folder, "keymaps"))
        context.assets.open("engine/BCD").use { i -> bootStore.outputStream().use { i.copyTo(it) } }
        unpackFlash("engine/uefi-code.gzip", firmware)
        stamp.writeText(version)
    }

    /** A new, empty settings chip: Secure Boot is on, with Microsoft's public keys. */
    fun newVariables(target: File) = unpackFlash("engine/uefi-vars.gzip", target)

    /** The virtual machine has 64 MB flash chips. The rest of each file takes no space. */
    private fun unpackFlash(asset: String, target: File) {
        GZIPInputStream(context.assets.open(asset)).use { i -> target.outputStream().use { i.copyTo(it) } }
        RandomAccessFile(target, "rw").use { it.setLength(64L shl 20) }
    }

    fun copyAssets(path: String, target: File) {
        val children = context.assets.list(path).orEmpty()
        if (children.isEmpty()) {
            context.assets.open(path).use { i -> target.outputStream().use { i.copyTo(it) } }
        } else {
            target.mkdirs()
            children.forEach { copyAssets("$path/$it", File(target, it)) }
        }
    }

    fun asset(path: String) = context.assets.open(path).bufferedReader().use { it.readText() }

    /** Tells the PC's network which name servers the phone uses right now. */
    fun writeNameServers(target: File) {
        val cm = context.getSystemService(ConnectivityManager::class.java)
        val servers = runCatching { cm.getLinkProperties(cm.activeNetwork)?.dnsServers }.getOrNull().orEmpty()
            .filterIsInstance<Inet4Address>().mapNotNull { it.hostAddress }
        // A network that only has IPv6 name servers still reaches the public IPv4 ones.
        val text = (servers + listOf("1.1.1.1", "8.8.8.8")).distinct().take(3).joinToString("") { "nameserver $it\n" }
        if (!target.exists() || target.readText() != text) target.writeText(text)
    }
}
