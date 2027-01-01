package app.verdland.core

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.File

class SavedStateTest {
    @get:Rule val folder = TemporaryFolder()

    private val names = listOf(0x4030000000138000, 0x603000000013DF11, SavedState.FIRST_COUNTER, SavedState.FIRST_COUNTER + 1, 0x603000000013DF7F)

    private fun state(vararg processors: List<Long>): ByteArray = ByteArrayOutputStream().also { o ->
        DataOutputStream(o).run {
            write(ByteArray(5000) { it.toByte() })
            // The same number in Windows' own memory means nothing.
            writeLong(SavedState.FIRST_COUNTER)
            write(ByteArray(5000) { -1 })
            for (p in processors) {
                writeInt(names.size)
                names.forEach(::writeLong)
                p.forEach(::writeLong)
                write(ByteArray(33) { 7 })
            }
        }
    }.toByteArray()

    private fun file(b: ByteArray): File = folder.newFile().apply { writeBytes(b) }

    @Test fun countersLoseTheBitsThatDoNotFit() {
        val f = file(state(listOf(-1, -2, 0x1000659C9, 5, -3), listOf(1, 2, 0xFFF572A6, 0x7_0000_0001, 1L shl 40)))
        assertEquals(2, SavedState.repair(f))
        assertArrayEquals(state(listOf(-1, -2, 0x659C9, 5, -3), listOf(1, 2, 0xFFF572A6, 1, 1L shl 40)), f.readBytes())
        assertEquals(0, SavedState.repair(f))
    }

    @Test fun anythingElseStaysAsItIs() {
        for (b in listOf(ByteArray(0), ByteArray(7), state(), state(listOf(9, 9, 9, 9, 9)))) {
            val f = file(b)
            assertEquals(0, SavedState.repair(f))
            assertArrayEquals(b, f.readBytes())
        }
    }
}

/** Repairs a real saved state: java … app.verdland.core.RepairState <file> */
object RepairState {
    @JvmStatic fun main(a: Array<String>) = println("repaired ${SavedState.repair(File(a[0]))}")
}
