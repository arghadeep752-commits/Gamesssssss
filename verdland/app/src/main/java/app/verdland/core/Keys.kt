package app.verdland.core

/**
 * Keyboard tables. Scan codes are the ones a PC keyboard sends; codes with an 0xE0
 * prefix have bit 7 set, which is how the VNC key extension writes them.
 */
object Keys {
    const val ESC = 0x01
    const val BACKSPACE = 0x0e
    const val TAB = 0x0f
    const val ENTER = 0x1c
    const val CTRL = 0x1d
    const val SHIFT = 0x2a
    const val ALT = 0x38
    const val SPACE = 0x39
    const val CAPS = 0x3a
    const val WIN = 0xdb
    const val MENU = 0xdd
    const val UP = 0xc8
    const val LEFT = 0xcb
    const val RIGHT = 0xcd
    const val DOWN = 0xd0
    const val HOME = 0xc7
    const val END = 0xcf
    const val PAGE_UP = 0xc9
    const val PAGE_DOWN = 0xd1
    const val INSERT = 0xd2
    const val DELETE = 0xd3
    private const val PAD_PLUS = 0x4e

    fun function(n: Int) = if (n <= 10) 0x3a + n else 0x57 + n - 11

    private const val PLAIN = "1234567890-=\u0000\u0000qwertyuiop[]\u0000\u0000asdfghjkl;'`\u0000\\zxcvbnm,./"
    private const val SHIFTED = "!@#$%^&*()_+\u0000\u0000QWERTYUIOP{}\u0000\u0000ASDFGHJKL:\"~\u0000|ZXCVBNM<>?"
    private val PAD = intArrayOf(0x52, 0x4f, 0x50, 0x51, 0x4b, 0x4c, 0x4d, 0x47, 0x48, 0x49)

    /** A key going down (or up) on the PC. */
    data class Stroke(val scancode: Int, val down: Boolean)

    fun press(vararg codes: Int) = codes.map { Stroke(it, true) } + codes.reversed().map { Stroke(it, false) }

    /**
     * The key strokes that type [text] on a US keyboard, which is the one Verdland sets
     * up. Every other character goes in by its code: Alt, numpad plus, hex digits.
     */
    fun type(text: String): List<Stroke> = text.replace("\r\n", "\n").flatMap { c ->
        when {
            c == '\n' -> press(ENTER)
            c == '\t' -> press(TAB)
            c == ' ' || c == '\u00a0' -> press(SPACE)
            c == '\u0000' -> emptyList()
            c in PLAIN -> press(PLAIN.indexOf(c) + 2)
            c in SHIFTED -> press(SHIFT, SHIFTED.indexOf(c) + 2)
            c < ' ' -> emptyList()
            else -> listOf(Stroke(ALT, true)) + press(PAD_PLUS) + Integer.toHexString(c.code).flatMap { d ->
                press(if (d.isDigit()) PAD[d - '0'] else PLAIN.indexOf(d) + 2)
            } + Stroke(ALT, false)
        }
    }

    /** A Linux key code, as Android reports it for a real keyboard, to a scan code; 0 if there is none. */
    fun fromLinux(code: Int): Int = when (code) {
        in 1..88 -> code
        else -> LINUX[code] ?: 0
    }

    private val LINUX = mapOf(
        96 to 0x9c, 97 to 0x9d, 98 to 0xb5, 99 to 0xb7, 100 to 0xb8, 102 to HOME, 103 to UP, 104 to PAGE_UP, 105 to LEFT,
        106 to RIGHT, 107 to END, 108 to DOWN, 109 to PAGE_DOWN, 110 to INSERT, 111 to DELETE, 119 to 0xc6,
        125 to WIN, 126 to 0xdc, 127 to MENU, 139 to MENU, 183 to 0x64, 184 to 0x65, 185 to 0x66,
    )
}
