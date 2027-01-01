package app.verdland.core

import java.io.File
import java.net.InetAddress
import java.net.ServerSocket

/**
 * The app's side of the private line, on a computer: for trying a PC without a phone.
 * Usage: LinkServer <port> <folder that stands in for the phone's storage>
 */
object LinkServer {
    @JvmStatic
    fun main(args: Array<String>) {
        val server = ServerSocket(args[0].toInt(), 50, InetAddress.getLoopbackAddress())
        val listener = object : Listener {
            override fun accept() = runCatching { server.accept() }.getOrNull()?.let { c ->
                Connection(c.getInputStream(), c.getOutputStream()) { c.close() }
            }
            override fun close() = server.close()
        }
        val t0 = System.nanoTime()
        GuestLink(listener, PhoneDrive(GuestLink.SHARE, { File(args[1]) }), suspended = true) { println("ready after ${(System.nanoTime() - t0) / 1_000_000_000} s") }
        Thread.currentThread().join()
    }
}
