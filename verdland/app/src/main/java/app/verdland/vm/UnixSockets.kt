package app.verdland.vm

import android.net.LocalServerSocket
import android.net.LocalSocket
import android.net.LocalSocketAddress
import android.system.Os
import android.system.OsConstants
import app.verdland.core.Connection
import app.verdland.core.Listener
import java.io.File
import java.io.IOException

/** Sockets that are files in the app's private folder, so no other app can reach them. */
object UnixSockets {
    fun connect(file: File): Connection {
        val s = LocalSocket()
        s.connect(LocalSocketAddress(file.path, LocalSocketAddress.Namespace.FILESYSTEM))
        return wrap(s)
    }

    fun listen(file: File): Listener {
        file.delete()
        val bound = LocalSocket()
        bound.bind(LocalSocketAddress(file.path, LocalSocketAddress.Namespace.FILESYSTEM))
        val server = LocalServerSocket(bound.fileDescriptor)
        return object : Listener {
            @Volatile private var open = true

            override fun accept(): Connection? {
                while (open) {
                    try {
                        return wrap(server.accept())
                    } catch (_: IOException) {
                        if (open) Thread.sleep(50)
                    }
                }
                return null
            }

            override fun close() {
                open = false
                // Closing alone does not wake a thread that waits in accept().
                runCatching { Os.shutdown(bound.fileDescriptor, OsConstants.SHUT_RDWR) }
                runCatching { bound.close() }
                file.delete()
            }
        }
    }

    private fun wrap(s: LocalSocket) = Connection(s.inputStream, s.outputStream) {
        runCatching { s.shutdownInput() }
        runCatching { s.shutdownOutput() }
        s.close()
    }
}
