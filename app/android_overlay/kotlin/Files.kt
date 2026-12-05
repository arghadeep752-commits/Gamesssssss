package app.cloudpc

import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest

/**
 * File helpers that never follow symbolic links. The PC filesystem contains
 * absolute links such as "Phone Storage -> /sdcard"; following them from the
 * Android side would touch the phone's real files.
 */
object Files {
    fun lstatMode(path: String): Int? = try {
        Os.lstat(path).st_mode
    } catch (e: ErrnoException) {
        null
    }

    fun isLink(mode: Int) = OsConstants.S_ISLNK(mode)
    fun isDir(mode: Int) = OsConstants.S_ISDIR(mode)

    /** Removes [path] (file, link or directory tree) without following links. */
    fun deleteTree(path: String) {
        val mode = lstatMode(path) ?: return
        if (isDir(mode) && !isLink(mode)) {
            try { Os.chmod(path, 0b111_000_000) } catch (_: ErrnoException) { }
            val children = File(path).list() ?: emptyArray()
            for (name in children) deleteTree("$path/$name")
            try { Os.remove(path) } catch (_: ErrnoException) { }
        } else {
            try { Os.remove(path) } catch (_: ErrnoException) { }
        }
    }

    /** Writes [text] to [path], replacing a link or file that is already there. */
    fun writeText(path: String, text: String) {
        val mode = lstatMode(path)
        if (mode != null && (isLink(mode) || !isDir(mode))) {
            try { Os.remove(path) } catch (_: ErrnoException) { }
        }
        File(path).parentFile?.mkdirs()
        File(path).writeText(text)
    }

    fun sha256(file: File): String {
        val md = MessageDigest.getInstance("SHA-256")
        FileInputStream(file).use { input ->
            val buf = ByteArray(1 shl 20)
            while (true) {
                val n = input.read(buf)
                if (n < 0) break
                md.update(buf, 0, n)
            }
        }
        return md.digest().joinToString("") { "%02x".format(it) }
    }
}
