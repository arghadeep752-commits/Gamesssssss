package com.arghadeep.taar.engine

import java.io.BufferedInputStream
import java.io.Closeable
import java.io.File
import java.io.IOException
import java.io.OutputStream

/** Carries fastboot packets. */
interface FastbootPipe : Closeable {
    fun write(data: ByteArray, length: Int = data.size)
    /** One answer of at most 256 bytes. Throws when nothing came within [timeoutMs]. */
    fun read(timeoutMs: Long): ByteArray
}

class FastbootException(message: String) : IOException(message)

/** Talks to a phone that shows its bootloader ("fastboot mode"). */
class Fastboot(private val pipe: FastbootPipe) : Closeable {
    class Answer(val value: String, val info: List<String>) {
        val text: String get() = (info + value).filter { it.isNotEmpty() }.joinToString("\n")
    }

    /** Something that can be sent, with its exact size. */
    class Data(val size: Long, val writeTo: (OutputStream) -> Unit)

    @Synchronized
    fun command(command: String, timeoutMs: Long = 30_000, onInfo: (String) -> Unit = {}): Answer {
        val bytes = command.toByteArray()
        if (bytes.size > 4096) throw FastbootException("The command is too long")
        pipe.write(bytes)
        return answer(timeoutMs, onInfo).first
    }

    private fun answer(timeoutMs: Long, onInfo: (String) -> Unit, wantData: Boolean = false): Pair<Answer, Long> {
        val info = ArrayList<String>()
        val text = StringBuilder()
        while (true) {
            val raw = String(pipe.read(timeoutMs), Charsets.UTF_8).trimEnd('\u0000')
            val value = raw.drop(4)
            when (raw.take(4)) {
                "INFO" -> {
                    info += value
                    onInfo(value)
                }
                "TEXT" -> text.append(value)
                "OKAY" -> {
                    if (wantData) throw FastbootException("The bootloader did not ask for the data")
                    if (text.isNotEmpty()) info += text.toString()
                    return Answer(value, info) to 0
                }
                "DATA" -> {
                    if (!wantData) throw FastbootException("The bootloader wants data that nobody announced")
                    return Answer("", info) to (value.trim().toLongOrNull(16) ?: throw FastbootException("Unreadable answer: $raw"))
                }
                "FAIL" -> throw FastbootException((info + value.ifEmpty { "The bootloader refused" }).joinToString("\n"))
                else -> throw FastbootException("Unreadable answer from the bootloader")
            }
        }
    }

    /** The value of a variable, or null when the bootloader does not know it. */
    fun variable(name: String): String? = try {
        command("getvar:$name", 10_000).value.trim().ifEmpty { null }
    } catch (_: FastbootException) {
        null
    }

    @Synchronized
    fun send(data: Data, onProgress: (Long) -> Unit = {}, cancelled: () -> Boolean = { false }) {
        if (data.size <= 0 || data.size > 0xffffffffL) throw FastbootException("Cannot send ${data.size} bytes at once")
        pipe.write("download:%08x".format(java.util.Locale.ROOT, data.size).toByteArray())
        val takes = answer(30_000, {}, wantData = true).second
        if (takes != data.size) throw FastbootException("The bootloader takes $takes bytes instead of ${data.size}")
        val out = object : OutputStream() {
            val buffer = ByteArray(PIECE)
            var n = 0
            var sent = 0L
            override fun write(b: Int) = write(byteArrayOf(b.toByte()), 0, 1)
            override fun write(b: ByteArray, off: Int, len: Int) {
                var at = off
                var left = len
                while (left > 0) {
                    val part = minOf(left, PIECE - n)
                    System.arraycopy(b, at, buffer, n, part)
                    n += part
                    at += part
                    left -= part
                    if (n == PIECE) push()
                }
            }
            fun push() {
                if (n == 0) return
                // Stopping here leaves the bootloader waiting, but nothing has been written to its storage.
                if (cancelled()) throw FastbootException("Cancelled. Restart the bootloader before going on.")
                pipe.write(buffer, n)
                sent += n
                n = 0
                onProgress(sent)
            }
        }
        data.writeTo(out)
        out.push()
        if (out.sent != data.size) throw FastbootException("The file changed while it was being sent")
        answer(60_000, {})
    }

    /** What [flash] is going to do. */
    class Plan(val partition: String, val parts: List<Data>, val steps: List<String>, private val open: Closeable?) : Closeable {
        val size: Long get() = parts.sumOf { it.size }
        override fun close() { open?.close() }
    }

    /** "boot" becomes "boot_a" on phones that keep two copies of the system. */
    fun slotted(partition: String): String {
        if (partition.endsWith("_a") || partition.endsWith("_b")) return partition
        if (variable("has-slot:$partition") != "yes") return partition
        val slot = variable("current-slot")?.trimStart('_') ?: throw FastbootException("The bootloader does not say which slot is in use")
        return "${partition}_$slot"
    }

    fun plan(partition: String, file: File, disableVerity: Boolean = false): Plan {
        if (!partition.matches(Regex("[A-Za-z0-9_.-]{1,64}"))) throw FastbootException("\"$partition\" is not a partition name")
        if (file.length() == 0L) throw FastbootException("The file is empty")
        val target = slotted(partition)
        val steps = ArrayList<String>()
        if (disableVerity) {
            if (file.length() > 8 * 1024 * 1024) throw FastbootException("This file is too large for a vbmeta image")
            val image = withoutVerity(file.readBytes())
            return Plan(target, listOf(Data(image.size.toLong()) { it.write(image) }), steps, null)
        }
        val limit = minOf(maxDownload(), PART_LIMIT)
        // Partitions inside "super" have to be made as large as the new image first. Only fastbootd can do that.
        val logical = variable("is-logical:$target") == "yes"
        if (!logical && file.length() <= limit) return Plan(target, listOf(fileData(file)), steps, null)
        val image = SparseImage.open(file)
        if (logical) steps += "resize-logical-partition:$target:${image.size}"
        if (file.length() <= limit) return Plan(target, listOf(fileData(file)), steps, image)
        return Plan(target, image.split(limit).map { p -> Data(p.size) { p.writeTo(it) } }, steps, image)
    }

    private fun fileData(file: File) = Data(file.length()) { out ->
        BufferedInputStream(file.inputStream(), PIECE).use { it.copyTo(out, PIECE) }
    }

    fun maxDownload(): Long {
        val raw = variable("max-download-size")?.trim() ?: return DEFAULT_LIMIT
        val value = if (raw.startsWith("0x", true)) raw.drop(2).toLongOrNull(16) else raw.toLongOrNull()
        return value?.takeIf { it > 1024 * 1024 } ?: DEFAULT_LIMIT
    }

    fun flash(plan: Plan, onProgress: (Long) -> Unit = {}, onInfo: (String) -> Unit = {}, cancelled: () -> Boolean = { false }) {
        var before = 0L
        for (step in plan.steps) command(step, 60_000, onInfo)
        for ((i, part) in plan.parts.withIndex()) {
            send(part, { onProgress(before + it) }, cancelled)
            before += part.size
            onInfo("Writing ${plan.partition}" + if (plan.parts.size > 1) " (${i + 1} of ${plan.parts.size})" else "")
            command("flash:${plan.partition}", 10 * 60_000, onInfo)
        }
    }

    /** Starts an image once without writing it to the phone. */
    fun boot(file: File, onProgress: (Long) -> Unit = {}, cancelled: () -> Boolean = { false }) {
        if (file.length() > maxDownload()) throw FastbootException("The file is too large to be started like this")
        send(fileData(file), onProgress, cancelled)
        command("boot", 60_000)
    }

    override fun close() = pipe.close()

    companion object {
        private const val PIECE = 256 * 1024
        private const val DEFAULT_LIMIT = 256L * 1024 * 1024
        private const val PART_LIMIT = 512L * 1024 * 1024

        /** Switches off the check that only accepts the maker's own system. Same as fastboot --disable-verity --disable-verification. */
        fun withoutVerity(vbmeta: ByteArray): ByteArray {
            if (vbmeta.size < 256 || String(vbmeta, 0, 4, Charsets.ISO_8859_1) != "AVB0") throw FastbootException("This is not a vbmeta image")
            return vbmeta.copyOf().also { it[123] = (it[123].toInt() or 3).toByte() }
        }

        /** Commands that cannot change anything that matters. Everything else needs the user's yes. */
        fun isHarmless(command: String): Boolean {
            val c = command.trim()
            return c.startsWith("getvar:") || c in setOf("reboot", "reboot-bootloader", "reboot-fastboot", "reboot-recovery", "continue") ||
                c in setOf("oem device-info", "flashing get_unlock_ability", "oem get_unlock_data")
        }
    }
}
