package app.verdland.core

import java.io.File

/** The choices for a new PC that end up inside Windows. */
data class GuestSetup(
    val user: String,
    val password: String,
    val computer: String,
    val timeZone: String,
    val region: String,
    val uiLanguage: String,
)

/** Writes the files that Verdland adds to a fresh copy of Windows. */
object GuestFiles {
    /**
     * @param template the answer file for Windows' own unattended setup
     * @param settings more Windows settings, in the format of registry.txt
     * @param copyTree copies the scripts and drivers from the app into the given folder
     */
    fun write(target: File, setup: GuestSetup, template: String, settings: String = "", copyTree: (File) -> Unit) {
        target.deleteRecursively()
        copyTree(target)
        if (settings.isNotEmpty()) File(target, "Verdland/setup/registry.txt").appendText("\n$settings")
        File(target, "Windows/Panther").mkdirs()
        File(target, "Windows/Panther/unattend.xml").writeText(answerFile(template, setup))
        if (setup.password.isEmpty()) {
            File(target, "Verdland/setup/autologon.reg").writeBytes(
                byteArrayOf(0xff.toByte(), 0xfe.toByte()) + autologon(setup.user).toByteArray(Charsets.UTF_16LE),
            )
        }
    }

    fun answerFile(template: String, s: GuestSetup): String = mapOf(
        "COMPUTER" to s.computer, "TIMEZONE" to s.timeZone, "REGION" to s.region, "UI_LANGUAGE" to s.uiLanguage,
        "KEYBOARD" to "0409:00000409", "USER" to s.user, "PASSWORD" to s.password,
    ).entries.fold(template) { text, (key, value) -> text.replace("{{$key}}", xml(value)) }

    /** Without a password, the PC goes straight to the desktop. */
    private fun autologon(user: String) = listOf(
        "Windows Registry Editor Version 5.00", "",
        "[HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon]",
        "\"AutoAdminLogon\"=\"1\"",
        "\"DefaultUserName\"=\"${user.replace("\\", "\\\\").replace("\"", "\\\"")}\"",
        "\"DefaultPassword\"=\"\"", "",
    ).joinToString("\r\n")

    /** Why Windows would refuse this account name, or null if it is fine. */
    fun userNameProblem(name: String): String? = when {
        name.isBlank() -> "Enter a name"
        name.length > 20 -> "Use 20 letters or fewer"
        name.any { it in "\"/\\[]:;|=,+*?<>@%" || it < ' ' } -> "Use letters, numbers and spaces"
        name.trim('.', ' ') != name -> "Remove the space or dot at the end"
        name.lowercase() in RESERVED -> "Windows keeps this name for itself"
        else -> null
    }

    /** A Windows computer name: up to 15 plain letters, digits and dashes. */
    fun computerName(user: String): String {
        val plain = user.uppercase().filter { it in 'A'..'Z' || it in '0'..'9' }.take(12)
        return if (plain.any { it in 'A'..'Z' }) "$plain-PC" else "VERDLAND-PC"
    }

    private fun xml(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;")

    private val RESERVED = setOf(
        "administrator", "guest", "defaultaccount", "wdagutilityaccount", "system", "network service", "local service",
        "none", "con", "prn", "aux", "nul", "users", "administrators", "everyone",
    )
}
