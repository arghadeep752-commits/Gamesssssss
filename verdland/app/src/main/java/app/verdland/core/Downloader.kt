package app.verdland.core

import java.io.File
import java.io.IOException
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL

/** The link no longer works. Microsoft's links are valid for 24 hours. */
class LinkExpired : IOException("The download link has expired")

/** Downloads one large file and picks up where it stopped, also after the app was closed. */
class Downloader(private val url: String, private val target: File, private val userAgent: String) {
    private val part = File(target.path + ".part")

    /** @param onProgress called about twice a second with the bytes so far and the full size */
    fun run(isCancelled: () -> Boolean, onProgress: (done: Long, total: Long) -> Unit) {
        if (target.exists()) return
        var failures = 0
        while (true) {
            val before = part.length()
            try {
                if (attempt(isCancelled, onProgress)) return
            } catch (e: LinkExpired) {
                throw e
            } catch (e: IOException) {
                if (isCancelled()) return
                failures = if (part.length() > before) 1 else failures + 1
                if (failures >= 8) throw e
                repeat(minOf(failures * 2, 10) * 2) { if (!isCancelled()) Thread.sleep(500) }
            }
            if (isCancelled()) return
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
            if (code == 416) {
                if (from != total) { part.delete(); throw IOException("the file on the server has changed") }
                return finish()
            }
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
                        out.write(buf, 0, n)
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

    private fun finish(): Boolean {
        if (!part.renameTo(target)) throw IOException("could not store the download")
        return true
    }
}
