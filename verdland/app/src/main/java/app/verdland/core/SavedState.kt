package app.verdland.core

import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer

/**
 * The file that holds a suspended PC.
 *
 * QEMU 11.1 lets a processor's 32-bit event counters (PMEVCNTRn_EL0) run past 32 bits, saves them like
 * that, and then refuses the whole file because such a value cannot be put back. Windows uses these
 * counters, and they are about to overflow most of the time. [repair] drops the extra bits, which is
 * what the processor itself does when a counter is read.
 */
object SavedState {
    /** The processors are stored behind the memory, close to the end of the file. */
    private const val TAIL = 16L shl 20
    private const val COUNTERS = 31
    /** QEMU's name for PMEVCNTR0_EL0: op0 3, op1 3, CRn 14, CRm 8, op2 0. The others follow it. */
    const val FIRST_COUNTER = 0x603000000013DF40L
    private const val LOW = 0xFFFFFFFFL

    /** Returns how many counters had to be corrected. */
    fun repair(file: File): Int = RandomAccessFile(file, "rw").use { f ->
        val start = maxOf(0, f.length() - TAIL)
        val bytes = ByteArray((f.length() - start).toInt())
        f.seek(start)
        f.readFully(bytes)
        val b = ByteBuffer.wrap(bytes)
        var repaired = 0
        var at = 0
        while (at <= bytes.size - 8) {
            if (bytes[at] != 0x60.toByte() || b.getLong(at) != FIRST_COUNTER) { at++; continue }
            // A processor's registers: their number, all their names in rising order, then all their values.
            var first = at
            while (first >= 12 && isRegister(b.getLong(first - 8)) && b.getLong(first - 8) < b.getLong(first)) first -= 8
            val count = if (first >= 4) b.getInt(first - 4) else 0
            val index = (at - first) / 8
            if (count in index + 1..4096 && first + count * 16L <= bytes.size) {
                for (i in index until minOf(count, index + COUNTERS)) {
                    if (b.getLong(first + i * 8) !in FIRST_COUNTER until FIRST_COUNTER + COUNTERS) break
                    val value = first + (count + i) * 8
                    if (b.getLong(value) and LOW.inv() == 0L) continue
                    f.seek(start + value)
                    f.writeLong(b.getLong(value) and LOW)
                    repaired++
                }
            }
            at += 8
        }
        repaired
    }

    private fun isRegister(name: Long) = (name ushr 56).let { it == 0x40L || it == 0x60L }
}
