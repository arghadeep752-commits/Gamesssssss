package app.verdland.vm

import android.Manifest
import android.app.ActivityManager
import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.os.Environment
import android.os.storage.StorageManager
import java.io.File

/** What this phone can do for a PC. */
class Phone(private val context: Context) {
    val ramMb: Int = ActivityManager.MemoryInfo().let {
        context.getSystemService(ActivityManager::class.java).getMemoryInfo(it)
        (it.totalMem shr 20).toInt()
    }
    val cores = Runtime.getRuntime().availableProcessors()
    val is64Bit = "arm64-v8a" in Build.SUPPORTED_ABIS

    /** The phone lets apps use its processor's virtualisation. */
    val kvm get() = File("/dev/kvm").let { it.canRead() && it.canWrite() }

    /** The connection that the phone uses right now. */
    val connection: Connection
        get() = context.getSystemService(ConnectivityManager::class.java).run { getNetworkCapabilities(activeNetwork) }.let {
            when {
                it?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) != true -> Connection.NONE
                it.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED) -> Connection.FREE
                else -> Connection.METERED
            }
        }

    enum class Connection { NONE, METERED, FREE }

    val freeBytes get() = context.filesDir.usableSpace
    val totalBytes get() = context.filesDir.totalSpace

    /** Memory as it is printed on the box: the system reports a little less. */
    val ramGb = listOf(2, 3, 4, 6, 8, 12, 16, 18, 20, 24, 32).firstOrNull { ramMb <= it * 1024 } ?: (ramMb / 1024)

    val recommendedRamMb = when {
        ramGb <= 4 -> 2048
        ramGb <= 6 -> 2560
        ramGb <= 8 -> 3584
        ramGb <= 12 -> 5120
        else -> 6144
    }
    val maxRamMb = (ramMb * 3 / 4 / 256 * 256).coerceIn(2048, 16384)
    val recommendedCores = (cores - 2).coerceIn(2, 4)
    val maxCores = cores.coerceIn(2, 8)

    /** The size of a PC screen, [height] pixels high, that fills this phone in landscape. */
    fun screenFor(height: Int): Pair<Int, Int> {
        val m = context.resources.displayMetrics
        val long = maxOf(m.widthPixels, m.heightPixels)
        val short = minOf(m.widthPixels, m.heightPixels)
        val ratio = (long.toFloat() / short).coerceIn(4 / 3f, 2.2f)
        return (height * ratio / 8).toInt() * 8 to height
    }

    val canUseFiles: Boolean
        get() = if (Build.VERSION.SDK_INT >= 30) Environment.isExternalStorageManager()
        else context.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED

    val storage: File get() = Environment.getExternalStorageDirectory()

    /** SD cards and USB drives, by the name the phone gives them. */
    fun otherStorage(): Map<String, File> = if (Build.VERSION.SDK_INT < 30) emptyMap() else
        context.getSystemService(StorageManager::class.java).storageVolumes
            .filter { !it.isPrimary && it.state == Environment.MEDIA_MOUNTED }
            .mapNotNull { v -> v.directory?.let { v.getDescription(context).replace(Regex("[\\\\/:*?\"<>|]"), " ").trim() to it } }
            .toMap()

    companion object {
        const val GB = 1_000_000_000L
        /** ISO file, Windows, and room for Windows to settle in. */
        const val NEEDED_BYTES = 30 * GB
        /** The same when the ISO file is already on the phone. */
        const val NEEDED_BYTES_WITH_ISO = 21 * GB
    }
}
