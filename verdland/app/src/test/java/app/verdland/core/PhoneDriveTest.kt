package app.verdland.core

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

class PhoneDriveTest {
    @get:Rule val temp = TemporaryFolder()
    private lateinit var root: File
    private lateinit var card: File
    private var allowed = true
    private val drive by lazy { PhoneDrive("/phone", { root.takeIf { allowed } }, { mapOf("SD card" to card) }) }

    private class Answer(val code: Int, val head: String, val body: ByteArray) {
        val text get() = body.toString(Charsets.UTF_8)
        fun names(): List<String> = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(ByteArrayInputStream(body))
            .getElementsByTagName("D:href").let { l -> (0 until l.length).map { l.item(it).textContent } }
    }

    @Before fun setUp() {
        root = temp.newFolder("phone")
        card = temp.newFolder("card")
        File(root, "Download").mkdir()
        File(root, "Download/Großes Bild & Co.txt").writeText("hello phone")
    }

    /** Sends the requests over one connection, as Windows does. */
    private fun talk(vararg requests: ByteArray): List<Answer> {
        val out = ByteArrayOutputStream()
        HttpConnection(ByteArrayInputStream(requests.fold(ByteArray(0)) { a, b -> a + b }), out).serve(drive::handle)
        val raw = out.toByteArray()
        val answers = mutableListOf<Answer>()
        var at = 0
        while (at < raw.size) {
            val end = raw.toString(Charsets.ISO_8859_1).indexOf("\r\n\r\n", at)
            val head = raw.copyOfRange(at, end).toString(Charsets.UTF_8)
            val code = head.split(' ')[1].toInt()
            val size = Regex("Content-Length: (\\d+)").find(head)?.groupValues?.get(1)?.toInt() ?: 0
            val body = if (code == 100) 0 else size
            answers += Answer(code, head, raw.copyOfRange(end + 4, end + 4 + body))
            at = end + 4 + body
        }
        return answers
    }

    private fun request(method: String, path: String, headers: String = "", body: ByteArray = ByteArray(0)) =
        "$method $path HTTP/1.1\r\nHost: 10.0.2.100\r\n${headers}Content-Length: ${body.size}\r\n\r\n".toByteArray() + body

    private fun one(method: String, path: String, headers: String = "", body: ByteArray = ByteArray(0)) = talk(request(method, path, headers, body)).single()

    @Test fun `lists folders with names that need escaping`() {
        assertEquals(listOf("/phone/", "/phone/SD%20card/", "/phone/Download/"), one("PROPFIND", "/phone", "Depth: 1\r\n").names())
        val a = one("PROPFIND", "/phone/Download", "Depth: 1\r\n")
        assertEquals(207, a.code)
        assertEquals("/phone/Download/Gro%C3%9Fes%20Bild%20%26%20Co.txt", a.names()[1])
        assertTrue("<D:getcontentlength>11</D:getcontentlength>" in a.text)
        assertEquals(1, one("PROPFIND", "/phone/Download", "Depth: 0\r\n").names().size)
        assertEquals(404, one("PROPFIND", "/phone/missing").code)
    }

    @Test fun `reads whole files and ranges`() {
        val path = "/phone/Download/Gro%C3%9Fes%20Bild%20%26%20Co.txt"
        assertEquals("hello phone", one("GET", path).text)
        val part = one("GET", path, "Range: bytes=6-\r\n")
        assertEquals(206, part.code)
        assertEquals("phone", part.text)
        assertTrue("Content-Range: bytes 6-10/11" in part.head)
        assertEquals("one", one("GET", path, "Range: bytes=-3\r\n").text)
        assertEquals(416, one("GET", path, "Range: bytes=50-\r\n").code)
    }

    @Test fun `saves files the way Windows does`() {
        val data = ByteArray(300_000) { (it * 7).toByte() }
        val answers = talk(
            request("PROPFIND", "/phone/Download/new.bin", "Depth: 0\r\n"),
            request("PUT", "/phone/Download/new.bin"),
            request("LOCK", "/phone/Download/new.bin", body = "<lockinfo/>".toByteArray()),
            request("PUT", "/phone/Download/new.bin", body = data),
            request(
                "PROPPATCH", "/phone/Download/new.bin",
                body = "<D:set><D:prop><Z:Win32LastModifiedTime>Thu, 01 Jan 2026 10:00:00 GMT</Z:Win32LastModifiedTime></D:prop></D:set>".toByteArray(),
            ),
            request("UNLOCK", "/phone/Download/new.bin", "Lock-Token: <opaquelocktoken:1>\r\n"),
        )
        assertEquals(listOf(404, 201, 200, 204, 207, 204), answers.map { it.code })
        assertTrue("Lock-Token: <opaquelocktoken:" in answers[2].head)
        val file = File(root, "Download/new.bin")
        assertArrayEquals(data, file.readBytes())
        assertEquals(1767261600000, file.lastModified())
        assertEquals(2, File(root, "Download").list()!!.size)
    }

    @Test fun `accepts uploads in chunks after an expectation`() {
        val rq = "PUT /phone/c.txt HTTP/1.1\r\nTransfer-Encoding: chunked\r\nExpect: 100-continue\r\n\r\n5\r\nhello\r\n6\r\n world\r\n0\r\n\r\n".toByteArray()
        assertEquals(listOf(100, 201, 200), talk(rq, request("GET", "/phone/c.txt")).map { it.code })
        assertEquals("hello world", File(root, "c.txt").readText())
    }

    @Test fun `a broken upload keeps the old file`() {
        File(root, "keep.txt").writeText("old")
        runCatching { talk("PUT /phone/keep.txt HTTP/1.1\r\nContent-Length: 100\r\n\r\nshort".toByteArray()) }
        assertEquals("old", File(root, "keep.txt").readText())
        assertEquals(listOf("Download", "keep.txt"), root.list()!!.sorted())
    }

    @Test fun `moves, copies, creates and deletes`() {
        File(root, "a.txt").writeText("a")
        assertEquals(201, one("MKCOL", "/phone/Folder").code)
        assertEquals(405, one("MKCOL", "/phone/Folder").code)
        assertEquals(201, one("MOVE", "/phone/a.txt", "Destination: http://10.0.2.100/phone/Folder/b%20c.txt\r\n").code)
        assertEquals("a", File(root, "Folder/b c.txt").readText())
        assertEquals(201, one("COPY", "/phone/Folder", "Destination: http://10.0.2.100/phone/Copy\r\n").code)
        assertEquals(412, one("MOVE", "/phone/Copy", "Destination: http://10.0.2.100/phone/Folder\r\nOverwrite: F\r\n").code)
        assertEquals(403, one("MOVE", "/phone/Folder", "Destination: http://10.0.2.100/phone/Folder/inside\r\n").code)
        assertEquals(204, one("DELETE", "/phone/Folder").code)
        assertFalse(File(root, "Folder").exists())
        assertTrue(File(root, "Copy/b c.txt").exists())
        assertEquals(201, one("PUT", "/phone/SD%20card/x.txt", body = "x".toByteArray()).code)
        assertEquals("x", File(card, "x.txt").readText())
    }

    @Test fun `stays inside the shared folders`() {
        File(temp.root, "secret").writeText("no")
        for (p in listOf("/phone/../secret", "/phone/%2e%2e/secret", "/phone/a/..%5c..%5csecret", "/phones/x", "/", "/phone/%00")) {
            assertEquals(p, 400, one("GET", p).code)
        }
        assertEquals(403, one("DELETE", "/phone").code)
        assertEquals(403, one("DELETE", "/phone/SD%20card").code)
        assertTrue(card.exists())
    }

    @Test fun `is empty and closed without permission`() {
        allowed = false
        assertEquals(207, one("PROPFIND", "/phone", "Depth: 1\r\n").code)
        assertEquals(404, one("GET", "/phone/Download").code)
        assertEquals(403, one("PUT", "/phone/x.txt", body = "x".toByteArray()).code)
    }
}
