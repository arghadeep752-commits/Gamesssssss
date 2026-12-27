package com.arghadeep.taar

import android.hardware.usb.UsbConstants
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbDeviceConnection
import android.hardware.usb.UsbEndpoint
import android.hardware.usb.UsbInterface
import android.os.SystemClock
import com.arghadeep.taar.engine.AdbPipe
import com.arghadeep.taar.engine.FastbootPipe
import java.io.IOException

private const val PIECE = 16 * 1024 // More than this in one go fails before Android 9.

internal fun UsbDevice.find(protocol: Int): UsbInterface? = (0 until interfaceCount).map { getInterface(it) }.firstOrNull {
    it.interfaceClass == UsbConstants.USB_CLASS_VENDOR_SPEC && it.interfaceSubclass == 0x42 && it.interfaceProtocol == protocol && it.bulk(UsbConstants.USB_DIR_IN) != null
}

private fun UsbInterface.bulk(direction: Int): UsbEndpoint? =
    (0 until endpointCount).map { getEndpoint(it) }.firstOrNull { it.type == UsbConstants.USB_ENDPOINT_XFER_BULK && it.direction == direction }

/** The two bulk endpoints of one interface. */
private class Bulk(private val usb: UsbDeviceConnection, private val face: UsbInterface) {
    val input = face.bulk(UsbConstants.USB_DIR_IN) ?: throw IOException("The cable connection is incomplete")
    val output = face.bulk(UsbConstants.USB_DIR_OUT) ?: throw IOException("The cable connection is incomplete")
    val packet = maxOf(64, input.maxPacketSize)
    @Volatile var closed = false
    private val writing = Any()

    init {
        if (!usb.claimInterface(face, true)) throw IOException("Another app is using the cable connection")
    }

    fun read(into: ByteArray, length: Int, timeoutMs: Int): Int = if (closed) -1 else usb.bulkTransfer(input, into, length, timeoutMs)

    fun write(data: ByteArray, length: Int, timeoutMs: Int) = synchronized(writing) {
        var at = 0
        while (at < length) {
            if (closed) throw IOException("The cable connection has ended")
            val n = usb.bulkTransfer(output, data, at, minOf(PIECE, length - at), timeoutMs)
            if (n <= 0) throw IOException("The cable does not take data any more")
            at += n
        }
    }

    /** Tells the other side that a transfer is over when its length alone does not show it. */
    fun writeEnd(length: Int) = synchronized(writing) {
        if (length > 0 && length % output.maxPacketSize == 0 && !closed) usb.bulkTransfer(output, ByteArray(0), 0, 2000)
        Unit
    }

    fun close() {
        closed = true
        synchronized(writing) {
            runCatching { usb.releaseInterface(face) }
            runCatching { usb.close() }
        }
    }
}

class UsbAdbPipe(usb: UsbDeviceConnection, face: UsbInterface) : AdbPipe {
    private val bulk = Bulk(usb, face)
    private val buffer = ByteArray(PIECE)
    private val order = Any()
    private var failures = 0

    /** A header always comes in a packet of its own. Asking for one packet means that a timeout cannot lose half of it. */
    override fun readHeader(header: ByteArray): Boolean {
        val started = SystemClock.elapsedRealtime()
        val n = bulk.read(buffer, bulk.packet, 1000)
        if (n < 0) {
            if (bulk.closed) throw IOException("closed")
            // Android reports a pulled cable and a quiet cable in the same way. Only the time differs.
            if (SystemClock.elapsedRealtime() - started < 700) {
                if (++failures >= 5) throw IOException("The cable was pulled out")
                SystemClock.sleep(60)
            } else failures = 0
            return false
        }
        failures = 0
        if (n != 24) return false
        System.arraycopy(buffer, 0, header, 0, 24)
        return true
    }

    override fun readData(data: ByteArray, length: Int) {
        var at = 0
        var empty = 0
        while (at < length) {
            val left = length - at
            // Whole packets only: asking for less than a packet would be an error.
            val want = minOf(PIECE, (left + bulk.packet - 1) / bulk.packet * bulk.packet)
            val n = bulk.read(buffer, want, 15_000)
            if (n < 0 || (n == 0 && ++empty > 3)) throw IOException("The cable connection broke off")
            val use = minOf(n, left)
            System.arraycopy(buffer, 0, data, at, use)
            at += use
        }
    }

    override fun write(header: ByteArray, data: ByteArray, length: Int) = synchronized(order) {
        bulk.write(header, header.size, 30_000)
        bulk.write(data, length, 30_000)
        bulk.writeEnd(length)
    }

    override fun close() = bulk.close()
}

class UsbFastbootPipe(usb: UsbDeviceConnection, face: UsbInterface) : FastbootPipe {
    private val bulk = Bulk(usb, face)
    private val buffer = ByteArray(maxOf(bulk.packet, 1024))

    override fun write(data: ByteArray, length: Int) = bulk.write(data, length, 60_000)

    override fun read(timeoutMs: Long): ByteArray {
        val until = SystemClock.elapsedRealtime() + timeoutMs
        while (true) {
            val left = until - SystemClock.elapsedRealtime()
            if (left <= 0) throw IOException("The bootloader did not answer in time")
            val n = bulk.read(buffer, bulk.packet, left.toInt())
            if (n > 0) return buffer.copyOf(n)
            if (n < 0 && SystemClock.elapsedRealtime() < until - 200) throw IOException("The connection to the bootloader broke off")
        }
    }

    override fun close() = bulk.close()
}
