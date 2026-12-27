package com.arghadeep.taar.engine

import java.io.Closeable
import java.io.File
import java.io.IOException
import java.io.OutputStream
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Reads a disk image, plain or in Android's sparse format, and cuts it into sparse images that are
 * small enough for the bootloader. Each part covers the whole partition and skips what is in the others.
 */
class SparseImage private constructor(
    private val file: RandomAccessFile,
    private val blockSize: Int,
    private val totalBlocks: Long,
    private val chunks: List<Chunk>,
) : Closeable {
    private class Chunk(val type: Int, val blocks: Long, val at: Long, val fill: Int = 0)

    /** Size of the image once it is written to the phone. */
    val size: Long get() = totalBlocks * blockSize

    class Part internal constructor(private val image: SparseImage, private val first: Long, private val list: List<Chunk0>) {
        /** Exactly what [writeTo] writes. The bootloader is told this number before the data comes. */
        val size: Long = FILE_HEADER + list.sumOf {
            CHUNK_HEADER + when (it.type) { RAW -> it.blocks * image.blockSize; FILL -> 4L; else -> 0L }
        } + (if (first > 0) CHUNK_HEADER else 0) + (if (first + list.sumOf { it.blocks } < image.totalBlocks) CHUNK_HEADER else 0)

        fun writeTo(out: OutputStream) = image.write(out, first, list)
    }

    internal class Chunk0(val type: Int, val blocks: Long, val at: Long, val fill: Int)

    fun split(maxSize: Long): List<Part> {
        val fixed = FILE_HEADER + 2L * CHUNK_HEADER
        val room = maxSize - fixed
        if (room < CHUNK_HEADER + blockSize) throw IOException("The bootloader takes too little data at once")
        val parts = ArrayList<Part>()
        var list = ArrayList<Chunk0>()
        var used = 0L
        var first = 0L
        var block = 0L
        fun finish() {
            if (list.any { it.type != SKIP }) parts += Part(this, first, list)
            list = ArrayList()
            used = 0
            first = block
        }
        for (c in chunks) {
            if (c.type != RAW) {
                if (used + CHUNK_HEADER + 4 > room) finish()
                list += Chunk0(c.type, c.blocks, c.at, c.fill)
                used += CHUNK_HEADER + 4
                block += c.blocks
                continue
            }
            var left = c.blocks
            var at = c.at
            while (left > 0) {
                val fit = (room - used - CHUNK_HEADER) / blockSize
                if (fit <= 0) {
                    finish()
                    continue
                }
                val n = minOf(fit, left)
                list += Chunk0(RAW, n, at, 0)
                used += CHUNK_HEADER + n * blockSize
                block += n
                at += n * blockSize
                left -= n
            }
        }
        finish()
        return parts
    }

    private fun write(out: OutputStream, first: Long, list: List<Chunk0>) {
        val covered = list.sumOf { it.blocks }
        val after = totalBlocks - first - covered
        val count = list.size + (if (first > 0) 1 else 0) + (if (after > 0) 1 else 0)
        out.write(
            little(FILE_HEADER).putInt(MAGIC).putShort(1).putShort(0).putShort(FILE_HEADER.toShort())
                .putShort(CHUNK_HEADER.toShort()).putInt(blockSize).putInt(totalBlocks.toInt()).putInt(count).putInt(0).array(),
        )
        fun head(type: Int, blocks: Long, data: Long) = out.write(
            little(CHUNK_HEADER).putShort(type.toShort()).putShort(0).putInt(blocks.toInt()).putInt((CHUNK_HEADER + data).toInt()).array(),
        )
        if (first > 0) head(SKIP, first, 0)
        val buffer = ByteArray(256 * 1024)
        for (c in list) when (c.type) {
            RAW -> {
                var left = c.blocks * blockSize
                head(RAW, c.blocks, left)
                file.seek(c.at)
                while (left > 0) {
                    val want = minOf(left, buffer.size.toLong()).toInt()
                    val n = file.read(buffer, 0, want)
                    if (n < 0) {
                        // A plain image may end in the middle of its last block.
                        if (left >= blockSize) throw IOException("The image file is shorter than expected")
                        buffer.fill(0, 0, left.toInt())
                        out.write(buffer, 0, left.toInt())
                        left = 0
                    } else {
                        out.write(buffer, 0, n)
                        left -= n
                    }
                }
            }
            FILL -> {
                head(FILL, c.blocks, 4)
                out.write(little(4).putInt(c.fill).array())
            }
            else -> head(SKIP, c.blocks, 0)
        }
        if (after > 0) head(SKIP, after, 0)
    }

    override fun close() = file.close()

    companion object {
        const val MAGIC = 0xED26FF3A.toInt()
        private const val RAW = 0xCAC1
        private const val FILL = 0xCAC2
        private const val SKIP = 0xCAC3
        private const val CRC = 0xCAC4
        private const val FILE_HEADER = 28
        private const val CHUNK_HEADER = 12
        private const val BLOCK = 4096

        private fun little(size: Int) = ByteBuffer.allocate(size).order(ByteOrder.LITTLE_ENDIAN)

        fun isSparse(file: File): Boolean = file.length() >= FILE_HEADER && file.inputStream().use {
            val b = ByteArray(4)
            it.read(b) == 4 && ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN).getInt() == MAGIC
        }

        fun open(source: File): SparseImage {
            val sparse = isSparse(source)
            val f = RandomAccessFile(source, "r")
            try {
                return if (sparse) readSparse(f) else readPlain(f)
            } catch (e: Throwable) {
                f.close()
                throw e
            }
        }

        private fun readSparse(f: RandomAccessFile): SparseImage {
            val h = ByteArray(FILE_HEADER).also { f.readFully(it) }
            val b = ByteBuffer.wrap(h).order(ByteOrder.LITTLE_ENDIAN)
            b.getInt()
            if (b.getShort().toInt() != 1) throw IOException("Unknown version of the sparse image format")
            b.getShort()
            val headerSize = b.getShort().toInt() and 0xffff
            val chunkHeader = b.getShort().toInt() and 0xffff
            val blockSize = b.getInt()
            val total = b.getInt().toLong() and 0xffffffffL
            val count = b.getInt()
            if (headerSize < FILE_HEADER || chunkHeader < CHUNK_HEADER || blockSize < 1024 || blockSize % 4 != 0) {
                throw IOException("The sparse image is damaged")
            }
            val chunks = ArrayList<Chunk>()
            var at = headerSize.toLong()
            var blocks = 0L
            repeat(count) {
                f.seek(at)
                val c = ByteBuffer.wrap(ByteArray(CHUNK_HEADER).also { f.readFully(it) }).order(ByteOrder.LITTLE_ENDIAN)
                val type = c.getShort().toInt() and 0xffff
                c.getShort()
                val n = c.getInt().toLong() and 0xffffffffL
                val size = c.getInt().toLong() and 0xffffffffL
                val data = at + chunkHeader
                when (type) {
                    RAW -> {
                        if (size != chunkHeader + n * blockSize || at + size > f.length()) throw IOException("The sparse image is damaged or incomplete")
                        chunks += Chunk(RAW, n, data)
                    }
                    FILL -> {
                        f.seek(data)
                        val v = ByteArray(4).also { f.readFully(it) }
                        chunks += Chunk(FILL, n, 0, ByteBuffer.wrap(v).order(ByteOrder.LITTLE_ENDIAN).getInt())
                    }
                    SKIP -> chunks += Chunk(SKIP, n, 0)
                    CRC -> Unit
                    else -> throw IOException("The sparse image is damaged")
                }
                if (type != CRC) blocks += n
                at += size
            }
            if (blocks != total) throw IOException("The sparse image is damaged or incomplete")
            return SparseImage(f, blockSize, total, chunks)
        }

        /** Blocks that repeat one value, mostly zeros, are sent as four bytes. */
        private fun readPlain(f: RandomAccessFile): SparseImage {
            val length = f.length()
            val chunks = ArrayList<Chunk>()
            val buffer = ByteArray(BLOCK * 256)
            var type = 0
            var fill = 0
            var start = 0L
            var block = 0L
            fun add() {
                if (block > start) chunks += Chunk(type, block - start, start * BLOCK, fill)
                start = block
            }
            f.seek(0)
            while (block * BLOCK < length) {
                val want = minOf(buffer.size.toLong(), length - block * BLOCK).toInt()
                f.readFully(buffer, 0, want)
                val blocks = (want + BLOCK - 1) / BLOCK
                buffer.fill(0, want, blocks * BLOCK)
                for (i in 0 until blocks) {
                    val same = sameValue(buffer, i * BLOCK)
                    val t = if (same) FILL else RAW
                    val v = if (same) ByteBuffer.wrap(buffer, i * BLOCK, 4).order(ByteOrder.LITTLE_ENDIAN).getInt() else 0
                    if (t != type || v != fill) {
                        add()
                        type = t
                        fill = v
                    }
                    block++
                }
            }
            add()
            return SparseImage(f, BLOCK, block, chunks)
        }

        private fun sameValue(b: ByteArray, at: Int): Boolean {
            for (i in at + 4 until at + BLOCK) if (b[i] != b[i - 4]) return false
            return true
        }
    }
}
