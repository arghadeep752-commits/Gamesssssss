package app.verdland.core

import java.io.Closeable
import java.io.InputStream
import java.io.OutputStream
import java.util.concurrent.Executors

/** A listening socket, in the shape that both Android's and the JVM's Unix sockets fit. */
interface Listener : Closeable {
    /** Blocks for the next connection; null once closed. */
    fun accept(): Connection?
}

class Connection(val input: InputStream, val output: OutputStream, private val onClose: () -> Unit) : Closeable {
    override fun close() = onClose()
}

/**
 * The private line between Windows and the app: http://10.0.2.100/ inside the PC.
 * Windows reports here that it is ready, finds the phone's storage under /phone, and asks for the time,
 * which it only gets when its own clock stood still because the PC was [suspended].
 */
class GuestLink(private val listener: Listener, private val drive: PhoneDrive, private val suspended: Boolean = false, private val onReady: () -> Unit) : Closeable {
    private val pool = Executors.newCachedThreadPool { Thread(it, "guest-link").apply { isDaemon = true } }

    init {
        pool.execute {
            while (true) {
                val c = listener.accept() ?: break
                pool.execute {
                    runCatching { c.use { HttpConnection(it.input, it.output).serve(::route) } }
                }
            }
        }
    }

    private fun route(rq: HttpRequest, rp: HttpReply) {
        when {
            rq.target == "/ready" -> { onReady(); rp.send(200, "ok") }
            rq.target == "/time" && suspended -> rp.send(200, "${System.currentTimeMillis()}")
            rq.target.replace(Regex("^https?://[^/]*"), "").let { it == SHARE || it.startsWith("$SHARE/") } -> drive.handle(rq, rp)
            // Windows looks at the top of the server before it opens the share.
            rq.method == "OPTIONS" -> rp.header("DAV", "1,2").header("MS-Author-Via", "DAV")
                .header("Allow", "OPTIONS, GET, HEAD, PROPFIND").send(200)
            rq.method == "PROPFIND" && rq.target == "/" -> rp.send(
                207,
                "<?xml version=\"1.0\" encoding=\"utf-8\"?><D:multistatus xmlns:D=\"DAV:\">" +
                    listOf("/", "$SHARE/").joinToString("") {
                        "<D:response><D:href>$it</D:href><D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype>" +
                            "</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>"
                    } + "</D:multistatus>",
                "application/xml; charset=utf-8",
            )
            else -> rp.send(404)
        }
    }

    override fun close() {
        listener.close()
        pool.shutdownNow()
    }

    companion object {
        const val SHARE = "/phone"
    }
}
