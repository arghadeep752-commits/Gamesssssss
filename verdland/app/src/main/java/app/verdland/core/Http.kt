package app.verdland.core

import java.io.BufferedInputStream
import java.io.EOFException
import java.io.InputStream
import java.io.OutputStream

/** One HTTP/1.1 request from Windows. [body] ends where the request ends. */
class HttpRequest(
    val method: String,
    val target: String,
    private val headers: Map<String, String>,
    val body: InputStream,
) {
    operator fun get(name: String): String? = headers[name.lowercase()]
    val keepAlive get() = !this["connection"].equals("close", ignoreCase = true)
}

/** Answers requests on one connection until either side is done. */
class HttpConnection(input: InputStream, private val out: OutputStream) {
    private val input = BufferedInputStream(input, 1 shl 16)

    fun serve(handle: (HttpRequest, HttpReply) -> Unit) {
        while (true) {
            val request = readRequest() ?: return
            val reply = HttpReply(out, headOnly = request.method == "HEAD", keepAlive = request.keepAlive)
            handle(request, reply)
            if (!reply.sent) reply.send(500)
            while (request.body.skip(Long.MAX_VALUE) > 0 || request.body.read() >= 0) Unit
            out.flush()
            if (!request.keepAlive) return
        }
    }

    private fun readRequest(): HttpRequest? {
        var line = readLine() ?: return null
        while (line.isEmpty()) line = readLine() ?: return null
        val parts = line.split(' ')
        if (parts.size != 3) return null
        val headers = HashMap<String, String>()
        while (true) {
            val h = readLine() ?: return null
            if (h.isEmpty()) break
            val colon = h.indexOf(':')
            if (colon > 0) headers[h.substring(0, colon).trim().lowercase()] = h.substring(colon + 1).trim()
            if (headers.size > 200) return null
        }
        if (headers["expect"].equals("100-continue", ignoreCase = true)) {
            out.write("HTTP/1.1 100 Continue\r\n\r\n".toByteArray())
            out.flush()
        }
        val body = if (headers["transfer-encoding"].equals("chunked", ignoreCase = true)) Chunked()
        else Fixed(headers["content-length"]?.toLongOrNull() ?: 0)
        return HttpRequest(parts[0].uppercase(), parts[1], headers, body)
    }

    private fun readLine(): String? {
        val line = StringBuilder()
        while (true) {
            val c = input.read()
            when {
                c < 0 -> return null
                c == '\n'.code -> return line.toString().removeSuffix("\r")
                line.length > 32_768 -> return null
                else -> line.append(c.toChar())
            }
        }
    }

    private inner class Fixed(private var left: Long) : InputStream() {
        override fun read(): Int {
            if (left <= 0) return -1
            val c = input.read()
            if (c < 0) throw EOFException()
            left--
            return c
        }

        override fun read(b: ByteArray, off: Int, len: Int): Int {
            if (left <= 0) return -1
            val n = input.read(b, off, minOf(len.toLong(), left).toInt())
            if (n < 0) throw EOFException() // never mistake a broken transfer for a complete one
            left -= n
            return n
        }
    }

    private inner class Chunked : InputStream() {
        private var left = 0L
        private var done = false
        private var first = true

        private fun next(): Boolean {
            if (done) return false
            if (left > 0) return true
            if (!first) readLine()
            first = false
            left = readLine()?.substringBefore(';')?.trim()?.toLongOrNull(16) ?: throw EOFException()
            if (left == 0L) {
                done = true
                while (!readLine().isNullOrEmpty()) Unit
            }
            return !done
        }

        override fun read(): Int {
            if (!next()) return -1
            left--
            return input.read().also { if (it < 0) throw EOFException() }
        }

        override fun read(b: ByteArray, off: Int, len: Int): Int {
            if (!next()) return -1
            val n = input.read(b, off, minOf(len.toLong(), left).toInt())
            if (n < 0) throw EOFException()
            left -= n
            return n
        }
    }
}

class HttpReply(private val out: OutputStream, private val headOnly: Boolean, private val keepAlive: Boolean) {
    var sent = false
        private set
    private val headers = StringBuilder()

    fun header(name: String, value: String) = apply { headers.append(name).append(": ").append(value).append("\r\n") }

    fun send(code: Int, text: String = "", type: String = "text/plain; charset=utf-8") =
        text.toByteArray().let { send(code, it.size.toLong(), type) { o -> o.write(it) } }

    fun send(code: Int, length: Long, type: String, write: (OutputStream) -> Unit) {
        sent = true
        val head = StringBuilder("HTTP/1.1 $code ${REASONS[code] ?: "Status"}\r\n")
        if (code != 204 && code != 304) head.append("Content-Length: $length\r\n")
        if (length > 0) head.append("Content-Type: $type\r\n")
        head.append(headers).append(if (keepAlive) "Connection: Keep-Alive\r\n\r\n" else "Connection: close\r\n\r\n")
        out.write(head.toString().toByteArray())
        if (!headOnly && code != 204 && code != 304) write(out)
        out.flush()
    }

    private companion object {
        val REASONS = mapOf(
            200 to "OK", 201 to "Created", 204 to "No Content", 206 to "Partial Content", 207 to "Multi-Status",
            304 to "Not Modified", 400 to "Bad Request", 403 to "Forbidden", 404 to "Not Found",
            405 to "Method Not Allowed", 409 to "Conflict", 412 to "Precondition Failed", 415 to "Unsupported Media Type",
            416 to "Range Not Satisfiable", 423 to "Locked", 500 to "Internal Server Error", 507 to "Insufficient Storage",
        )
    }
}
