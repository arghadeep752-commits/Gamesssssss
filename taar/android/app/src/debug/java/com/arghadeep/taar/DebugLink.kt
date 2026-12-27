package com.arghadeep.taar

import android.content.Intent
import com.arghadeep.taar.engine.AdbPipe
import com.arghadeep.taar.engine.FastbootPipe
import java.io.DataInputStream
import java.io.DataOutputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketTimeoutException

/** Only in the test build: connects to adbd over TCP, because an emulator has no USB cable. */
object DebugLink {
    fun handle(intent: Intent?) {
        val cable = Hub.live.value?.cable ?: return
        fun address(key: String) = intent?.getStringExtra(key)?.split(':')?.let { it[0] to it[1].toInt() }
        address("adb")?.let { (host, port) -> cable.connectTest("$host:$port", { TcpPipe(host, port) }, null) }
        address("fastboot")?.let { (host, port) -> cable.connectTest("$host:$port", null) { TcpFastboot(host, port) } }
    }

    private class TcpFastboot(host: String, port: Int) : FastbootPipe {
        private val socket = Socket().apply { connect(InetSocketAddress(host, port), 5000) }
        private val input = DataInputStream(socket.getInputStream().buffered())
        private val output = DataOutputStream(socket.getOutputStream().buffered(1 shl 16))
        init { output.writeBytes("FB01"); output.flush(); input.readFully(ByteArray(4)) }
        override fun write(data: ByteArray, length: Int) { output.writeLong(length.toLong()); output.write(data, 0, length); output.flush() }
        override fun read(timeoutMs: Long): ByteArray { socket.soTimeout = timeoutMs.toInt(); return ByteArray(input.readLong().toInt()).also { input.readFully(it) } }
        override fun close() = socket.close()
    }

    private class TcpPipe(host: String, port: Int) : AdbPipe {
        private val socket = Socket().apply { connect(InetSocketAddress(host, port), 5000); tcpNoDelay = true }
        private val input = DataInputStream(socket.getInputStream().buffered(1 shl 16))
        private val output = socket.getOutputStream().buffered(1 shl 16)

        override fun readHeader(header: ByteArray): Boolean {
            socket.soTimeout = 1000
            val first = try { input.read() } catch (_: SocketTimeoutException) { return false }
            if (first < 0) throw java.io.IOException("closed")
            header[0] = first.toByte()
            socket.soTimeout = 15_000
            input.readFully(header, 1, 23)
            return true
        }
        override fun readData(data: ByteArray, length: Int) = input.readFully(data, 0, length)
        override fun write(header: ByteArray, data: ByteArray, length: Int) = synchronized(output) { output.write(header); output.write(data, 0, length); output.flush() }
        override fun close() = socket.close()
    }
}
