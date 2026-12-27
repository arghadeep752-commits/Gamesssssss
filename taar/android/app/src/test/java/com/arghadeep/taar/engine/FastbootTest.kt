package com.arghadeep.taar.engine

import org.junit.Assert.*
import org.junit.Test
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.net.ServerSocket
import java.net.Socket
import java.nio.file.Files
import kotlin.concurrent.thread
import kotlin.random.Random

/** A bootloader that speaks fastboot over TCP, so that Google's own fastboot can check it. */
class FakeBootloader(private val vars: Map<String, String>, private val refuse: Set<String> = emptySet()) {
    val dir: File = Files.createTempDirectory("fastboot").toFile()
    val log = java.util.Collections.synchronizedList(ArrayList<String>())
    val flashed = java.util.Collections.synchronizedList(ArrayList<Pair<String, File>>())
    private val server = ServerSocket(0)
    val port get() = server.localPort

    init {
        thread(isDaemon = true) { while (true) { val s = server.accept(); thread(isDaemon = true) { runCatching { serve(s) } } } }
    }

    private fun serve(s: Socket) {
        val i = DataInputStream(s.getInputStream().buffered()); val o = DataOutputStream(s.getOutputStream())
        o.writeBytes("FB01"); o.flush(); i.readFully(ByteArray(4))
        fun say(t: String) { o.writeLong(t.length.toLong()); o.writeBytes(t); o.flush() }
        var last: File? = null
        while (true) {
            val c = String(ByteArray(i.readLong().toInt()).also { i.readFully(it) })
            log += c
            when {
                c.startsWith("fetch:") -> say("FAILunknown command")
                c in refuse -> say("FAILnot allowed")
                c.startsWith("getvar:") -> { val v = vars[c.substring(7)]; say(if (v == null) "FAILunknown variable" else "OKAY$v") }
                c.startsWith("download:") -> {
                    val size = c.substring(9).toLong(16)
                    val max = vars["max-download-size"]?.let { java.lang.Long.decode(it) } ?: Long.MAX_VALUE
                    if (size > max) { say("FAILtoo big"); continue }
                    say("DATA" + c.substring(9))
                    val f = File(dir, "part${log.size}"); var left = size
                    f.outputStream().use { w -> while (left > 0) { var n = i.readLong(); left -= n; val b = ByteArray(65536); while (n > 0) { val r = i.read(b, 0, minOf(n, 65536L).toInt()); check(r > 0); w.write(b, 0, r); n -= r } } }
                    check(left == 0L) { "wrong size" }
                    last = f; say("OKAY")
                }
                c.startsWith("flash:") -> { say("INFOwriting"); flashed += c.substring(6) to last!!; say("OKAY") }
                else -> { say("INFOworking on it"); say("OKAY") }
            }
        }
    }

    fun pipe() = object : FastbootPipe {
        val s = Socket("127.0.0.1", port)
        val i = DataInputStream(s.getInputStream().buffered()); val o = DataOutputStream(s.getOutputStream().buffered())
        init { o.writeBytes("FB01"); o.flush(); i.readFully(ByteArray(4)) }
        override fun write(data: ByteArray, length: Int) { o.writeLong(length.toLong()); o.write(data, 0, length); o.flush() }
        override fun read(timeoutMs: Long): ByteArray { s.soTimeout = timeoutMs.toInt(); return ByteArray(i.readLong().toInt()).also { i.readFully(it) } }
        override fun close() = s.close()
    }
}

class FastbootTest {
    private fun run(vararg c: String): String { val p = ProcessBuilder(*c).redirectErrorStream(true).start(); val t = p.inputStream.readBytes().decodeToString(); assertEquals("${c.joinToString(" ")}\n$t", 0, p.waitFor()); return t }
    private val hasTools = File("/usr/bin/simg2img").exists()

    /** Like a real system image: data, empty space, repeated patterns, and an odd end. */
    private fun disk(size: Int, seed: Int) = File.createTempFile("disk", ".img").apply {
        val r = Random(seed); val b = ByteArray(size); var at = 0
        while (at < size) { val n = minOf(size - at, r.nextInt(1, 300) * 4096); when (r.nextInt(4)) { 0 -> {}; 1 -> b.fill(0x5a, at, at + n); else -> r.nextBytes(b, at, at + n) }; at += n }
        writeBytes(b)
    }
    private fun File.padded() = readBytes().let { it.copyOf((it.size + 4095) / 4096 * 4096) }

    @Test fun splitImagesAreRebuiltByGooglesTool() {
        if (!hasTools) return println("skipped: no simg2img")
        for ((n, size) in listOf(20_000_000, 8_388_608, 4096, 5000).withIndex()) {
            val plain = disk(size, n)
            val sparse = File(plain.path + ".sparse").also { run("img2simg", plain.path, it.path) }
            for (source in listOf(plain, sparse)) for (limit in listOf(1_200_000L, 3_000_000L, 1L shl 30)) SparseImage.open(source).use { image ->
                assertEquals(plain.padded().size.toLong(), image.size)
                val parts = image.split(limit).mapIndexed { i, p -> File("${source.path}.$limit.$i").also { f -> f.outputStream().use { p.writeTo(it) }; assertEquals("exact size", p.size, f.length()); assertTrue(p.size <= limit) } }
                val out = File(source.path + ".out")
                run("simg2img", *parts.map { it.path }.toTypedArray(), out.path)
                assertArrayEquals(plain.padded(), out.readBytes().copyOf(plain.padded().size))
                parts.forEach { it.delete() }
            }
        }
        println("split images were put together by simg2img and are identical")
    }

    @Test fun damagedImagesAreRefused() {
        if (!hasTools) return
        val plain = disk(3_000_000, 9); val sparse = File(plain.path + ".s").also { run("img2simg", plain.path, it.path) }
        val cut = File(plain.path + ".cut").apply { writeBytes(sparse.readBytes().let { it.copyOf(it.size / 2) }) }
        assertThrows(java.io.IOException::class.java) { SparseImage.open(cut) }
    }

    @Test fun smallAndLargeImages() {
        val boot = FakeBootloader(mapOf("max-download-size" to "0x300000", "has-slot:boot" to "yes", "current-slot" to "b", "has-slot:system" to "no"))
        Fastboot(boot.pipe()).use { fb ->
            val small = disk(2_000_000, 3)
            fb.plan("boot", small).use { fb.flash(it) }
            assertEquals("boot_b", boot.flashed.single().first)
            assertArrayEquals(small.readBytes(), boot.flashed.single().second.readBytes())
            boot.flashed.clear()
            val big = disk(25_000_000, 4)
            var progress = 0L; val said = ArrayList<String>()
            fb.plan("system", big).use { plan -> fb.flash(plan, { progress = it }, { said += it }); assertEquals(plan.size, progress) }
            assertTrue(boot.flashed.size > 3); assertTrue("writing" in said)
            if (hasTools) { val out = File(big.path + ".out"); run("simg2img", *boot.flashed.map { it.second.path }.toTypedArray(), out.path); assertArrayEquals(big.padded(), out.readBytes().copyOf(big.padded().size)) }
        }
    }

    @Test fun partitionsInsideSuperAreResizedFirst() {
        val boot = FakeBootloader(mapOf("max-download-size" to "268435456", "is-logical:system_a" to "yes", "has-slot:system" to "yes", "current-slot" to "a"))
        val image = disk(1_000_000, 6)
        Fastboot(boot.pipe()).use { fb -> fb.plan("system", image).use { fb.flash(it) } }
        assertTrue(boot.log.indexOf("resize-logical-partition:system_a:${image.padded().size}") in 0 until boot.log.indexOf("flash:system_a"))
    }

    @Test fun errorsAndRules() {
        val boot = FakeBootloader(mapOf("product" to "fake"), setOf("flashing unlock"))
        Fastboot(boot.pipe()).use { fb ->
            assertEquals("fake", fb.variable("product")); assertNull(fb.variable("nothing"))
            assertEquals("not allowed", assertThrows(FastbootException::class.java) { fb.command("flashing unlock") }.message)
            assertEquals("working on it", fb.command("oem something").text)
            assertThrows(FastbootException::class.java) { fb.plan("boot;rm", File("/etc/hostname")) }
        }
        val meta = ByteArray(4096).also { "AVB0".toByteArray().copyInto(it) }
        assertEquals(3, Fastboot.withoutVerity(meta)[123].toInt())
        assertThrows(FastbootException::class.java) { Fastboot.withoutVerity(ByteArray(4096)) }
        for (c in listOf("getvar:all", "reboot", "reboot-bootloader")) assertTrue(Fastboot.isHarmless(c))
        for (c in listOf("erase:userdata", "flashing unlock", "oem unlock 123", "flashing lock", "set_active:a", "delete-logical-partition:x", "reboot; erase")) assertFalse(Fastboot.isHarmless(c))
    }

    /** Makes sure that the fake bootloader itself is right, and that both programs send the same thing. */
    @Test fun sameAsGooglesFastboot() {
        val tool = System.getenv("FASTBOOT") ?: return println("skipped: no fastboot")
        val vars = mapOf("max-download-size" to "0x400000", "has-slot:system" to "no", "product" to "fake", "is-logical:system" to "no")
        val image = disk(4096 * 3700, 7) // Google's program refuses odd sizes
        val theirs = FakeBootloader(vars); run(tool, "-s", "tcp:127.0.0.1:${theirs.port}", "flash", "system", image.path)
        val ours = FakeBootloader(vars); Fastboot(ours.pipe()).use { fb -> fb.plan("system", image).use { fb.flash(it) } }
        fun rebuild(b: FakeBootloader) = File(b.dir, "all").also { run("simg2img", *b.flashed.map { f -> f.second.path }.toTypedArray(), it.path) }.readBytes().copyOf(image.padded().size)
        assertArrayEquals(image.padded(), rebuild(theirs)); assertArrayEquals(rebuild(theirs), rebuild(ours))
        println("Google's fastboot sent ${theirs.flashed.size} parts, Taar ${ours.flashed.size}. The result is identical.")
    }
}
