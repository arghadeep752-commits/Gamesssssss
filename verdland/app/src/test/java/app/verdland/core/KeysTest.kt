package app.verdland.core

import app.verdland.core.Keys.Stroke
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class KeysTest {
    private fun tap(code: Int) = listOf(Stroke(code, true), Stroke(code, false))

    @Test fun `types plain and shifted letters`() {
        assertEquals(tap(0x1e), Keys.type("a"))
        assertEquals(listOf(Stroke(Keys.SHIFT, true)) + tap(0x1e) + Stroke(Keys.SHIFT, false), Keys.type("A"))
        assertEquals(tap(Keys.ENTER), Keys.type("\r\n"))
        assertEquals(tap(0x2b), Keys.type("\\"))
        assertEquals(tap(0x35), Keys.type("/"))
    }

    @Test fun `every printable character of an English keyboard has a key`() {
        for (c in ' '..'~') assertTrue("$c", Keys.type("$c").none { it.scancode == Keys.ALT })
    }

    @Test fun `types other letters by their number and lets go of every key`() {
        for (text in listOf("é", "ß", "हिन्दी", "😀")) {
            val down = mutableSetOf<Int>()
            for (s in Keys.type(text)) if (s.down) assertTrue(down.add(s.scancode)) else assertTrue(down.remove(s.scancode))
            assertTrue(down.isEmpty())
        }
        val e = Keys.type("é")
        assertEquals(Stroke(Keys.ALT, true), e.first())
        assertEquals(Stroke(Keys.ALT, false), e.last())
    }

    @Test fun `knows function keys and key combinations`() {
        assertEquals(listOf(0x3b, 0x44, 0x57, 0x58), listOf(1, 10, 11, 12).map(Keys::function))
        assertEquals(listOf(Stroke(1, true), Stroke(2, true), Stroke(2, false), Stroke(1, false)), Keys.press(1, 2))
    }
}
