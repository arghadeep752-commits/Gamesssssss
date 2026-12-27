package com.arghadeep.taar.engine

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
}

class NotAllowedException : IOException("The other phone has not allowed USB debugging yet")

/** One connection to the debugging service (adbd) of another Android device. */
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
     * Says hello. [onAskUser] runs when the other phone shows its "Allow USB debugging?" question.
     * Waits up to [waitMs] for the answer.
     */
    fun connect(waitMs: Long, onAskUser: () -> Unit) {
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
                throw IOException("The other phone does not answer")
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
                STLS -> throw IOException("This connection needs Android's wireless pairing. Use the USB cable.")
            }
        }
    }

    private fun readBanner(banner: String) {
        mode = banner.substringBefore("::").ifEmpty { "device" }
        features = banner.substringAfter("features=", "").substringBefore(';').split(',').filter { it.isNotEmpty() }.toSet()
    }

    /** Opens a service of the other phone, for example "shell:ls" or "sync:". */
    fun open(service: String, timeoutMs: Long = 10_000): AdbStream {
        if (closed) throw IOException("The cable connection has ended")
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
                val m = Message.parse(header) ?: throw IOException("Unreadable data on the cable")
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
                    // The other phone started over, for example because debugging was switched off and on.
                    CNXN, AUTH -> throw IOException("The other phone restarted the connection")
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
        if (remote == 0) throw IOException("The other phone refused \"${service.take(40)}\"")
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
            ?: throw java.net.SocketTimeoutException("The other phone did not answer in time")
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
                rest = next(timeoutMs) ?: throw IOException("The other phone ended the transfer")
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
                if (ended) throw IOException("The other phone ended the transfer")
                if (!ready) throw java.net.SocketTimeoutException("The other phone does not take more data")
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

class ShellResult(val out: ByteArray, val err: ByteArray, val exit: Int?, val timedOut: Boolean, val cut: Boolean) {
    val text: String get() = String(out)
    val ok: Boolean get() = exit == 0
}

/** The things Taar does with a connected phone, on top of [AdbConnection]. */
class AdbDevice(val adb: AdbConnection) {
    /** Android 4 has no clean way to pass binary data, so line ends have to be repaired. */
    @Volatile var hasExec = true

    fun shell(
        command: String,
        timeoutMs: Long = 30_000,
        maxOut: Int = 4_000_000,
        cancelled: () -> Boolean = { false },
        onOutput: ((ByteArray) -> Unit)? = null,
    ): ShellResult {
        val v2 = "shell_v2" in adb.features
        val wrapped = "($command\n) 2>&1; r=\$?; echo; echo $EXIT\$r"
        val service = when {
            v2 -> "shell,v2,raw:$command"
            hasExec -> "exec:$wrapped"
            else -> "shell:$wrapped"
        }
        val out = ByteArrayOutputStream()
        val err = ByteArrayOutputStream()
        var exit: Int? = null
        var cut = false
        var timedOut = false
        fun keep(to: ByteArrayOutputStream, data: ByteArray) {
            val room = maxOut - to.size()
            if (data.size > room) cut = true
            to.write(data, 0, minOf(room, data.size).coerceAtLeast(0))
            onOutput?.invoke(data)
        }
        val until = System.nanoTime() + timeoutMs * 1_000_000
        adb.open(service).use { stream ->
            var pending = AdbConnection.EMPTY
            while (true) {
                val left = (until - System.nanoTime()) / 1_000_000
                if (left <= 0 || cancelled()) {
                    timedOut = true
                    break
                }
                val data = try {
                    stream.next(minOf(left, 500))
                } catch (_: java.net.SocketTimeoutException) {
                    continue
                } ?: break
                if (!v2) {
                    keep(out, data)
                    continue
                }
                pending += data
                var at = 0
                while (pending.size - at >= 5) {
                    val size = ByteBuffer.wrap(pending, at + 1, 4).order(ByteOrder.LITTLE_ENDIAN).getInt()
                    if (pending.size - at - 5 < size) break
                    val part = pending.copyOfRange(at + 5, at + 5 + size)
                    when (pending[at].toInt()) {
                        1 -> keep(out, part)
                        2 -> keep(err, part)
                        3 -> exit = part.firstOrNull()?.toInt()?.and(0xff)
                    }
                    at += 5 + size
                }
                pending = pending.copyOfRange(at, pending.size)
            }
        }
        if (exit == null && !timedOut && adb.closed) throw IOException("The connection to the other phone ended while the command was running")
        if (v2) return ShellResult(out.toByteArray(), err.toByteArray(), exit, timedOut, cut)
        var bytes = out.toByteArray()
        if (!hasExec) bytes = repairLineEnds(bytes)
        // Take the exit code off the end again.
        val tail = String(bytes, maxOf(0, bytes.size - 40), minOf(40, bytes.size), Charsets.ISO_8859_1)
        val mark = tail.lastIndexOf("\n$EXIT")
        if (mark >= 0) {
            exit = tail.substring(mark + 1 + EXIT.length).trim().toIntOrNull()
            bytes = bytes.copyOf(bytes.size - (tail.length - mark))
        }
        return ShellResult(bytes, AdbConnection.EMPTY, exit, timedOut, cut)
    }

    /** How many \r an old phone puts before each \n. Some do it twice. Found out once per connection. */
    private val extraReturns: Int by lazy {
        adb.open("shell:echo").use { s ->
            val all = ByteArrayOutputStream()
            while (true) all.write(s.next(10_000) ?: break)
            all.toByteArray().count { it == CR }
        }
    }

    private fun repairLineEnds(data: ByteArray): ByteArray {
        val extra = extraReturns
        if (extra == 0) return data
        val out = ByteArray(data.size)
        var n = 0
        for (b in data) {
            if (b == LF && n >= extra && (1..extra).all { out[n - it] == CR }) n -= extra
            out[n++] = b
        }
        return out.copyOf(n)
    }

    /** Copies a file to the other phone. */
    fun push(input: java.io.InputStream, path: String, mode: Int = 0x1a4, onProgress: (Long) -> Unit = {}) {
        adb.open("sync:").use { s ->
            val target = "$path,${mode or 0x8000}".toByteArray()
            s.write(sync("SEND", target.size) + target)
            val buffer = ByteArray(8 + SYNC_MAX)
            var total = 0L
            while (true) {
                var n = 0
                while (n < SYNC_MAX) {
                    val r = input.read(buffer, 8 + n, SYNC_MAX - n)
                    if (r < 0) break
                    n += r
                }
                if (n == 0) break
                System.arraycopy(sync("DATA", n), 0, buffer, 0, 8)
                try {
                    s.write(buffer.copyOf(8 + n))
                } catch (e: IOException) {
                    // The phone usually says why before it stops, for example that its storage is full.
                    runCatching { finish(s) }.exceptionOrNull()?.let { throw it }
                    throw e
                }
                total += n
                onProgress(total)
            }
            s.write(sync("DONE", (System.currentTimeMillis() / 1000).toInt()))
            finish(s)
        }
    }

    private fun finish(s: AdbStream) {
        val answer = s.readFully(8, 120_000)
        val id = String(answer, 0, 4)
        if (id == "OKAY") return
        val size = ByteBuffer.wrap(answer, 4, 4).order(ByteOrder.LITTLE_ENDIAN).getInt()
        throw IOException(if (id == "FAIL") String(s.readFully(size.coerceIn(0, 4096), 10_000)) else "Unexpected answer $id")
    }

    /** Copies a file from the other phone. Stops with an error above [limit] bytes. */
    fun pull(path: String, output: java.io.OutputStream, limit: Long = Long.MAX_VALUE, onProgress: (Long) -> Unit = {}): Long {
        adb.open("sync:").use { s ->
            val source = path.toByteArray()
            s.write(sync("RECV", source.size) + source)
            var total = 0L
            while (true) {
                val head = s.readFully(8, 60_000)
                val size = ByteBuffer.wrap(head, 4, 4).order(ByteOrder.LITTLE_ENDIAN).getInt()
                when (String(head, 0, 4)) {
                    "DATA" -> {
                        if (size !in 0..SYNC_MAX) throw IOException("Unexpected size $size")
                        total += size
                        if (total > limit) throw IOException("The file is larger than $limit bytes")
                        output.write(s.readFully(size, 60_000))
                        onProgress(total)
                    }
                    "DONE" -> return total
                    "FAIL" -> throw IOException(String(s.readFully(size.coerceIn(0, 4096), 10_000)))
                    else -> throw IOException("Unexpected answer from the other phone")
                }
            }
        }
    }

    private fun sync(id: String, value: Int): ByteArray =
        ByteBuffer.allocate(8).order(ByteOrder.LITTLE_ENDIAN).put(id.toByteArray()).putInt(value).array()

    /** Hands an update zip to a recovery that waits for it ("Apply update from ADB"). The recovery picks the blocks it wants. */
    fun sideload(file: java.io.File, onProgress: (Long) -> Unit) {
        val size = file.length()
        val stream = try {
            adb.open("sideload-host:$size:$SIDELOAD_BLOCK")
        } catch (e: IOException) {
            if (adb.closed) throw e
            return oldSideload(file, onProgress)
        }
        stream.use { s ->
            java.io.RandomAccessFile(file, "r").use { f ->
                val buffer = ByteArray(SIDELOAD_BLOCK)
                var sent = 0L
                while (true) {
                    // Checking and unpacking on the other phone can take many minutes between two requests.
                    val ask = String(s.readFully(8, 30 * 60_000L))
                    if (ask == "DONEDONE") return
                    if (ask == "FAILFAIL") throw IOException("The recovery on the other phone could not install this file")
                    val at = (ask.trim().toLongOrNull() ?: throw IOException("Unexpected answer: $ask")) * SIDELOAD_BLOCK
                    if (at < 0 || at >= size) throw IOException("The recovery asked for data outside the file")
                    val n = minOf(SIDELOAD_BLOCK.toLong(), size - at).toInt()
                    f.seek(at)
                    f.readFully(buffer, 0, n)
                    s.write(buffer.copyOf(n))
                    sent += n
                    onProgress(minOf(sent, size))
                }
            }
        }
    }

    private fun oldSideload(file: java.io.File, onProgress: (Long) -> Unit) {
        adb.open("sideload:${file.length()}").use { s ->
            file.inputStream().use { input ->
                val buffer = ByteArray(4096)
                var sent = 0L
                while (true) {
                    val n = input.read(buffer)
                    if (n < 0) break
                    s.write(buffer.copyOf(n))
                    sent += n
                    onProgress(sent)
                }
            }
            val answer = String(s.readFully(4, 30 * 60_000L))
            if (answer != "OKAY") throw IOException("The recovery on the other phone did not accept this file")
        }
    }

    /** "", "bootloader", "recovery", "sideload", "sideload-auto-reboot" or "fastboot". */
    fun reboot(target: String) {
        runCatching { adb.open("reboot:$target").use { it.next(3000) } }
            .onFailure { if (it !is java.net.SocketTimeoutException && !adb.closed) throw it }
    }

    companion object {
        private const val EXIT = "taar_exit="
        private const val SYNC_MAX = 64 * 1024
        private const val SIDELOAD_BLOCK = 64 * 1024
        private const val CR: Byte = 13
        private const val LF: Byte = 10

        fun quote(text: String) = "'" + text.replace("'", "'\\''") + "'"
    }
}
