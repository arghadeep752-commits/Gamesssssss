package app.verdland.core

import java.io.File
import java.io.IOException
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL

/** The link no longer works. Microsoft's links are valid for 24 hours. */
class LinkExpired : IOException("The download link has expired")

/** The phone cannot store more of the file. */
class StorageProblem(cause: IOException) : IOException(cause.message, cause)

/**
 * Downloads one large file over any connection, however weak: it waits and tries again for as long as it takes, and
 * picks up where it stopped, also after the app was closed.
 * @param usable whether the phone has a connection that may be used right now
 */
class Downloader(
    private val url: String, private val target: File, private val userAgent: String, private val usable: () -> Boolean = { true },
    private val second: Long = 1000, // milliseconds; shorter in tests
) {
    private val part = part(target)
    private val info = File(part.path + ".info")

    /**
     * @param onWaiting called about once a second while nothing can be downloaded
     * @param onProgress called about twice a second with the bytes so far and the full size
     */
    fun run(isCancelled: () -> Boolean, onWaiting: () -> Unit = {}, onProgress: (done: Long, total: Long) -> Unit) {
        if (target.exists()) return
        var failures = 0
        while (!isCancelled()) {
            if (!usable()) {
                onWaiting()
                Thread.sleep(second)
                failures = 0
                continue
            }
            val before = part.length()
            try {
                if (attempt(isCancelled, onProgress)) return
            } catch (e: LinkExpired) {
                throw e
            } catch (e: StorageProblem) {
                throw e
            } catch (e: IOException) {
                failures = if (part.length() > before) 1 else failures + 1
                for (i in 1..minOf(1 shl minOf(failures - 1, 5), 30)) {
                    if (isCancelled() || !usable()) break
                    if (failures > 1) onWaiting()
                    Thread.sleep(second)
                }
            }
        }
    }

    private fun attempt(isCancelled: () -> Boolean, onProgress: (Long, Long) -> Unit): Boolean {
        val from = part.length()
        val c = URL(url).openConnection() as HttpURLConnection
        try {
            c.connectTimeout = 20_000
            c.readTimeout = 30_000
            c.setRequestProperty("User-Agent", userAgent)
            c.setRequestProperty("Accept-Encoding", "identity")
            if (from > 0) c.setRequestProperty("Range", "bytes=$from-")
            val code = c.responseCode
            val total = when (code) {
                200 -> c.contentLengthLong
                206 -> c.getHeaderField("Content-Range")?.substringAfterLast('/')?.toLongOrNull() ?: -1
                416 -> c.getHeaderField("Content-Range")?.substringAfterLast('/')?.toLongOrNull() ?: -1
                401, 403, 404, 410 -> throw LinkExpired()
                else -> throw IOException("the server answered $code")
            }
            if (total <= 0) throw IOException("the server did not say how large the file is")
            // A new link must lead to the very same file, or its parts do not fit together.
            val version = "$total ${c.getHeaderField("ETag").orEmpty()}"
            val changed = from > 0 && (if (info.exists()) info.readText() != version else code == 416 && from != total)
            if (changed || from > total) { part.delete(); info.delete(); throw IOException("the file on the server has changed") }
            if (code == 416) return finish()
            store { info.writeText(version) }
            RandomAccessFile(part, "rw").use { out ->
                var done = if (code == 206) from else 0
                out.setLength(done)
                out.seek(done)
                val buf = ByteArray(1 shl 18)
                var told = 0L
                c.inputStream.use { input ->
                    while (!isCancelled()) {
                        val n = input.read(buf)
                        if (n < 0) break
                        store { out.write(buf, 0, n) }
                        done += n
                        val now = System.nanoTime()
                        if (now - told > 500_000_000) { told = now; onProgress(done, total) }
                    }
                }
                onProgress(done, total)
                if (isCancelled()) return false
                if (done != total) throw IOException("the connection was interrupted")
            }
            return finish()
        } finally {
            c.disconnect()
        }
    }

    private fun <T> store(write: () -> T): T = try { write() } catch (e: IOException) { throw StorageProblem(e) }

    private fun finish(): Boolean {
        if (!part.renameTo(target)) throw StorageProblem(IOException("could not store the download"))
        info.delete()
        return true
    }

    companion object {
        /** What has been downloaded of [target] so far. */
        fun part(target: File) = File(target.path + ".part")

        fun discard(target: File) { part(target).let { it.delete(); File(it.path + ".info").delete() } }
    }
}
