package app.verdland.core

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.PipedInputStream
import java.io.PipedOutputStream
import java.nio.ByteBuffer
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

/** Talks to [Rfb] the way QEMU's VNC server does. */
class RfbTest {
    private val seen = LinkedBlockingQueue<String>()
    private val toApp = PipedOutputStream()
    private val fromApp = PipedInputStream(1 shl 16)
    private val server = DataOutputStream(toApp)
    private val client = DataInputStream(fromApp)
    private val line = Connection(PipedInputStream(toApp, 1 shl 16), PipedOutputStream(fromApp)) { toApp.close() }

    private val rfb = Rfb(line, object : Rfb.Listener {
        override fun onSize(width: Int, height: Int) { seen += "size $width $height" }
        override fun onPixels(x: Int, y: Int, w: Int, h: Int, pixels: ByteBuffer) { seen += "pixels $x $y $w $h ${pixels.remaining()} %06x".format(pixels.getInt(0)) }
        override fun onSoundStart() { seen += "sound on" }
        override fun onSound(samples: ByteArray, length: Int) { seen += "sound $length" }
        override fun onClosed() { seen += "closed" }
    })

    private fun next() = seen.poll(5, TimeUnit.SECONDS)
    private fun take(n: Int) = ByteArray(n).also(client::readFully)

    private fun greet() {
        Thread { rfb.run() }.start()
        server.writeBytes("RFB 003.008\n")
        assertEquals("RFB 003.008\n", String(take(12)))
        server.write(byteArrayOf(1, 1))
        assertEquals(1, take(1)[0].toInt())
        server.writeInt(0)
        assertEquals(1, take(1)[0].toInt())
        server.writeShort(1280); server.writeShort(720)
        server.write(ByteArray(16)); server.writeInt(4); server.writeBytes("QEMU")
        assertEquals("size 1280 720", next())
        take(20) // pixel format
        assertEquals(2, client.readUnsignedByte()); client.readUnsignedByte()
        assertEquals(listOf(0, -223, -258, -259), List(client.readUnsignedShort()) { client.readInt() })
        assertArrayEquals(byteArrayOf(3, 0, 0, 0, 0, 0, 5, 0, 2, 0xd0.toByte()), take(10))
    }

    private fun rectangle(x: Int, y: Int, w: Int, h: Int, encoding: Int) { intArrayOf(x, y, w, h).forEach(server::writeShort); server.writeInt(encoding) }

    @Test fun showsChangesAndNewSizes() {
        greet()
        server.write(byteArrayOf(0, 0)); server.writeShort(1); rectangle(10, 20, 2, 1, 0)
        server.write(byteArrayOf(0x33, 0x22, 0x11, 0, 1, 2, 3, 0))
        assertEquals("pixels 10 20 2 1 8 112233", next())
        assertEquals(1, take(10)[1].toInt()) // asks for the next changes
        server.write(byteArrayOf(0, 0)); server.writeShort(1); rectangle(0, 0, 1920, 1080, -223)
        assertEquals("size 1920 1080", next())
        assertEquals(0, take(10)[1].toInt()) // asks for the whole new screen
        // a rectangle outside of the screen is dropped, and the next message is still understood
        server.write(byteArrayOf(0, 0)); server.writeShort(1); rectangle(1919, 0, 2, 1, 0); server.write(ByteArray(8))
        take(10)
        server.write(byteArrayOf(0, 0)); server.writeShort(1); rectangle(0, 0, 1, 1, 0); server.write(ByteArray(4))
        assertEquals("pixels 0 0 1 1 4 000000", next())
    }

    @Test fun playsSound() {
        greet()
        server.write(byteArrayOf(0, 0)); server.writeShort(1); rectangle(0, 0, 0, 0, -259)
        assertArrayEquals(byteArrayOf(-1, 1, 0, 2, 3, 2, 0, 0, 0xac.toByte(), 0x44, -1, 1, 0, 0), take(14))
        take(10)
        server.write(byteArrayOf(-1, 1, 0, 1))
        server.write(byteArrayOf(-1, 1, 0, 2)); server.writeInt(6); server.write(ByteArray(6))
        assertEquals("sound on", next())
        assertEquals("sound 6", next())
    }

    @Test fun sendsKeysAndPointer() {
        greet()
        rfb.key(0x1e, true)
        assertArrayEquals(byteArrayOf(-1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0x1e), take(12))
        rfb.pointer(5000, -3, 4)
        assertArrayEquals(byteArrayOf(5, 4, 4, 0xff.toByte(), 0, 0), take(6))
    }

    @Test fun endsWhenThePcStops() {
        greet()
        toApp.close()
        assertEquals("closed", next())
        assertTrue(seen.isEmpty())
    }
}
