package app.verdland.core

import java.io.BufferedOutputStream
import java.io.Closeable
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * The PC's screen, keyboard, pointer and sound, over QEMU's VNC socket.
 *
 * Both ends run on the same phone, so pixels travel uncompressed: that costs far
 * less processor time than packing and unpacking them.
 */
class Rfb(private val line: Connection, private val listener: Listener) : Closeable {
    interface Listener {
        /** The screen has a new size. Later updates refer to it. */
        fun onSize(width: Int, height: Int)
        /** [pixels] holds the changed rectangle row by row as 0x00RRGGBB, little endian. Valid only during the call. */
        fun onPixels(x: Int, y: Int, w: Int, h: Int, pixels: ByteBuffer)
        fun onFrame() {}
        fun onSoundStart() {}
        fun onSound(samples: ByteArray, length: Int) {}
        fun onSoundStop() {}
        fun onClosed() {}
    }

    private val input = DataInputStream(line.input.buffered(1 shl 18))
    private val output = DataOutputStream(BufferedOutputStream(line.output, 1 shl 12))
    @Volatile var width = 0; private set
    @Volatile var height = 0; private set
    @Volatile private var scancodes = false
    private var pixels = ByteArray(0)
    private var sound = ByteArray(0)

    /** Reads the screen until the PC stops or [close] is called. */
    fun run() {
        try {
            handshake()
            while (true) message()
        } catch (_: IOException) {
        } finally {
            close()
            listener.onClosed()
        }
    }

    private fun handshake() {
        val version = ByteArray(12).also(input::readFully)
        if (!String(version).startsWith("RFB ")) throw IOException("not a screen server")
        send { write("RFB 003.008\n".toByteArray()) }
        val types = ByteArray(input.readUnsignedByte()).also(input::readFully)
        if (1.toByte() !in types) throw IOException("the screen asks for a password")
        send { writeByte(1) }
        if (input.readInt() != 0) throw IOException("the screen refused the connection")
        send { writeByte(1) }
        width = input.readUnsignedShort()
        height = input.readUnsignedShort()
        skip(16)
        skip(input.readInt())
        listener.onSize(width, height)
        send {
            // 0x00RRGGBB, little endian: how the PC keeps its screen, so nothing is converted there
            writeByte(0); write(ByteArray(3))
            write(byteArrayOf(32, 24, 0, 1)); repeat(3) { writeShort(255) }
            write(byteArrayOf(16, 8, 0, 0, 0, 0))
            val encodings = intArrayOf(RAW, DESKTOP_SIZE, SCANCODES, AUDIO)
            writeByte(2); writeByte(0); writeShort(encodings.size); encodings.forEach(::writeInt)
        }
        request(false)
    }

    private fun message() {
        when (val type = input.readUnsignedByte()) {
            0 -> frame()
            1 -> { input.readUnsignedByte(); input.readUnsignedShort(); skip(input.readUnsignedShort() * 6) }
            2 -> Unit
            3 -> { skip(3); skip(input.readInt()) }
            255 -> audio()
            else -> throw IOException("unknown screen message $type")
        }
    }

    private fun frame() {
        input.readUnsignedByte()
        var full = false
        repeat(input.readUnsignedShort()) {
            val x = input.readUnsignedShort()
            val y = input.readUnsignedShort()
            val w = input.readUnsignedShort()
            val h = input.readUnsignedShort()
            when (val encoding = input.readInt()) {
                RAW -> {
                    val size = w * h * 4
                    if (pixels.size < size) pixels = ByteArray(size)
                    input.readFully(pixels, 0, size)
                    if (x + w <= width && y + h <= height) listener.onPixels(x, y, w, h, ByteBuffer.wrap(pixels, 0, size).order(ByteOrder.LITTLE_ENDIAN))
                }
                DESKTOP_SIZE -> { width = w; height = h; full = true; listener.onSize(w, h) }
                SCANCODES -> scancodes = true
                AUDIO -> send { // 44.1 kHz stereo, 16 bit, then switch it on
                    writeByte(255); writeByte(1); writeShort(2); writeByte(3); writeByte(2); writeInt(SAMPLE_RATE)
                    writeByte(255); writeByte(1); writeShort(0)
                }
                else -> throw IOException("unknown screen encoding $encoding")
            }
        }
        listener.onFrame()
        request(!full)
    }

    private fun audio() {
        if (input.readUnsignedByte() != 1) throw IOException("unknown message from the PC")
        when (input.readUnsignedShort()) {
            0 -> listener.onSoundStop()
            1 -> listener.onSoundStart()
            2 -> {
                val n = input.readInt()
                if (n < 0 || n > 1 shl 24) throw IOException("bad sound block")
                if (sound.size < n) sound = ByteArray(n)
                input.readFully(sound, 0, n)
                listener.onSound(sound, n)
            }
        }
    }

    private fun request(incremental: Boolean) = send {
        writeByte(3); writeByte(if (incremental) 1 else 0)
        writeShort(0); writeShort(0); writeShort(width); writeShort(height)
    }

    /** Presses or releases a key, given as a PC scan code (see [Keys]). */
    fun key(scancode: Int, down: Boolean) = send {
        // The key symbol is only used if the PC ignores scan codes, which QEMU never does.
        writeByte(255); writeByte(0); writeShort(if (down) 1 else 0); writeInt(0); writeInt(scancode)
    }

    /** @param buttons bit 0 left, 1 middle, 2 right, 3 wheel up, 4 wheel down, 5 wheel left, 6 wheel right */
    fun pointer(x: Int, y: Int, buttons: Int) = send {
        writeByte(5); writeByte(buttons)
        writeShort(x.coerceIn(0, maxOf(0, width - 1))); writeShort(y.coerceIn(0, maxOf(0, height - 1)))
    }

    private fun send(write: DataOutputStream.() -> Unit) = synchronized(output) {
        try {
            output.write(); output.flush()
        } catch (_: IOException) {
            close()
        }
    }

    private fun skip(n: Int) {
        var left = n
        while (left > 0) left -= input.skipBytes(left).also { if (it == 0) { input.readByte(); left-- } }
    }

    override fun close() = runCatching { line.close() }.getOrDefault(Unit)

    companion object {
        const val SAMPLE_RATE = 44100
        private const val RAW = 0
        private const val DESKTOP_SIZE = -223
        private const val SCANCODES = -258
        private const val AUDIO = -259
    }
}
