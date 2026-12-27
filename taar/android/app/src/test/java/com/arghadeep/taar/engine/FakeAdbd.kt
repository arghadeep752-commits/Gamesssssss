package com.arghadeep.taar.engine

import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.io.PipedInputStream
import java.io.PipedOutputStream
import java.math.BigInteger
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.KeyFactory
import java.security.spec.RSAPublicKeySpec
import java.util.Base64
import java.util.concurrent.LinkedBlockingQueue
import javax.crypto.Cipher
import kotlin.concurrent.thread

class StreamPipe(private val input: InputStream, private val output: OutputStream) : AdbPipe {
    private val data = DataInputStream(input)
    override fun readHeader(header: ByteArray): Boolean {
        if (input.available() < 24) { Thread.sleep(1); return false }
        data.readFully(header); return true
    }
    override fun readData(data: ByteArray, length: Int) = this.data.readFully(data, 0, length)
    override fun write(header: ByteArray, data: ByteArray, length: Int) { output.write(header); output.write(data, 0, length); output.flush() }
    override fun close() { output.close() }
}

/** The phone side of ADB, written from the protocol description, with strict checks. */
class FakeAdbd(private val shellV2: Boolean, private val ownMax: Int, private val old: Boolean = false) {
    /** Both sides use the smaller of the two sizes. */
    @Volatile private var maxData = ownMax
    private val toDevice = PipedInputStream(1 shl 20)
    private val fromHost = PipedOutputStream(toDevice)
    private val toHost = PipedInputStream(1 shl 20)
    private val out = PipedOutputStream(toHost)
    val pipe = StreamPipe(toHost, fromHost)
    val files = HashMap<String, ByteArray>()
    var knownKey: String? = null
    var allow = true
    var sideloaded: ByteArray? = null
    var garbage = false
    val rebooted = LinkedBlockingQueue<String>()
    @Volatile var problem: Throwable? = null

    private inner class S(val id: Int, val peer: Int, val service: String) {
        val incoming = LinkedBlockingQueue<ByteArray>()
        val okay = LinkedBlockingQueue<Int>()
        var rest = ByteArray(0)
        fun write(d: ByteArray) { var at = 0; while (at < d.size) { val n = minOf(maxData, d.size - at); send(AdbConnection.WRTE, id, peer, d.copyOfRange(at, at + n)); okay.take(); at += n } }
        fun read(n: Int): ByteArray { while (rest.size < n) rest += incoming.take(); return rest.copyOf(n).also { rest = rest.copyOfRange(n, rest.size) } }
        fun end() = send(AdbConnection.CLSE, id, peer)
    }

    private fun send(c: Int, a0: Int, a1: Int, d: ByteArray = ByteArray(0)) = synchronized(out) {
        out.write(ByteBuffer.allocate(24).order(ByteOrder.LITTLE_ENDIAN).putInt(c).putInt(a0).putInt(a1).putInt(d.size).putInt(d.sumOf { it.toInt() and 0xff }).putInt(c.inv()).array())
        out.write(d); out.flush()
    }

    fun start() = apply { thread(isDaemon = true) { try { run() } catch (e: Throwable) { if (e !is java.io.IOException) { problem = e; e.printStackTrace() } } } }

    private fun run() {
        val input = DataInputStream(toDevice)
        val token = ByteArray(20) { (it * 7).toByte() }
        val streams = HashMap<Int, S>()
        var ids = 100
        var online = false
        fun hello() { online = true; send(AdbConnection.CNXN, if (old) 0x01000000 else 0x01000001, ownMax, ("device::ro.product.name=x;ro.product.model=Fake;features=" + (if (shellV2) "shell_v2,cmd" else "") + ";").toByteArray()) }
        while (true) {
            val h = ByteBuffer.wrap(ByteArray(24).also { input.readFully(it) }).order(ByteOrder.LITTLE_ENDIAN)
            val c = h.getInt(); val a0 = h.getInt(); val a1 = h.getInt(); val n = h.getInt(); val sum = h.getInt()
            check(h.getInt() == c.inv())
            val d = ByteArray(n).also { input.readFully(it) }
            check(sum == d.sumOf { it.toInt() and 0xff }) { "bad checksum" }
            when (c) {
                AdbConnection.CNXN -> { maxData = minOf(ownMax, a1); if (garbage) synchronized(out) { out.write(ByteArray(24) { 0x55 }) }; send(AdbConnection.AUTH, 1, 0, token) }
                AdbConnection.AUTH -> if (a0 == 2) { if (knownKey?.let { verify(it, token, d) } == true) hello() else send(AdbConnection.AUTH, 1, 0, token) }
                    else { check(a0 == 3 && d.last() == 0.toByte()); val key = String(d, 0, d.size - 1); if (allow) { knownKey = key; hello() } }
                AdbConnection.OPEN -> {
                    check(online && n <= maxData)
                    val s = S(ids++, a0, String(d, 0, d.size - 1))
                    if (s.service.startsWith("nothing") || (old && s.service.startsWith("sideload-host"))) { send(AdbConnection.CLSE, 0, a0); continue }
                    streams[s.id] = s
                    send(AdbConnection.OKAY, s.id, a0)
                    thread(isDaemon = true) { try { serve(s) } catch (e: InterruptedException) {} catch (e: java.io.IOException) {} catch (e: Throwable) { problem = e; e.printStackTrace() } }
                }
                AdbConnection.WRTE -> { check(n <= maxData) { "too much data at once" }; val s = streams[a1]; if (s != null) { s.incoming.put(d); send(AdbConnection.OKAY, s.id, a0) } }
                AdbConnection.OKAY -> streams[a1]?.okay?.put(1)
                AdbConnection.CLSE -> streams.remove(a1)
            }
        }
    }

    private fun verify(key: String, token: ByteArray, sig: ByteArray): Boolean {
        val b = ByteBuffer.wrap(Base64.getDecoder().decode(key.substringBefore(' '))).order(ByteOrder.LITTLE_ENDIAN)
        check(b.getInt() == 64); b.getInt()
        val n = BigInteger(1, ByteArray(256).also { b.get(it) }.reversedArray())
        b.position(b.position() + 256)
        val pub = KeyFactory.getInstance("RSA").generatePublic(RSAPublicKeySpec(n, BigInteger.valueOf(b.getInt().toLong())))
        val plain = Cipher.getInstance("RSA/ECB/PKCS1Padding").apply { init(Cipher.DECRYPT_MODE, pub) }.doFinal(sig)
        return plain.size == 35 && plain.copyOfRange(15, 35).contentEquals(token)
    }

    private fun bash(cmd: String, merge: Boolean): Triple<ByteArray, ByteArray, Int> {
        val p = ProcessBuilder("bash", "-c", cmd).redirectErrorStream(merge).start()
        p.outputStream.close()
        val err = ByteArrayOutputStream(); val t = thread { p.errorStream.copyTo(err) }
        val o = p.inputStream.readBytes(); t.join()
        return Triple(o, err.toByteArray(), p.waitFor())
    }

    private fun serve(s: S) {
        fun le(v: Int) = ByteBuffer.allocate(4).order(ByteOrder.LITTLE_ENDIAN).putInt(v).array()
        val v = s.service
        when {
            v.startsWith("shell,v2,raw:") -> {
                val (o, e, x) = bash(v.substringAfter("raw:"), false)
                s.write(byteArrayOf(1) + le(o.size) + o); s.write(byteArrayOf(2) + le(e.size) + e); s.write(byteArrayOf(3) + le(1) + byteArrayOf(x.toByte())); s.end()
            }
            v.startsWith("exec:") -> { s.write(bash(v.substring(5), true).first); s.end() }
            // An old phone gives back a terminal, which turns every \n into \r\n.
            v.startsWith("shell:") -> { val o = ByteArrayOutputStream(); bash(v.substring(6), true).first.forEach { if (it == 10.toByte()) o.write(13); o.write(it.toInt()) }; s.write(o.toByteArray()); s.end() }
            v == "sync:" -> {
                val id = String(s.read(4)); val n = ByteBuffer.wrap(s.read(4)).order(ByteOrder.LITTLE_ENDIAN).getInt(); val name = String(s.read(n))
                if (id == "SEND") {
                    val o = ByteArrayOutputStream()
                    if (name.startsWith("/full/")) { s.write("FAIL".toByteArray() + le(7) + "No room".toByteArray()); s.end(); return }
                    while (true) { val k = String(s.read(4)); val m = ByteBuffer.wrap(s.read(4)).order(ByteOrder.LITTLE_ENDIAN).getInt(); if (k == "DONE") break; check(k == "DATA" && m <= 65536); o.write(s.read(m)) }
                    files[name] = o.toByteArray(); s.write("OKAY".toByteArray() + le(0))
                } else {
                    val f = files[name]
                    if (f == null) s.write("FAIL".toByteArray() + le(12) + "No such file".toByteArray())
                    else { for (at in f.indices step 65536) { val p = f.copyOfRange(at, minOf(f.size, at + 65536)); s.write("DATA".toByteArray() + le(p.size) + p) }; s.write("DONE".toByteArray() + le(0)) }
                }
            }
            v.startsWith("sideload-host:") -> {
                val (size, block) = v.split(':').drop(1).map { it.toInt() }
                val got = ByteArray(size)
                // The recovery first looks at the end of the zip and reads some blocks twice.
                val count = (size + block - 1) / block
                for (b in listOf(count - 1, 0) + (0 until count)) { s.write("%08d".format(b).toByteArray()); val n = minOf(block, size - b * block); s.read(n).copyInto(got, b * block) }
                sideloaded = got; s.write("DONEDONE".toByteArray()); s.end()
            }
            v.startsWith("sideload:") -> { sideloaded = s.read(v.substringAfter(':').toInt()); s.write("OKAY".toByteArray()); s.end() }
            v.startsWith("reboot:") -> { rebooted.put(v.substringAfter(':')); s.end() }
            v == "slow:" -> Thread.sleep(100_000)
        }
    }
}
