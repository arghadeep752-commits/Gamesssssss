package app.verdland.vm

import org.json.JSONObject
import java.io.File

/** How far a PC has come. */
enum class Stage { DOWNLOAD, PREPARE, FIRST_START, READY }

/** What the user chose, and where the PC stands. Stored as pc.json in the PC's folder. */
data class PcConfig(
    val stage: Stage = Stage.DOWNLOAD,
    /** Microsoft's download link, or null when the user picked an ISO file. */
    val link: String? = null,
    /** The ISO file that the user picked. */
    val isoUri: String? = null,
    /** Windows' language, as it is called on Microsoft's download page. */
    val language: String? = null,
    /** Windows may also be downloaded over a connection that costs by the gigabyte. */
    val mobileData: Boolean = false,
    /** The user stopped the setup. Otherwise it goes on by itself whenever it can. */
    val paused: Boolean = false,
    /** The user was asked to let the setup run in the background. */
    val askedForBackground: Boolean = false,
    /** "Core" (Home) or "Professional" (Pro). */
    val edition: String = "Core",
    val windowsName: String = "Windows 11",
    val user: String,
    /** Only kept until Windows is set up. */
    val password: String = "",
    val diskGb: Int = 64,
    /** Leave out Microsoft's extra apps, which makes the first start shorter. */
    val fewerApps: Boolean = true,
    val ramMb: Int,
    val cores: Int,
    val width: Int,
    val height: Int,
    val sound: Boolean = true,
    val network: Boolean = true,
    val sharePhone: Boolean = true,
    /** Opening the app opens the PC. */
    val openAtOnce: Boolean = true,
    /** The PC is suspended after so many minutes without its user; 0 keeps it running. */
    val awayMinutes: Int = 2,
) {
    fun save(file: File) {
        val temp = File(file.path + ".tmp")
        temp.writeText(
            JSONObject().put("stage", stage.name).put("link", link).put("isoUri", isoUri).put("language", language)
                .put("mobileData", mobileData).put("paused", paused).put("askedForBackground", askedForBackground).put("edition", edition)
                .put("windowsName", windowsName).put("user", user).put("password", password).put("diskGb", diskGb)
                .put("fewerApps", fewerApps)
                .put("ramMb", ramMb).put("cores", cores).put("width", width).put("height", height)
                .put("sound", sound).put("network", network).put("sharePhone", sharePhone)
                .put("openAtOnce", openAtOnce).put("awayMinutes", awayMinutes).toString(2),
        )
        temp.renameTo(file)
    }

    val title get() = if (user == ME) "My PC" else "$user’s PC"

    companion object {
        /** The user's name in Windows when they do not choose one. */
        const val ME = "Me"

        /** A new PC that suits this phone. */
        fun suitedTo(phone: Phone, user: String = ME): PcConfig {
            val (w, h) = phone.screenFor(720)
            return PcConfig(user = user, ramMb = phone.recommendedRamMb, cores = phone.recommendedCores, width = w, height = h)
        }

        fun load(file: File): PcConfig? = runCatching {
            JSONObject(file.readText()).run {
                PcConfig(
                    stage = Stage.valueOf(getString("stage")),
                    link = optString("link").ifEmpty { null }, isoUri = optString("isoUri").ifEmpty { null },
                    language = optString("language").ifEmpty { null }, mobileData = optBoolean("mobileData"), paused = optBoolean("paused"),
                    askedForBackground = optBoolean("askedForBackground"),
                    edition = getString("edition"), windowsName = getString("windowsName"),
                    user = getString("user"), password = optString("password"),
                    diskGb = getInt("diskGb"), fewerApps = getBoolean("fewerApps"), ramMb = getInt("ramMb"), cores = getInt("cores"),
                    width = getInt("width"), height = getInt("height"),
                    sound = getBoolean("sound"), network = getBoolean("network"), sharePhone = getBoolean("sharePhone"),
                    openAtOnce = optBoolean("openAtOnce", true), awayMinutes = optInt("awayMinutes", 2),
                )
            }
        }.getOrNull()
    }
}
