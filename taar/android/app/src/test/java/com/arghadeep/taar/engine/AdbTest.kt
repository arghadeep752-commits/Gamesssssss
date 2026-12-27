package com.arghadeep.taar.engine

import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.io.File
import kotlin.random.Random

class AdbTest {
    private val key = AdbKey.create()
    private val variants = listOf(Triple(true, 256 * 1024, false), Triple(false, 1024 * 1024, false), Triple(false, 4096, true))

    private fun each(test: (FakeAdbd, AdbConnection, AdbDevice) -> Unit) = variants.forEach { (v2, max, old) ->
        val fake = FakeAdbd(v2, max, old).start()
        val adb = AdbConnection(fake.pipe, key, "taar@test")
        adb.connect(5000) {}
        val device = AdbDevice(adb).apply { hasExec = !old }
        test(fake, adb, device)
        adb.close()
        assertNull(fake.problem)
    }

    @Test fun keyMatchesGoogleAdb() {
        val adb = System.getenv("ADB") ?: return println("skipped: no adb")
        val pem = File.createTempFile("key", "")
        pem.writeText("-----BEGIN PRIVATE KEY-----\n" + java.util.Base64.getMimeEncoder(64, "\n".toByteArray()).encodeToString(key.encoded) + "\n-----END PRIVATE KEY-----\n")
        val p = ProcessBuilder(adb, "pubkey", pem.path).start()
        val theirs = p.inputStream.readBytes().decodeToString().substringBefore(' ').trim()
        assertEquals(theirs, key.publicKey("x").substringBefore(' '))
        println("public key is the same as the one from Google's adb")
    }

    @Test fun asksOnceThenRemembers() {
        val first = FakeAdbd(true, 4096).apply { garbage = true }.start()
        var asked = 0
        AdbConnection(first.pipe, key, "taar@test").run { connect(5000) { asked++ }; assertEquals("device", mode); assertTrue("shell_v2" in features); close() }
        assertEquals(1, asked)
        val again = FakeAdbd(true, 4096).apply { knownKey = first.knownKey }.start()
        AdbConnection(again.pipe, AdbKey.read(key.encoded), "taar@test").connect(5000) { asked++ }
        assertEquals("the signature is accepted", 1, asked)
    }

    @Test fun refusedStaysOut() {
        val fake = FakeAdbd(true, 4096).apply { allow = false }.start()
        assertThrows(NotAllowedException::class.java) { AdbConnection(fake.pipe, key, "x").connect(300) {} }
    }

    @Test fun shell() = each { _, adb, d ->
        d.shell("echo hello; echo oops >&2; exit 3").run { assertTrue(text.startsWith("hello\n")); assertEquals(3, exit); assertTrue((text + String(err)).contains("oops")) }
        d.shell("true").run { assertEquals(0, exit); assertEquals("", text) }
        d.shell("echo a # comment").run { assertEquals("a\n", text); assertEquals(0, exit) }
        val binary = Random(1).nextBytes(700_000)
        val f = File.createTempFile("bin", "").apply { writeBytes(binary) }
        assertArrayEquals(binary, d.shell("cat ${f.path}").out)
        d.shell("cat ${f.path}", maxOut = 1000).run { assertTrue(out.size in 900..1000); assertTrue(cut) }
        val t = System.nanoTime()
        assertTrue(d.shell("sleep 5", timeoutMs = 700).timedOut)
        assertTrue((System.nanoTime() - t) / 1e9 < 2)
        assertEquals("'it'\\''s'", AdbDevice.quote("it's"))
        assertThrows(java.io.IOException::class.java) { adb.open("nothing:") }
    }

    @Test fun files() = each { fake, _, d ->
        for (size in listOf(0, 1, 4096, 65536, 65537, 3_000_001)) {
            val data = Random(size).nextBytes(size)
            d.push(data.inputStream(), "/sdcard/x$size")
            assertArrayEquals(data, fake.files["/sdcard/x$size,33188"])
            fake.files["/get"] = data
            val out = ByteArrayOutputStream()
            assertEquals(size.toLong(), d.pull("/get", out))
            assertArrayEquals(data, out.toByteArray())
        }
        assertEquals("No such file", assertThrows(java.io.IOException::class.java) { d.pull("/none", ByteArrayOutputStream()) }.message)
        assertThrows(java.io.IOException::class.java) { d.pull("/get", ByteArrayOutputStream(), 1000) }
        assertEquals("No room", assertThrows(java.io.IOException::class.java) { d.push(ByteArray(5_000_000).inputStream(), "/full/x") }.message)
    }

    @Test fun sideloadAndReboot() = each { fake, _, d ->
        val zip = File.createTempFile("rom", ".zip").apply { writeBytes(Random(5).nextBytes(1_234_567)) }
        var progress = 0L
        d.sideload(zip) { progress = it }
        assertArrayEquals(zip.readBytes(), fake.sideloaded)
        assertEquals(zip.length(), progress)
        d.reboot("bootloader")
        assertEquals("bootloader", fake.rebooted.poll(2, java.util.concurrent.TimeUnit.SECONDS))
    }

    @Test fun manyAtOnce() = each { _, _, d ->
        val threads = (1..8).map { n -> Thread { repeat(5) { assertEquals("$n $it\n", d.shell("echo $n $it").text) } }.apply { start() } }
        threads.forEach { it.join(20_000); assertFalse(it.isAlive) }
    }

    /** The other phone may answer and hang up before this side has looked. */
    @Test fun quickAnswers() = each { _, _, d ->
        repeat(200) { assertEquals(0, d.shell(":").exit) }
    }

    @Test fun cablePulledOut() {
        val fake = FakeAdbd(true, 4096).start()
        val adb = AdbConnection(fake.pipe, key, "x").apply { connect(5000) {} }
        var told = 0
        adb.onClosed = { told++ }
        val stream = adb.open("slow:")
        Thread { Thread.sleep(200); adb.close() }.start()
        assertThrows("a lost connection is not an empty result", java.io.IOException::class.java) {
            val other = AdbConnection(FakeAdbd(true, 4096).start().pipe, key, "x").apply { connect(5000) {} }
            Thread { Thread.sleep(200); other.close() }.start()
            AdbDevice(other).shell("sleep 3; echo late")
        }
        assertNull("a waiting reader wakes up", stream.next(5000))
        assertThrows(java.io.IOException::class.java) { adb.open("shell:x") }
        assertEquals(1, told)
    }
}
