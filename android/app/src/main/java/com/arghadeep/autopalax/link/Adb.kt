package com.arghadeep.autopalax.link

import java.io.ByteArrayOutputStream
import java.io.Closeable
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/** Carries ADB messages: a header of 24 bytes and, after it, the data. */
interface AdbPipe : Closeable {
    /** Waits a moment for a header. False when nothing came. Throws when the other side is gone. */
    fun readHeader(header: ByteArray): Boolean
    fun readData(data: ByteArray, length: Int)
    fun write(header: ByteArray, data: ByteArray, length: Int)
    /** Goes on encrypted, after both sides have agreed to. */
    fun encrypt()
}

class NotAllowedException : IOException("This phone does not know Auto Palax yet. Pair it once more.")

/** One connection to the debugging service (adbd) of this phone. */
class AdbConnection(private val pipe: AdbPipe, private val key: AdbKey, private val keyName: String) : Closeable {
    /** "device", "recovery", "sideload" or "rescue". */
    @Volatile var mode = ""
        private set
    @Volatile var features: Set<String> = emptySet()
        private set
    @Volatile var closed = false
        private set
    /** Runs once, when the connection ends for any reason. */
    @Volatile var onClosed: ((Throwable?) -> Unit)? = null

    private var maxData = 4096
    private val streams = ConcurrentHashMap<Int, AdbStream>()
    private val nextId = AtomicInteger(1)
    private val writeLock = Any()

    /**
     * Says hello. [onAskUser] runs when the debugging service shows its "Allow USB debugging?" question.
     * Waits up to [waitMs] for the answer.
     */
    fun connect(waitMs: Long = 1_000, onAskUser: () -> Unit = {}) {
        val hello = "host::features=shell_v2,cmd".toByteArray()
        send(CNXN, VERSION, MAX_DATA, hello)
        val header = ByteArray(24)
        val started = System.nanoTime()
        fun waited() = (System.nanoTime() - started) / 1_000_000
        var signed = false
        var asked = false
        while (true) {
            if (closed) throw IOException("closed")
            val limit = if (asked) waitMs else HELLO_MS
            if (waited() > limit) {
                if (asked) throw NotAllowedException()
                throw IOException("The debugging service does not answer")
            }
            if (!pipe.readHeader(header)) continue
            // Anything that is not a valid message is left over from an earlier connection.
            val m = Message.parse(header) ?: continue
            val data = ByteArray(m.length)
            if (m.length > 0) pipe.readData(data, m.length)
            when (m.command) {
                CNXN -> {
                    maxData = m.arg1.coerceIn(256, MAX_DATA)
                    readBanner(String(data).trimEnd('\u0000'))
                    Thread(::readLoop, "adb-reader").apply { isDaemon = true }.start()
                    return
                }
                AUTH -> if (m.arg0 == AUTH_TOKEN) {
                    if (!signed) {
                        signed = true
                        send(AUTH, AUTH_SIGNATURE, 0, key.sign(data))
                    } else if (!asked) {
                        asked = true
                        send(AUTH, AUTH_PUBLIC_KEY, 0, (key.publicKey(keyName) + "\u0000").toByteArray())
                        onAskUser()
                    }
                }
                STLS -> {
                    send(STLS, STLS_VERSION, 0)
                    pipe.encrypt()
                }
            }
        }
    }

    private fun readBanner(banner: String) {
        mode = banner.substringBefore("::").ifEmpty { "device" }
        features = banner.substringAfter("features=", "").substringBefore(';').split(',').filter { it.isNotEmpty() }.toSet()
    }

    /** Opens a service of the debugging service, for example "shell:ls" or "sync:". */
    fun open(service: String, timeoutMs: Long = 10_000): AdbStream {
        if (closed) throw IOException("The connection has ended")
        val stream = AdbStream(this, nextId.getAndIncrement(), maxData)
        streams[stream.id] = stream
        try {
            send(OPEN, stream.id, 0, (service + "\u0000").toByteArray())
            stream.waitOpen(timeoutMs, service)
        } catch (e: Throwable) {
            streams.remove(stream.id)
            throw e
        }
        return stream
    }

    internal fun send(command: Int, arg0: Int, arg1: Int, data: ByteArray = EMPTY, length: Int = data.size) {
        var sum = 0
        for (i in 0 until length) sum += data[i].toInt() and 0xff
        val header = ByteBuffer.allocate(24).order(ByteOrder.LITTLE_ENDIAN)
            .putInt(command).putInt(arg0).putInt(arg1).putInt(length).putInt(sum).putInt(command.inv()).array()
        try {
            synchronized(writeLock) { pipe.write(header, data, length) }
        } catch (e: IOException) {
            end(e)
            throw e
        }
    }

    internal fun forget(id: Int) = streams.remove(id)

    private fun readLoop() {
        val header = ByteArray(24)
        var why: Throwable? = null
        try {
            while (!closed) {
                if (!pipe.readHeader(header)) continue
                val m = Message.parse(header) ?: throw IOException("Unreadable data from the debugging service")
                val data = if (m.length == 0) EMPTY else ByteArray(m.length).also { pipe.readData(it, m.length) }
                when (m.command) {
                    OKAY -> streams[m.arg1]?.onOkay(m.arg0)
                    WRTE -> {
                        val stream = streams[m.arg1]
                        if (stream != null) stream.onData(data) else send(CLSE, m.arg1, m.arg0)
                    }
                    CLSE -> streams.remove(m.arg1)?.let {
                        it.onClose()
                        if (m.arg0 != 0) send(CLSE, m.arg1, m.arg0)
                    }
                    // The debugging service started over, for example because debugging was switched off and on.
                    CNXN, AUTH -> throw IOException("The debugging service restarted the connection")
                }
            }
        } catch (e: Throwable) {
            why = e
        } finally {
            end(why)
            runCatching { pipe.close() }
        }
    }

    private fun end(why: Throwable?) {
        synchronized(this) {
            if (closed) return
            closed = true
        }
        streams.values.forEach { it.onClose() }
        streams.clear()
        onClosed?.invoke(why)
    }

    /** The reader closes the pipe, so that nothing uses it while it goes away. */
    override fun close() {
        val reading = mode.isNotEmpty()
        end(null)
        if (!reading) runCatching { pipe.close() }
    }

    internal class Message(val command: Int, val arg0: Int, val arg1: Int, val length: Int) {
        companion object {
            fun parse(header: ByteArray): Message? {
                val b = ByteBuffer.wrap(header).order(ByteOrder.LITTLE_ENDIAN)
                val command = b.getInt()
                val m = Message(command, b.getInt(), b.getInt(), b.getInt())
                b.getInt()
                return if (b.getInt() == command.inv() && m.length in 0..MAX_DATA) m else null
            }
        }
    }

    companion object {
        internal const val CNXN = 0x4e584e43
        internal const val AUTH = 0x48545541
        internal const val STLS = 0x534c5453
        internal const val OPEN = 0x4e45504f
        internal const val OKAY = 0x59414b4f
        internal const val CLSE = 0x45534c43
        internal const val WRTE = 0x45545257
        internal const val AUTH_TOKEN = 1
        internal const val AUTH_SIGNATURE = 2
        internal const val AUTH_PUBLIC_KEY = 3
        internal const val VERSION = 0x01000001
        internal const val STLS_VERSION = 0x01000000
        internal const val MAX_DATA = 256 * 1024
        private const val HELLO_MS = 10_000L
        internal val EMPTY = ByteArray(0)
    }
}

/** A two-way stream to one service. Reading and writing may happen on different threads. */
class AdbStream internal constructor(private val adb: AdbConnection, internal val id: Int, val maxData: Int) : Closeable {
    private val lock = Object()
    private var remote = 0
    private var canWrite = false
    private var ended = false
    private val incoming = LinkedBlockingQueue<ByteArray>()
    private var rest = AdbConnection.EMPTY
    private var restAt = 0

    internal fun waitOpen(timeoutMs: Long, service: String) = synchronized(lock) {
        await(timeoutMs) { remote != 0 || ended }
        // A quick service may already have answered and ended by now. That is not a refusal.
        if (remote == 0) throw IOException("The debugging service refused \"${service.take(40)}\"")
    }

    private inline fun await(timeoutMs: Long, done: () -> Boolean): Boolean {
        val end = System.nanoTime() + timeoutMs * 1_000_000
        while (!done()) {
            val left = (end - System.nanoTime()) / 1_000_000
            if (left <= 0) return false
            lock.wait(left)
        }
        return true
    }

    internal fun onOkay(from: Int) = synchronized(lock) {
        remote = from
        canWrite = true
        lock.notifyAll()
    }

    internal fun onData(data: ByteArray) {
        incoming.put(data)
    }

    internal fun onClose() {
        synchronized(lock) {
            ended = true
            lock.notifyAll()
        }
        incoming.put(END)
    }

    /** The next piece of data, or null at the end. Throws [java.net.SocketTimeoutException] after [timeoutMs]. */
    fun next(timeoutMs: Long): ByteArray? {
        val data = incoming.poll(timeoutMs.coerceAtLeast(0), TimeUnit.MILLISECONDS)
            ?: throw java.net.SocketTimeoutException("The debugging service did not answer in time")
        if (data === END) {
            incoming.put(END)
            return null
        }
        // Asks for more. This keeps a fast phone from filling the memory of a slow one.
        val open = synchronized(lock) { !ended }
        if (open) runCatching { adb.send(AdbConnection.OKAY, id, remote) }
        return data
    }

    fun readFully(length: Int, timeoutMs: Long): ByteArray {
        val out = ByteArray(length)
        var at = 0
        while (at < length) {
            if (restAt == rest.size) {
                rest = next(timeoutMs) ?: throw IOException("The debugging service ended the transfer")
                restAt = 0
            }
            val n = minOf(length - at, rest.size - restAt)
            System.arraycopy(rest, restAt, out, at, n)
            at += n
            restAt += n
        }
        return out
    }

    fun write(data: ByteArray, offset: Int = 0, length: Int = data.size, timeoutMs: Long = 60_000) {
        var at = offset
        val end = offset + length
        while (at < end) {
            synchronized(lock) {
                val ready = await(timeoutMs) { canWrite || ended }
                if (ended) throw IOException("The debugging service ended the transfer")
                if (!ready) throw java.net.SocketTimeoutException("The debugging service does not take more data")
                canWrite = false
            }
            val n = minOf(end - at, maxData)
            val part = if (at == 0 && n == data.size) data else data.copyOfRange(at, at + n)
            adb.send(AdbConnection.WRTE, id, remote, part)
            at += n
        }
    }

    override fun close() {
        val tell = synchronized(lock) { !ended.also { ended = true } }
        adb.forget(id)
        if (tell && remote != 0) runCatching { adb.send(AdbConnection.CLSE, id, remote) }
        incoming.put(END)
    }

    companion object {
        private val END = ByteArray(0)
    }
}

class ShellResult(val text: String, val exit: Int?) {
    val ok: Boolean get() = exit == 0
}

/** Runs a command with the rights of Android's "shell" user and returns what it printed. */
fun AdbConnection.shell(command: String, timeoutMs: Long = 20_000): ShellResult {
    val out = ByteArrayOutputStream()
    var exit: Int? = null
    val until = System.nanoTime() + timeoutMs * 1_000_000
    open("shell,v2,raw:$command").use { stream ->
        var pending = AdbConnection.EMPTY
        while (true) {
            val left = (until - System.nanoTime()) / 1_000_000
            if (left <= 0) break
            val data = try {
                stream.next(minOf(left, 500))
            } catch (_: java.net.SocketTimeoutException) {
                continue
            } ?: break
            pending += data
            var at = 0
            while (pending.size - at >= 5) {
                val size = ByteBuffer.wrap(pending, at + 1, 4).order(ByteOrder.LITTLE_ENDIAN).getInt()
                if (pending.size - at - 5 < size) break
                when (pending[at].toInt()) {
                    1, 2 -> if (out.size() < 1_000_000) out.write(pending, at + 5, size)
                    3 -> exit = pending[at + 5].toInt() and 0xff
                }
                at += 5 + size
            }
            pending = pending.copyOfRange(at, pending.size)
        }
    }
    return ShellResult(String(out.toByteArray()), exit)
}
