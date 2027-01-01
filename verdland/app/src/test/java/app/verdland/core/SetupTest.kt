package app.verdland.core

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.net.InetAddress
import java.net.ServerSocket
import javax.xml.parsers.DocumentBuilderFactory
import kotlin.concurrent.thread
import kotlin.random.Random

/** Everything that happens before Windows starts for the first time. */
class SetupTest {
    @get:Rule val temp = TemporaryFolder()

    // --- Files for Windows

    private val assets = File("src/main/assets/guest")
    private fun setup(user: String, password: String) = GuestSetup(user, password, GuestFiles.computerName(user), "India Standard Time", "en-IN", "en-GB")
    private fun write(s: GuestSetup) = temp.newFolder().also { t ->
        GuestFiles.write(t, s, File(assets, "unattend.xml").readText()) { File(assets, "files").copyRecursively(it, true) }
    }

    @Test fun answerFileIsValidWithAnyName() {
        val t = write(setup("Zoë & Co's", "a<b>\"&{{USER}}"))
        val xml = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(File(t, "Windows/Panther/unattend.xml"))
        fun text(tag: String) = xml.getElementsByTagName(tag).item(0).textContent
        assertEquals("Zoë & Co's", text("Name"))
        assertEquals("a<b>\"&{{USER}}", text("Value"))
        assertEquals("ZOCOS-PC", text("ComputerName"))
        assertFalse(xml.documentElement.textContent.replace("a<b>\"&{{USER}}", "").contains("{{"))
        assertFalse(File(t, "Verdland/setup/autologon.reg").exists())
        assertTrue(File(t, "Verdland/drivers/NetKVM/netkvm.sys").isFile)
    }

    @Test fun withoutPasswordThePcSignsInByItself() {
        val reg = File(write(setup("Asha", "")), "Verdland/setup/autologon.reg").readBytes()
        assertArrayEquals(byteArrayOf(-1, -2), reg.copyOf(2))
        assertTrue(String(reg, 2, reg.size - 2, Charsets.UTF_16LE).contains("\"DefaultUserName\"=\"Asha\"\r\n"))
    }

    @Test fun namesThatWindowsRefuses() {
        for (bad in listOf("", "  ", "a/b", "x".repeat(21), "Guest", "NUL", "end.", "50%")) assertNotNull(bad, GuestFiles.userNameProblem(bad))
        for (good in listOf("Asha", "प्रिया", "Zoë 2")) assertNull(good, GuestFiles.userNameProblem(good))
        assertEquals("VERDLAND-PC", GuestFiles.computerName("प्रिया"))
        assertTrue(GuestFiles.computerName("abcdefghijklmnopqrst").length <= 15)
    }

    @Test fun registrySettingsAreWellFormed() {
        val key = Regex("""\[-?(SYSTEM\\ControlSet001|SOFTWARE|NEWUSER)(\\[^\\\[\]]+)+]""")
        val value = Regex("""(@|"[^"]+")=(dword:[0-9a-f]{1,8}|hex:([0-9a-f]{2})+|(expand:)?"([^"\\]|\\\\)*")""")
        for (f in listOf("files/Verdland/setup/registry.txt", "fewer-apps.txt")) File(assets, f).forEachLine {
            assertTrue(it, it.isEmpty() || it[0] == ';' || key.matches(it) || value.matches(it))
        }
    }

    // --- Starting the PC

    @Test fun commandLine() {
        fun line(s: VmSpec) = VmCommand.build("qemu", "link", "data", "code.fd", s).joinToString(" ")
        val plain = VmSpec(4096, 6, 1600, 720, network = true, kvm = false)
        assertTrue(line(plain).contains("-accel tcg,thread=multi,tb-size=512 -cpu cortex-a76 -smp 6 -m 4096"))
        assertFalse(line(plain).contains("restrict"))
        assertFalse(line(plain).contains("-incoming"))
        assertTrue(line(plain.copy(network = false)).contains("user,id=net,restrict=on,guestfwd=tcp:10.0.2.100:80-cmd:link run/link.sock"))
        assertTrue(line(plain.copy(kvm = true, resume = true)).let { "-accel kvm -cpu host" in it && it.endsWith("-incoming defer") })
    }

    // --- Download

    /** A web server with one file. Its first answer stops after [cutAfter] bytes. */
    private fun <T> serve(data: ByteArray, cutAfter: Int = Int.MAX_VALUE, code: Int? = null, block: (url: String, requests: MutableList<String?>) -> T): T {
        val requests = mutableListOf<String?>()
        val server = ServerSocket(0, 5, InetAddress.getLoopbackAddress())
        thread(isDaemon = true) {
            while (true) runCatching {
                server.accept().use { c ->
                    val head = c.getInputStream().bufferedReader().let { r -> generateSequence { r.readLine() }.takeWhile { it.isNotEmpty() }.toList() }
                    val range = head.find { it.startsWith("Range: ") }?.removePrefix("Range: ").also(requests::add)
                    val from = range?.removePrefix("bytes=")?.removeSuffix("-")?.toInt() ?: 0
                    val status = code ?: if (from >= data.size) 416 else if (range != null) 206 else 200
                    val where = if (status == 416) "bytes */${data.size}" else "bytes $from-${data.size - 1}/${data.size}"
                    val length = if (status < 300) data.size - from else 0
                    c.getOutputStream().write("HTTP/1.1 $status x\r\nContent-Length: $length\r\nContent-Range: $where\r\nConnection: close\r\n\r\n".toByteArray())
                    c.getOutputStream().write(data, minOf(from, data.size), minOf(length, if (requests.size == 1) cutAfter else length))
                }
            }.onFailure { if (server.isClosed) return@thread }
        }
        return server.use { block("http://127.0.0.1:${server.localPort}/win.iso", requests) }
    }

    @Test fun downloadContinuesAfterAnInterruption() {
        val data = Random(1).nextBytes(3_000_000)
        val target = File(temp.root, "win.iso")
        serve(data, cutAfter = 1_200_000) { url, requests ->
            var last = 0L to 0L
            Downloader(url, target, "test").run({ false }) { done, total -> last = done to total }
            assertEquals(3_000_000L to 3_000_000L, last)
            assertTrue("$requests", requests.size == 2 && requests[1]!!.startsWith("bytes="))
        }
        assertArrayEquals(data, target.readBytes())
    }

    @Test fun downloadThatWasCompleteOnlyNeedsItsName() {
        val data = Random(2).nextBytes(1000)
        val target = File(temp.root, "win.iso")
        File(temp.root, "win.iso.part").writeBytes(data)
        serve(data) { url, _ -> Downloader(url, target, "test").run({ false }) { _, _ -> } }
        assertArrayEquals(data, target.readBytes())
    }

    @Test fun expiredLinkKeepsWhatIsThere() {
        File(temp.root, "win.iso.part").writeBytes(ByteArray(10))
        serve(ByteArray(0), code = 403) { url, _ ->
            assertThrows(LinkExpired::class.java) { Downloader(url, File(temp.root, "win.iso"), "test").run({ false }) { _, _ -> } }
        }
        assertEquals(10, File(temp.root, "win.iso.part").length())
    }

    /** A bad connection: every answer breaks off somewhere, is an error, or does not come at all. Each link works for a while only. */
    @Test fun downloadSurvivesAWeakConnection() {
        val data = Random(3).nextBytes(2_000_000)
        val target = File(temp.root, "win.iso")
        val chance = Random(4)
        var answers = 0
        var offline = 0
        var waited = 0
        var links = 0
        val server = ServerSocket(0, 5, InetAddress.getLoopbackAddress())
        thread(isDaemon = true) {
            while (true) runCatching {
                server.accept().use { c ->
                    val head = c.getInputStream().bufferedReader().let { r -> generateSequence { r.readLine() }.takeWhile { it.isNotEmpty() }.toList() }
                    val from = head.find { it.startsWith("Range: ") }?.removePrefix("Range: bytes=")?.removeSuffix("-")?.toInt() ?: 0
                    val out = c.getOutputStream()
                    answers++
                    when {
                        answers in 20..40 -> Unit // nothing at all, many times in a row
                        answers % 25 == 0 -> out.write("HTTP/1.1 403 x\r\nContent-Length: 0\r\n\r\n".toByteArray())
                        answers % 7 == 0 -> out.write("HTTP/1.1 503 x\r\nContent-Length: 0\r\n\r\n".toByteArray())
                        else -> {
                            val size = data.size - from
                            out.write("HTTP/1.1 ${if (from > 0) 206 else 200} x\r\nContent-Length: $size\r\nETag: a\r\nContent-Range: bytes $from-${data.size - 1}/${data.size}\r\n\r\n".toByteArray())
                            out.write(data, from, minOf(size, chance.nextInt(60_000)))
                        }
                    }
                }
            }.onFailure { if (server.isClosed) return@thread }
        }
        server.use {
            while (!target.exists()) try {
                links++
                // Now and then the phone has no connection at all.
                Downloader("http://127.0.0.1:${server.localPort}/$links.iso", target, "test", { chance.nextInt(5) > 0 || offline++ < 0 }, second = 1)
                    .run({ false }, { waited++ }) { _, _ -> }
            } catch (e: LinkExpired) {
                assertTrue(links < 20)
            }
        }
        assertArrayEquals(data, target.readBytes())
        assertTrue("$answers answers, $links links, $offline times offline", answers > 50 && links > 2 && offline > 5 && waited >= offline)
        assertEquals(listOf("win.iso"), temp.root.list()!!.toList())
    }

    @Test fun anotherFileIsNotGluedToTheOldOne() {
        val target = File(temp.root, "win.iso")
        val old = Random(5).nextBytes(900_000)
        var stop = false
        serve(old, cutAfter = 300_000) { url, _ -> Downloader(url, target, "test", second = 1).run({ stop }, { stop = true }) { done, _ -> if (done > 0) stop = true } }
        assertTrue(File(temp.root, "win.iso.part").length() in 1..300_000)
        val new = Random(6).nextBytes(1_000_000)
        serve(new) { url, _ -> Downloader(url, target, "test", second = 1).run({ false }) { _, _ -> } }
        assertArrayEquals(new, target.readBytes())
    }

    @Test fun fullStorageIsNotRetried() {
        // A folder that does not exist stands for a storage that takes nothing.
        serve(ByteArray(10)) { url, requests ->
            assertThrows(StorageProblem::class.java) { Downloader(url, File(temp.root, "none/win.iso"), "test", second = 1).run({ false }) { _, _ -> } }
            assertEquals(1, requests.size)
        }
    }

    // --- Putting Windows onto the disk

    private fun tool(script: String) = Deployer { ProcessBuilder("sh", "-c", script, "tool", *it.toTypedArray()).redirectErrorStream(true).start() }
    private fun apply(d: Deployer, said: MutableList<String> = mutableListOf()) =
        d.apply("x.iso", 1, File("d"), 1, File("b"), File("o"), temp.newFolder()) { phase, f -> said += "$phase $f" }

    @Test fun deploymentReportsProgressAndErrors() {
        val said = mutableListOf<String>()
        apply(tool("""echo '{"event":"phase","phase":"apply"}'; echo '[WARNING] something'; echo '{"event":"progress","done":1,"total":4}'; echo '{"event":"done"}'"""), said)
        assertEquals(listOf("apply 0.0", "apply 0.25"), said)
        val full = assertThrows(DeployError::class.java) { apply(tool("""echo '{"event":"error","code":"no_space","message":"full"}'; exit 1""")) }
        assertEquals("no_space", full.code)
        assertEquals("exit", assertThrows(DeployError::class.java) { apply(tool("kill -9 \$\$")) }.code)
        val e = tool("""echo '{"event":"image","editions":[{"index":1,"name":"Windows 11 Home","edition":"Core","build":"26200","language":"en-GB","arch":"arm64","bytes":5}]}'""").probe("x")
        assertEquals(WindowsEdition(1, "Windows 11 Home", "Core", "26200", "en-GB", "arm64", 5), e.single())
    }
}
