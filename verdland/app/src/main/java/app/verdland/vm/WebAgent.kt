package app.verdland.vm

import android.content.Context
import android.webkit.WebSettings

/** The download uses the same browser identity as the page that gave out the link. */
object WebAgent {
    fun get(context: Context): String =
        runCatching { WebSettings.getDefaultUserAgent(context) }.getOrDefault("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36")
}
