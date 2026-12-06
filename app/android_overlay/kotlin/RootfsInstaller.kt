package app.cloudpc

import android.system.ErrnoException
import android.system.Os
import com.github.luben.zstd.ZstdInputStream
import java.io.BufferedInputStream
import java.io.EOFException
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.FilterInputStream
import java.io.IOException
import java.io.InputStream
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Unpacks the PC system (.tar.zst made by `docker export`) into a directory.
 * A small tar reader handles ustar, GNU long names and PAX headers; files,
 * directories, symbolic links and hard links (copied) are created natively,
 * so installing does not need proot or busybox. [overlay] unpacks a small
 * archive over an installed system (used for files shipped inside the app).
 */
class RootfsInstaller(
    private val archive: File?,
    private val dest: File,
    private val cancel: AtomicBoolean,
    private val onProgress: (bytesRead: Long, total: Long, entries: Int) -> Unit,
) {
    private class CountingStream(input: InputStream) : FilterInputStream(input) {
        @Volatile var count = 0L
        override fun read(): Int = super.read().also { if (it >= 0) count++ }
        override fun read(b: ByteArray, off: Int, len: Int): Int =
            super.read(b, off, len).also { if (it > 0) count += it }
        override fun skip(n: Long): Long = super.skip(n).also { count += it }
    }

    private data class Header(
        val name: String,
        val mode: Int,
        val size: Long,
        val mtime: Long,
        val type: Char,
        val link: String,
    )

    private val buffer = ByteArray(256 * 1024)
    private val dirModes = ArrayList<Pair<String, Int>>()
    private var destCanonical = ""
    var entries = 0
        private set

    fun run() {
        val source = archive ?: throw IOException("No archive to install")
        val partial = File(dest.parentFile, dest.name + ".partial")
        Files.deleteTree(partial.absolutePath)
        if (!partial.mkdirs()) throw IOException("Cannot create ${partial.absolutePath}")
        destCanonical = partial.canonicalPath

        val total = source.length()
        val counting = CountingStream(FileInputStream(source))
        var lastReport = 0L
        ZstdInputStream(BufferedInputStream(counting, 1 shl 20)).use { zstd ->
            unpack(BufferedInputStream(zstd, 1 shl 20), partial.absolutePath) {
                val now = System.currentTimeMillis()
                if (now - lastReport > 200) {
                    lastReport = now
                    onProgress(counting.count, total, entries)
                }
            }
        }
        applyDirModes()
        onProgress(total, total, entries)
        Files.writeText("${partial.absolutePath}/.cloudpc-installed", "installed ${System.currentTimeMillis()}\n")
        Files.deleteTree(dest.absolutePath)
        if (!partial.renameTo(dest)) throw IOException("Cannot move the installed system into place")
    }

    /** Unpacks a small .tar.zst over the existing tree in [dest], replacing files in place. */
    fun overlay(stream: InputStream) {
        if (!dest.isDirectory) throw IOException("${dest.absolutePath} is not installed")
        destCanonical = dest.canonicalPath
        ZstdInputStream(BufferedInputStream(stream, 1 shl 16)).use { zstd ->
            unpack(BufferedInputStream(zstd, 1 shl 16), dest.absolutePath) { }
        }
        applyDirModes()
    }

    private fun unpack(input: InputStream, root: String, afterEntry: () -> Unit) {
        var longName: String? = null
        var longLink: String? = null
        var pax: Map<String, String> = emptyMap()
        val block = ByteArray(512)
        while (true) {
            if (cancel.get()) throw InterruptedException("cancelled")
            if (!readFully(input, block)) break
            if (block.all { it.toInt() == 0 }) break // end of archive
            val raw = parseHeader(block)
            when (raw.type) {
                'x' -> { pax = parsePax(readData(input, raw.size)); continue }
                'g' -> { readData(input, raw.size); continue }
                'L' -> { longName = String(readData(input, raw.size)).trimEnd('\u0000'); continue }
                'K' -> { longLink = String(readData(input, raw.size)).trimEnd('\u0000'); continue }
            }
            val h = raw.copy(
                name = pax["path"] ?: longName ?: raw.name,
                link = pax["linkpath"] ?: longLink ?: raw.link,
                size = pax["size"]?.toLongOrNull() ?: raw.size,
            )
            pax = emptyMap(); longName = null; longLink = null
            extract(input, h, root)
            entries++
            afterEntry()
        }
    }

    // Directory permissions last, so read-only directories could be filled.
    private fun applyDirModes() {
        for ((path, mode) in dirModes.asReversed()) {
            try { Os.chmod(path, (mode and 0x1ff) or 0b111_000_000) } catch (_: ErrnoException) { }
        }
        dirModes.clear()
    }

    private fun clean(name: String): String? {
        var n = name.trim('\u0000')
        while (n.startsWith("./")) n = n.substring(2)
        n = n.trimStart('/').trimEnd('/')
        if (n.isEmpty() || n == ".") return null
        if (n.split('/').any { it == ".." }) return null
        return n
    }

    private fun extract(input: InputStream, h: Header, root: String) {
        val name = clean(h.name)
        if (name == null) { skipData(input, h.size); return }
        val path = "$root/$name"
        val parent = path.substringBeforeLast('/')
        if (!insideRoot(parent)) { skipData(input, h.size); return }

        when (h.type) {
            '5' -> {
                val mode = Files.lstatMode(path)
                if (mode != null && !Files.isDir(mode)) Files.deleteTree(path)
                File(path).mkdirs()
                dirModes.add(path to h.mode)
                skipData(input, h.size)
            }
            '2' -> {
                File(parent).mkdirs()
                removeExisting(path)
                try { Os.symlink(h.link, path) } catch (e: ErrnoException) {
                    throw IOException("symlink $name -> ${h.link}: ${e.message}")
                }
                skipData(input, h.size)
            }
            '1' -> {
                val target = clean(h.link)
                File(parent).mkdirs()
                removeExisting(path)
                if (target != null) {
                    val src = File("$root/$target")
                    if (src.isFile) {
                        src.copyTo(File(path), overwrite = true)
                        try { Os.chmod(path, Os.stat(src.path).st_mode and 0xfff) } catch (_: ErrnoException) { }
                    }
                }
                skipData(input, h.size)
            }
            '0', '\u0000', '7' -> {
                File(parent).mkdirs()
                removeExisting(path)
                FileOutputStream(path).use { out ->
                    var left = h.size
                    while (left > 0) {
                        val n = input.read(buffer, 0, minOf(buffer.size.toLong(), left).toInt())
                        if (n < 0) throw EOFException("archive ended inside $name")
                        out.write(buffer, 0, n)
                        left -= n
                    }
                }
                skipPadding(input, h.size)
                try { Os.chmod(path, (h.mode and 0x1ff) or 0b110_000_000) } catch (_: ErrnoException) { }
                if (h.mtime > 0) File(path).setLastModified(h.mtime * 1000)
            }
            else -> skipData(input, h.size) // devices, fifos: provided by proot binds
        }
    }

    private fun insideRoot(dir: String): Boolean {
        // Only resolve when a link might be involved; plain paths are cheap to check.
        return try {
            val canonical = File(dir).canonicalPath
            canonical == destCanonical || canonical.startsWith("$destCanonical/")
        } catch (e: IOException) {
            false
        }
    }

    private fun removeExisting(path: String) {
        val mode = Files.lstatMode(path) ?: return
        if (Files.isDir(mode) && !Files.isLink(mode)) Files.deleteTree(path)
        else try { Os.remove(path) } catch (_: ErrnoException) { }
    }

    private fun parseHeader(b: ByteArray): Header {
        val name = cstr(b, 0, 100)
        val prefix = if (String(b, 257, 5) == "ustar") cstr(b, 345, 155) else ""
        return Header(
            name = if (prefix.isNotEmpty()) "$prefix/$name" else name,
            mode = octal(b, 100, 8).toInt(),
            size = number(b, 124, 12),
            mtime = number(b, 136, 12),
            type = b[156].toInt().toChar(),
            link = cstr(b, 157, 100),
        )
    }

    private fun cstr(b: ByteArray, off: Int, len: Int): String {
        var end = off
        while (end < off + len && b[end].toInt() != 0) end++
        return String(b, off, end - off, Charsets.UTF_8)
    }

    private fun octal(b: ByteArray, off: Int, len: Int): Long {
        var v = 0L
        for (i in off until off + len) {
            val c = b[i].toInt()
            if (c == 0 || c == ' '.code) { if (v > 0) break else continue }
            if (c < '0'.code || c > '7'.code) break
            v = v * 8 + (c - '0'.code)
        }
        return v
    }

    private fun number(b: ByteArray, off: Int, len: Int): Long {
        if (b[off].toInt() and 0x80 != 0) { // GNU base-256
            var v = (b[off].toLong() and 0x7f)
            for (i in off + 1 until off + len) v = (v shl 8) or (b[i].toLong() and 0xff)
            return v
        }
        return octal(b, off, len)
    }

    private fun parsePax(data: ByteArray): Map<String, String> {
        val out = HashMap<String, String>()
        var pos = 0
        while (pos < data.size) {
            val space = indexOf(data, ' '.code.toByte(), pos)
            if (space < 0) break
            val len = String(data, pos, space - pos).trim().toIntOrNull() ?: break
            if (len <= 0 || pos + len > data.size) break
            val record = String(data, space + 1, pos + len - space - 2, Charsets.UTF_8)
            val eq = record.indexOf('=')
            if (eq > 0) out[record.substring(0, eq)] = record.substring(eq + 1)
            pos += len
        }
        return out
    }

    private fun indexOf(data: ByteArray, value: Byte, from: Int): Int {
        for (i in from until data.size) if (data[i] == value) return i
        return -1
    }

    private fun readFully(input: InputStream, b: ByteArray): Boolean {
        var off = 0
        while (off < b.size) {
            val n = input.read(b, off, b.size - off)
            if (n < 0) { if (off == 0) return false; throw EOFException("truncated archive") }
            off += n
        }
        return true
    }

    private fun readData(input: InputStream, size: Long): ByteArray {
        if (size > 16L * 1024 * 1024) throw IOException("header data too large")
        val data = ByteArray(size.toInt())
        if (size > 0 && !readFully(input, data)) throw EOFException("truncated archive")
        skipPadding(input, size)
        return data
    }

    private fun skipData(input: InputStream, size: Long) {
        skipExactly(input, size)
        skipPadding(input, size)
    }

    private fun skipPadding(input: InputStream, size: Long) {
        val pad = (512 - (size % 512)) % 512
        skipExactly(input, pad)
    }

    private fun skipExactly(input: InputStream, n: Long) {
        var left = n
        while (left > 0) {
            val r = input.read(buffer, 0, minOf(buffer.size.toLong(), left).toInt())
            if (r < 0) throw EOFException("truncated archive")
            left -= r
        }
    }
}
