package com.arghadeep.autopalax

import com.arghadeep.autopalax.link.AdbKey
import com.arghadeep.autopalax.link.Pairing
import com.arghadeep.autopalax.link.Spake2
import com.arghadeep.autopalax.link.Tls
import org.conscrypt.Conscrypt
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.net.InetAddress
import java.net.ServerSocket
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit

class PairingTest {
    private fun pair(a: String, b: String): Pair<ByteArray, ByteArray> {
        val one = Spake2(true, "c".toByteArray(), "s".toByteArray(), a.toByteArray())
        val two = Spake2(false, "s".toByteArray(), "c".toByteArray(), b.toByteArray())
        return one.finish(two.message) to two.finish(one.message)
    }

    @Test fun sameCodeGivesSameKey() = repeat(8) { i -> pair("code $i", "code $i").let { (x, y) -> assertArrayEquals(x, y) } }
    @Test fun otherCodeGivesOtherKey() = pair("123456", "123457").let { (x, y) -> assertFalse(x.contentEquals(y)) }

    @Test fun certificateIsValid() {
        val key = AdbKey.create()
        key.certificate.verify(key.certificate.publicKey)
        key.certificate.checkValidity()
    }

    private fun serve(code: String, work: (Int) -> Unit): CompletableFuture<ByteArray> {
        val seen = CompletableFuture<ByteArray>()
        ServerSocket(0, 1, InetAddress.getByName("127.0.0.1")).use { server ->
            val thread = Thread {
                try {
                    server.accept().use { plain ->
                        plain.soTimeout = 10_000
                        seen.complete(Pairing.talk(Tls.wrap(plain, AdbKey.create(), client = false, Conscrypt.newProvider()), code, client = false, "adb-test-guid".toByteArray()))
                    }
                } catch (e: Throwable) { seen.completeExceptionally(e) }
            }.apply { start() }
            work(server.localPort)
            thread.join(10_000)
        }
        return seen
    }

    @Test fun pairsWithItself() {
        val key = AdbKey.create()
        val seen = serve("042137") { Pairing.pair("127.0.0.1", it, "042137", key, "Auto Palax") }.get(5, TimeUnit.SECONDS)
        assertTrue(String(seen, 1, 800).startsWith(key.publicKey("Auto Palax")))
    }

    @Test fun saysWhenTheCodeIsWrong() {
        var problem: Throwable? = null
        serve("111111") { port -> problem = runCatching { Pairing.pair("127.0.0.1", port, "222222", AdbKey.create(), "x") }.exceptionOrNull() }
        assertTrue("$problem", problem is com.arghadeep.autopalax.link.WrongCodeException)
    }

    /** Google's own program is on the other side. */
    @Test fun pairsWithGooglesAdb() {
        val adb = System.getenv("ADB")
        assumeTrue(adb != null)
        var said = ""
        val seen = serve("639715") { port ->
            val p = ProcessBuilder(adb, "pair", "127.0.0.1:$port", "639715").redirectErrorStream(true).start()
            said = p.inputStream.bufferedReader().readText()
            p.waitFor()
        }
        println("adb says: $said")
        assertTrue(String(seen.get(5, TimeUnit.SECONDS), 1, 100).startsWith("QAAAA"))
        assertTrue(said, said.contains("Successfully paired"))
    }
}
