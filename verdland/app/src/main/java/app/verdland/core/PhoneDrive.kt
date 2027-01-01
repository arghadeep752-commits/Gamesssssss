package app.verdland.core

import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.OutputStream
import java.net.URLDecoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

/**
 * The phone's storage as Windows sees it: a WebDAV share that Windows connects as
 * drive P:. It is only reachable from the PC, through [GuestLink].
 *
 * @param root the folder shown as the top of the drive, or null while the user has not
 *   allowed access; the drive is then empty and read-only.
 * @param extra further storage, such as an SD card, shown as folders at the top.
 */
class PhoneDrive(
    private val prefix: String,
    private val root: () -> File?,
    private val extra: () -> Map<String, File> = { emptyMap() },
) {
    /** What a path in the share stands for. */
    private class Node(val path: String, val file: File?, val top: Boolean) {
        val exists get() = top || file?.exists() == true
        val isDirectory get() = top || file?.isDirectory == true
    }

    fun handle(rq: HttpRequest, rp: HttpReply) {
        rp.header("DAV", "1,2").header("MS-Author-Via", "DAV")
        val node = resolve(rq.target) ?: return rp.send(400)
        try {
            when (rq.method) {
                "OPTIONS" -> rp.header("Allow", METHODS).send(200)
                "PROPFIND" -> propfind(node, rq, rp)
                "GET", "HEAD" -> get(node, rq, rp)
                "PROPPATCH" -> proppatch(node, rq, rp)
                "LOCK" -> lock(node, rq, rp)
                "UNLOCK" -> rp.send(204)
                "PUT", "DELETE", "MKCOL", "MOVE", "COPY" ->
                    if (node.top || node.file == null || extra().containsKey(node.path.trim('/'))) rp.send(403)
                    else change(node.file, rq, rp)
                else -> rp.header("Allow", METHODS).send(405)
            }
        } catch (e: IOException) {
            if (!rp.sent) rp.send(if ((root()?.usableSpace ?: 1) < 1 shl 20) 507 else 403)
            else throw e
        }
    }

    private fun resolve(target: String): Node? {
        val raw = target.substringBefore('?').replace(Regex("^https?://[^/]*"), "")
        val path = runCatching { URLDecoder.decode(raw.replace("+", "%2B"), "UTF-8") }.getOrNull() ?: return null
        if ((path != prefix && !path.startsWith("$prefix/")) || '\u0000' in path) return null
        val parts = path.removePrefix(prefix).split('/', '\\').filter { it.isNotEmpty() && it != "." }
        if (parts.any { it == ".." }) return null
        if (parts.isEmpty()) return Node("", root(), true)
        val rel = parts.joinToString("/")
        extra()[parts[0]]?.let { return Node(rel, File(it, parts.drop(1).joinToString("/")), false) }
        return Node(rel, root()?.let { File(it, rel) }, false)
    }

    private fun propfind(node: Node, rq: HttpRequest, rp: HttpReply) {
        if (!node.exists) return rp.send(404)
        val xml = StringBuilder(XML).append("<D:multistatus xmlns:D=\"DAV:\" xmlns:Z=\"urn:schemas-microsoft-com:\">")
        describe(xml, node.path, node.file, node.isDirectory)
        if (rq["depth"] != "0" && node.isDirectory) {
            val base = if (node.path.isEmpty()) "" else node.path + "/"
            if (node.top) extra().forEach { (name, dir) -> describe(xml, name, dir, true) }
            node.file?.listFiles()?.forEach {
                if (it.name.none { c -> c < ' ' || c in "\\:*?\"<>|" }) describe(xml, base + it.name, it, it.isDirectory)
            }
        }
        rp.send(207, xml.append("</D:multistatus>").toString(), "application/xml; charset=utf-8")
    }

    private fun describe(xml: StringBuilder, path: String, file: File?, directory: Boolean) {
        val modified = file?.lastModified() ?: 0
        val name = path.substringAfterLast('/')
        val attributes = (if (directory) 0x10 else 0x20) or (if (name.startsWith(".")) 0x02 else 0)
        xml.append("<D:response><D:href>").append(href(path, directory)).append("</D:href><D:propstat><D:prop>")
            .append("<D:displayname>").append(escape(name)).append("</D:displayname>")
            .append("<D:creationdate>").append(ISO.at(modified)).append("</D:creationdate>")
            .append("<D:getlastmodified>").append(RFC.at(modified)).append("</D:getlastmodified>")
            .append("<Z:Win32FileAttributes>").append("%08x".format(attributes)).append("</Z:Win32FileAttributes>")
        if (directory) {
            xml.append("<D:resourcetype><D:collection/></D:resourcetype>")
            if (path.isEmpty() && file != null) xml
                .append("<D:quota-available-bytes>").append(file.usableSpace).append("</D:quota-available-bytes>")
                .append("<D:quota-used-bytes>").append(file.totalSpace - file.usableSpace).append("</D:quota-used-bytes>")
        } else xml.append("<D:resourcetype/><D:getcontentlength>").append(file!!.length()).append("</D:getcontentlength>")
            .append("<D:getetag>").append(etag(file)).append("</D:getetag>")
            .append("<D:getcontenttype>application/octet-stream</D:getcontenttype>")
        xml.append("<D:supportedlock><D:lockentry><D:lockscope><D:exclusive/></D:lockscope><D:locktype><D:write/></D:locktype></D:lockentry></D:supportedlock>")
            .append("</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>")
    }

    private fun get(node: Node, rq: HttpRequest, rp: HttpReply) {
        if (!node.exists) return rp.send(404)
        if (node.isDirectory) return rp.send(200, "Phone storage")
        val file = node.file!!
        val size = file.length()
        rp.header("Accept-Ranges", "bytes").header("ETag", etag(file)).header("Last-Modified", RFC.at(file.lastModified()))
        val range = Regex("bytes=(\\d*)-(\\d*)").matchEntire(rq["range"] ?: "")
        var from = 0L
        var to = size - 1
        if (range != null) {
            val (a, b) = range.destructured
            if (a.isEmpty()) from = maxOf(0, size - (b.toLongOrNull() ?: 0))
            else { from = a.toLong(); if (b.isNotEmpty()) to = minOf(to, b.toLong()) }
            if (from > to) return rp.header("Content-Range", "bytes */$size").send(416)
            rp.header("Content-Range", "bytes $from-$to/$size")
        }
        rp.send(if (range != null) 206 else 200, to - from + 1, "application/octet-stream") { out ->
            FileInputStream(file).use { it.channel.position(from); copy(it, out, to - from + 1) }
        }
    }

    private fun change(file: File, rq: HttpRequest, rp: HttpReply) {
        when (rq.method) {
            "PUT" -> {
                if (file.isDirectory) return rp.send(405)
                if (file.parentFile?.isDirectory != true) return rp.send(409)
                val isNew = !file.exists()
                // Write next to the file first, so a broken transfer never ruins the old one.
                val part = File(file.parentFile, ".${file.name}.verdland-part")
                try {
                    FileOutputStream(part).use { rq.body.copyTo(it, 1 shl 16) }
                    if (!part.renameTo(file)) { file.delete(); if (!part.renameTo(file)) throw IOException("rename") }
                } finally {
                    part.delete()
                }
                rp.header("ETag", etag(file)).send(if (isNew) 201 else 204)
            }
            "MKCOL" -> rp.send(if (file.exists()) 405 else if (file.mkdir()) 201 else 409)
            "DELETE" -> rp.send(if (!file.exists()) 404 else if (file.deleteRecursively()) 204 else 403)
            else -> {
                if (!file.exists()) return rp.send(404)
                val to = rq["destination"]?.let(::resolve)?.takeIf { !it.top }?.file ?: return rp.send(403)
                if (to.parentFile?.isDirectory != true) return rp.send(409)
                val sameFile = to.path.equals(file.path, ignoreCase = true) // a change of upper and lower case
                val existed = to.exists() && !sameFile
                if (existed && rq["overwrite"].equals("F", ignoreCase = true)) return rp.send(412)
                if (to.path.startsWith(file.path + "/")) return rp.send(403)
                if (existed && !to.deleteRecursively()) return rp.send(403)
                val ok = if (rq.method == "MOVE") file.renameTo(to) || (file.copyRecursively(to) && file.deleteRecursively())
                else file.copyRecursively(to)
                rp.send(if (!ok) 403 else if (existed) 204 else 201)
            }
        }
    }

    /** Windows stores the file times this way after it has copied a file. */
    private fun proppatch(node: Node, rq: HttpRequest, rp: HttpReply) {
        if (!node.exists) return rp.send(404)
        val body = rq.body.readBytes().toString(Charsets.UTF_8)
        Regex("Win32LastModifiedTime[^>]*>([^<]+)<").find(body)?.let { m ->
            runCatching { RFC.parse(m.groupValues[1]) }.getOrNull()?.let { node.file?.setLastModified(it) }
        }
        val names = Regex("<(?:\\w+:)?(Win32\\w+)").findAll(body).map { it.groupValues[1] }.distinct()
        val xml = StringBuilder(XML).append("<D:multistatus xmlns:D=\"DAV:\" xmlns:Z=\"urn:schemas-microsoft-com:\"><D:response><D:href>")
            .append(href(node.path, node.isDirectory)).append("</D:href><D:propstat><D:prop>")
        names.forEach { xml.append("<Z:$it/>") }
        xml.append("</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response></D:multistatus>")
        rp.send(207, xml.toString(), "application/xml; charset=utf-8")
    }

    /** There is one PC on the line, so a lock can always be granted. */
    private fun lock(node: Node, rq: HttpRequest, rp: HttpReply) {
        if (node.file == null) return rp.send(403)
        val isNew = !node.exists
        if (isNew && !node.file.createNewFile()) return rp.send(409)
        val old = rq["if"]?.let { Regex("opaquelocktoken:[0-9A-Fa-f-]+").find(it)?.value }
        val token = old ?: "opaquelocktoken:${UUID.randomUUID()}"
        rp.header("Lock-Token", "<$token>").send(
            if (isNew) 201 else 200,
            XML + "<D:prop xmlns:D=\"DAV:\"><D:lockdiscovery><D:activelock><D:locktype><D:write/></D:locktype>" +
                "<D:lockscope><D:exclusive/></D:lockscope><D:depth>0</D:depth><D:timeout>Second-3600</D:timeout>" +
                "<D:locktoken><D:href>$token</D:href></D:locktoken></D:activelock></D:lockdiscovery></D:prop>",
            "application/xml; charset=utf-8",
        )
    }

    private fun href(path: String, directory: Boolean) =
        prefix + path.split('/').filter { it.isNotEmpty() }.joinToString("") { "/" + percent(it) } + if (directory) "/" else ""

    private fun etag(f: File) = "\"${f.length().toString(36)}-${f.lastModified().toString(36)}\""

    private companion object {
        const val XML = "<?xml version=\"1.0\" encoding=\"utf-8\"?>"
        const val METHODS = "OPTIONS, GET, HEAD, PUT, DELETE, MKCOL, MOVE, COPY, PROPFIND, PROPPATCH, LOCK, UNLOCK"
        val RFC = Stamp("EEE, dd MMM yyyy HH:mm:ss 'GMT'")
        val ISO = Stamp("yyyy-MM-dd'T'HH:mm:ss'Z'")

        fun escape(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

        fun percent(s: String) = buildString {
            for (b in s.toByteArray()) {
                val c = b.toInt() and 0xff
                if (c < 128 && (c.toChar().isLetterOrDigit() || c.toChar() in "-._~")) append(c.toChar())
                else append("%%%02X".format(c))
            }
        }

        fun copy(from: FileInputStream, to: OutputStream, count: Long) {
            val buf = ByteArray(1 shl 16)
            var left = count
            while (left > 0) {
                val n = from.read(buf, 0, minOf(left, buf.size.toLong()).toInt())
                if (n < 0) throw IOException("file became shorter")
                to.write(buf, 0, n)
                left -= n
            }
        }
    }

    private class Stamp(pattern: String) {
        private val format = ThreadLocal.withInitial {
            SimpleDateFormat(pattern, Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }
        }

        fun at(t: Long): String = format.get()!!.format(Date(t))
        fun parse(s: String): Long = format.get()!!.parse(s)!!.time
    }
}
