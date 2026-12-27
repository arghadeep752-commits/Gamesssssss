package com.arghadeep.taar

import android.content.Context
import java.io.File
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/** Settings of the app and the secret that belongs to this phone. */
class Store(private val context: Context) {
    private val prefs = context.getSharedPreferences("taar", Context.MODE_PRIVATE)

    /** Known only to this phone. The link for Claude contains a hash of it, never the secret itself. */
    val secret: String
        @Synchronized get() = prefs.getString("secret", null) ?: newSecret()

    @Synchronized
    fun newSecret(): String {
        val value = B64.encodeToString(ByteArray(32).also { SecureRandom().nextBytes(it) })
        prefs.edit().putString("secret", value).putBoolean("claude_seen", false).commit()
        return value
    }

    val link: String
        get() = BuildConfig.RELAY + "/c/" +
            B64.encodeToString(MessageDigest.getInstance("SHA-256").digest("taar-connector:$secret".toByteArray())) + "/mcp" + REGION

    /** Claude's page for a new connector, with everything filled in. */
    val connectPage: String
        get() = "https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Taar&connectorUrl=" + URLEncoder.encode(link, "UTF-8")

    var claudeSeen: Boolean
        get() = prefs.getBoolean("claude_seen", false)
        set(value) = prefs.edit().putBoolean("claude_seen", value).apply()

    /** Ask on the screen before anything is flashed, erased or unlocked. */
    var askFirst: Boolean
        get() = prefs.getBoolean("ask_first", true)
        set(value) = prefs.edit().putBoolean("ask_first", value).apply()

    /** True when the command [id] was never received before. Written down at once, so that nothing runs twice. */
    @Synchronized
    fun firstTime(id: String): Boolean {
        val known = prefs.getString("commands", "").orEmpty().split(' ')
        if (id in known) return false
        prefs.edit().putString("commands", (known.takeLast(39) + id).joinToString(" ").trim()).commit()
        return true
    }

    val keyFile: File get() = File(context.filesDir, "adbkey")

    /** Downloads and backups. Outside of the private folder, because system images are large. */
    val files: File get() = (context.getExternalFilesDir("files") ?: File(context.filesDir, "files")).apply { mkdirs() }

    fun saved(name: String): File? = File(files, safeName(name)).takeIf { it.isFile && !it.name.endsWith(PART) }

    companion object {
        /** The relay talks to its database many times per command, so it should run next to it. */
        const val REGION = "?forceFunctionRegion=ap-south-1"
        const val PART = ".part"
        private val B64 = Base64.getUrlEncoder().withoutPadding()

        /** A plain file name, so that nothing can be written outside of the folder. */
        fun safeName(name: String): String =
            name.substringAfterLast('/').substringAfterLast('\\').replace(Regex("[^\\p{L}\\p{N}._()+ -]"), "_").trim('.', ' ').takeLast(120).ifEmpty { "file" }
    }
}
