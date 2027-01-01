package com.arghadeep.autopalax

import android.content.Context
import java.io.File
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/** Settings of the app and the secret that belongs to this phone. */
class Store(private val context: Context) {
    private val prefs = context.getSharedPreferences("palax", Context.MODE_PRIVATE)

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
            B64.encodeToString(MessageDigest.getInstance("SHA-256").digest("palax-connector:$secret".toByteArray())) + "/mcp" + REGION

    /** Claude's page for a new connector, with everything filled in. */
    val connectPage: String
        get() = "https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Auto%20Palax&connectorUrl=" + URLEncoder.encode(link, "UTF-8")

    private fun flag(key: String, default: Boolean) = object : kotlin.properties.ReadWriteProperty<Any?, Boolean> {
        override fun getValue(thisRef: Any?, property: kotlin.reflect.KProperty<*>) = prefs.getBoolean(key, default)
        override fun setValue(thisRef: Any?, property: kotlin.reflect.KProperty<*>, value: Boolean) = prefs.edit().putBoolean(key, value).apply()
    }

    var claudeSeen by flag("claude_seen", false)
    var on by flag("on", true)
    var paired by flag("paired", false)
    /** This phone cannot show apps on a second screen, so Claude works on the phone's own screen. */
    var mainOnly by flag("main_only", false)

    var lastPage: String
        get() = prefs.getString("last_page", null) ?: "https://claude.ai/new"
        set(value) = prefs.edit().putString("last_page", value).apply()

    /** True when the command [id] was never received before. Written down at once, so that nothing runs twice. */
    @Synchronized
    fun firstTime(id: String): Boolean {
        val known = prefs.getString("commands", "").orEmpty().split(' ')
        if (id in known) return false
        prefs.edit().putString("commands", (known.takeLast(39) + id).joinToString(" ").trim()).commit()
        return true
    }

    val keyFile: File get() = File(context.filesDir, "adbkey")

    companion object {
        /** The relay talks to its database many times per command, so it should run next to it. */
        const val REGION = "?forceFunctionRegion=ap-south-1"
        private val B64 = Base64.getUrlEncoder().withoutPadding()

        /** A plain file name, so that nothing can be written outside of the folder. */
        fun safeName(name: String): String =
            name.substringAfterLast('/').substringAfterLast('\\').replace(Regex("[^\\p{L}\\p{M}\\p{N}._()+ -]"), "_").trim('.', ' ').takeLast(100).ifEmpty { "file" }
    }
}
