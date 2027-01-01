package app.verdland.ui

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.text.InputType
import android.view.HapticFeedbackConstants
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.PointerIcon
import android.view.View
import android.view.ViewConfiguration
import android.view.inputmethod.BaseInputConnection
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import app.verdland.core.Keys
import app.verdland.vm.ScreenLink
import app.verdland.vm.VirtualMachine
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

/** Shows the PC's screen and turns touch, mouse and keyboard into PC input. */
@SuppressLint("ViewConstructor")
class PcView(context: Context, private val interactive: Boolean) : View(context) {
    enum class TouchMode { DIRECT, TRACKPAD }

    var touchMode = TouchMode.DIRECT
    /** Called with the modifier keys that the on-screen key bar holds down for the next key. */
    var takeModifiers: () -> List<Int> = { emptyList() }
    var onThreeFingerTap: () -> Unit = {}
    /** Space at the bottom that the phone's keyboard covers. */
    var covered = 0
        set(value) { field = value; layoutPicture(); invalidate() }

    private var link: ScreenLink? = null
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG)
    private val target = RectF()
    private var zoom = 1f
    /** The point of the PC's screen in the middle of the view, from 0 to 1. */
    private var centerX = 0.5f
    private var centerY = 0.5f
    private var pcWidth = 0
    private var pcHeight = 0
    private var cursorX = 0f
    private var cursorY = 0f
    private val density = resources.displayMetrics.density
    private val slop = ViewConfiguration.get(context).scaledTouchSlop.toFloat()

    init {
        isFocusable = interactive
        isFocusableInTouchMode = interactive
        if (interactive) pointerIcon = PointerIcon.getSystemIcon(context, PointerIcon.TYPE_NULL)
    }

    fun connect(machine: VirtualMachine, sound: Boolean) {
        disconnect()
        link = runCatching { ScreenLink(machine, sound) { postInvalidateOnAnimation() } }.getOrNull()
    }

    fun disconnect() {
        link?.close()
        link = null
    }

    fun press(vararg keys: Int) { link?.strokes(Keys.press(*(takeModifiers().toIntArray() + keys))) }
    fun type(text: String) {
        val modifiers = takeModifiers()
        val strokes = Keys.type(text)
        link?.strokes(if (modifiers.isEmpty()) strokes else modifiers.map { Keys.Stroke(it, true) } + strokes + modifiers.map { Keys.Stroke(it, false) })
    }

    // ---- Picture ----

    override fun onDraw(canvas: Canvas) {
        canvas.drawColor(0xff000000.toInt())
        val l = link ?: return
        synchronized(l.lock) {
            val b = l.bitmap ?: return
            if (b.width != pcWidth || b.height != pcHeight) {
                pcWidth = b.width
                pcHeight = b.height
                cursorX = pcWidth / 2f
                cursorY = pcHeight / 2f
                layoutPicture()
            }
            canvas.drawBitmap(b, null, target, paint)
        }
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) = layoutPicture()

    private fun layoutPicture() {
        if (pcWidth == 0 || width == 0) return
        val scale = min(width / pcWidth.toFloat(), height / pcHeight.toFloat()) * zoom
        val w = pcWidth * scale
        val h = pcHeight * scale
        val free = (height - covered).toFloat()
        // While the keyboard is open, keep the place where the user types above it.
        if (covered > 0) centerY = (cursorY / pcHeight)
        val left = if (w <= width) (width - w) / 2 else (width / 2f - centerX * w).coerceIn(width - w, 0f)
        val top = if (h <= free) (free - h) / 2 else (free / 2 - centerY * h).coerceIn(free - h, 0f)
        target.set(left, top, left + w, top + h)
        if (w > width) centerX = (width / 2f - left) / w
        if (h > free) centerY = (free / 2 - top) / h
    }

    private fun pcX(x: Float) = ((x - target.left) / target.width() * pcWidth).coerceIn(0f, pcWidth - 1f)
    private fun pcY(y: Float) = ((y - target.top) / target.height() * pcHeight).coerceIn(0f, pcHeight - 1f)

    private fun zoomBy(factor: Float, x: Float, y: Float, dx: Float, dy: Float) {
        val px = (x - target.left) / target.width()
        val py = (y - target.top) / target.height()
        zoom = (zoom * factor).coerceIn(1f, 5f)
        if (zoom < 1.04f && factor < 1) zoom = 1f
        val scale = min(width / pcWidth.toFloat(), height / pcHeight.toFloat()) * zoom
        centerX = px + (width / 2f - x - dx) / (pcWidth * scale)
        centerY = py + (height / 2f - y - dy) / (pcHeight * scale)
        layoutPicture()
        invalidate()
    }

    private fun showCursor() {
        if (zoom <= 1f && covered == 0) return
        val scale = target.width() / pcWidth
        val x = target.left + cursorX * scale
        val y = target.top + cursorY * scale
        val edge = 48 * density
        val bottom = height - covered - edge
        if (x < edge || x > width - edge || y < edge || y > bottom) {
            centerX += (x - x.coerceIn(edge, width - edge)) / target.width()
            centerY += (y - y.coerceIn(edge, max(edge, bottom))) / target.height()
            layoutPicture()
            invalidate()
        }
    }

    // ---- Touch ----

    private enum class Gesture { NONE, WAITING, DRAG, MOVE, TWO, ZOOM, SCROLL, DONE }

    private var gesture = Gesture.NONE
    private var startX = 0f
    private var startY = 0f
    private var lastX = 0f
    private var lastY = 0f
    private var spread = 0f
    private var scrollRest = 0f
    private var fingers = 0
    private var lastTap = 0L
    private val longPress = Runnable {
        performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
        if (touchMode == TouchMode.DIRECT) {
            click(RIGHT)
            gesture = Gesture.DONE
        } else {
            send(LEFT)
            gesture = Gesture.DRAG
        }
    }

    private fun send(buttons: Int) { link?.pointer(cursorX.toInt(), cursorY.toInt(), buttons) }

    private fun click(button: Int) {
        send(0)
        send(button)
        send(0)
    }

    private fun centroid(e: MotionEvent, axis: Int) = (0 until e.pointerCount).map { e.getAxisValue(axis, it) }.average().toFloat()

    private fun spread(e: MotionEvent) = if (e.pointerCount < 2) 0f else hypot(e.getX(0) - e.getX(1), e.getY(0) - e.getY(1))

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(e: MotionEvent): Boolean {
        if (!interactive || pcWidth == 0) return false
        if (e.isFromSource(InputDevice.SOURCE_MOUSE)) return mouse(e)
        val x = centroid(e, MotionEvent.AXIS_X)
        val y = centroid(e, MotionEvent.AXIS_Y)
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                startX = x; startY = y; lastX = x; lastY = y
                fingers = 1
                if (touchMode == TouchMode.DIRECT) { cursorX = pcX(x); cursorY = pcY(y); send(0) }
                if (touchMode == TouchMode.TRACKPAD && e.eventTime - lastTap < 260) {
                    send(LEFT)
                    gesture = Gesture.DRAG
                } else {
                    gesture = Gesture.WAITING
                    postDelayed(longPress, 430)
                }
            }
            MotionEvent.ACTION_POINTER_DOWN -> {
                removeCallbacks(longPress)
                if (gesture == Gesture.DRAG) send(0)
                fingers = max(fingers, e.pointerCount)
                gesture = Gesture.TWO
                startX = x; startY = y; lastX = x; lastY = y
                spread = spread(e)
                scrollRest = 0f
            }
            MotionEvent.ACTION_MOVE -> {
                move(e, x, y)
                lastX = x; lastY = y
            }
            MotionEvent.ACTION_POINTER_UP -> if (gesture == Gesture.TWO) {
                when (fingers) { 2 -> if (e.pointerCount == 2) click(RIGHT); 3 -> if (e.pointerCount == 3) onThreeFingerTap() }
                gesture = Gesture.DONE
            } else gesture = Gesture.DONE
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                removeCallbacks(longPress)
                when (gesture) {
                    Gesture.WAITING -> if (e.actionMasked == MotionEvent.ACTION_UP) { click(LEFT); lastTap = e.eventTime }
                    Gesture.DRAG -> send(0)
                    else -> Unit
                }
                gesture = Gesture.NONE
                if (covered > 0) { layoutPicture(); invalidate() }
            }
        }
        return true
    }

    private fun move(e: MotionEvent, x: Float, y: Float) {
        val dx = x - lastX
        val dy = y - lastY
        val far = hypot(x - startX, y - startY) > slop
        when (gesture) {
            Gesture.WAITING -> if (far) {
                removeCallbacks(longPress)
                if (touchMode == TouchMode.DIRECT) {
                    send(LEFT) // the pointer is still where the finger went down
                    gesture = Gesture.DRAG
                } else gesture = Gesture.MOVE
            }
            Gesture.DRAG -> { follow(x, y, dx, dy); send(LEFT) }
            Gesture.MOVE -> { follow(x, y, dx, dy); send(0) }
            Gesture.TWO -> {
                val s = spread(e)
                if (abs(s - spread) > slop * 1.6f) { gesture = Gesture.ZOOM; spread = s }
                else if (far) gesture = if (zoom > 1f) Gesture.ZOOM else Gesture.SCROLL
            }
            Gesture.ZOOM -> if (e.pointerCount >= 2) {
                val s = max(1f, spread(e))
                zoomBy(s / max(1f, spread), lastX, lastY, dx, dy)
                spread = s
            }
            Gesture.SCROLL -> {
                scrollRest += dy
                val step = 22 * density
                while (abs(scrollRest) >= step) {
                    send(if (scrollRest > 0) WHEEL_UP else WHEEL_DOWN)
                    send(0)
                    scrollRest -= if (scrollRest > 0) step else -step
                }
            }
            Gesture.NONE, Gesture.DONE -> Unit
        }
    }

    private fun follow(x: Float, y: Float, dx: Float, dy: Float) {
        if (touchMode == TouchMode.DIRECT) {
            cursorX = pcX(x)
            cursorY = pcY(y)
        } else {
            // Slow movements are precise, fast ones cross the screen.
            val gain = 1f + min(1.6f, hypot(dx, dy) / (14 * density))
            val scale = pcWidth / target.width() * gain
            cursorX = (cursorX + dx * scale).coerceIn(0f, pcWidth - 1f)
            cursorY = (cursorY + dy * scale).coerceIn(0f, pcHeight - 1f)
            showCursor()
        }
    }

    // ---- A real mouse and keyboard ----

    private fun mouse(e: MotionEvent): Boolean {
        cursorX = pcX(e.x)
        cursorY = pcY(e.y)
        var buttons = 0
        if (e.buttonState and MotionEvent.BUTTON_PRIMARY != 0) buttons = buttons or LEFT
        if (e.buttonState and MotionEvent.BUTTON_TERTIARY != 0) buttons = buttons or 2
        if (e.buttonState and (MotionEvent.BUTTON_SECONDARY or MotionEvent.BUTTON_BACK) != 0) buttons = buttons or RIGHT
        if (e.actionMasked == MotionEvent.ACTION_SCROLL) {
            val v = e.getAxisValue(MotionEvent.AXIS_VSCROLL)
            send(if (v > 0) WHEEL_UP else WHEEL_DOWN)
        }
        send(buttons)
        return true
    }

    override fun onGenericMotionEvent(e: MotionEvent) =
        if (interactive && pcWidth > 0 && e.isFromSource(InputDevice.SOURCE_MOUSE)) mouse(e) else super.onGenericMotionEvent(e)

    override fun onHoverEvent(e: MotionEvent) =
        if (interactive && pcWidth > 0 && e.isFromSource(InputDevice.SOURCE_MOUSE)) mouse(e) else super.onHoverEvent(e)

    /** Keys of a real keyboard go through as they are, so shortcuts and games work. */
    fun hardwareKey(e: KeyEvent): Boolean {
        if (e.isSystem && e.keyCode != KeyEvent.KEYCODE_MENU) return false
        val code = Keys.fromLinux(e.scanCode)
        if (e.scanCode == 0 || code == 0) return if (e.action == KeyEvent.ACTION_DOWN) softKey(e) else true
        link?.key(code, e.action == KeyEvent.ACTION_DOWN)
        return true
    }

    private fun softKey(e: KeyEvent): Boolean {
        when (e.keyCode) {
            KeyEvent.KEYCODE_DEL -> press(Keys.BACKSPACE)
            KeyEvent.KEYCODE_FORWARD_DEL -> press(Keys.DELETE)
            KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> press(Keys.ENTER)
            KeyEvent.KEYCODE_TAB -> press(Keys.TAB)
            KeyEvent.KEYCODE_ESCAPE -> press(Keys.ESC)
            KeyEvent.KEYCODE_DPAD_LEFT -> press(Keys.LEFT)
            KeyEvent.KEYCODE_DPAD_RIGHT -> press(Keys.RIGHT)
            KeyEvent.KEYCODE_DPAD_UP -> press(Keys.UP)
            KeyEvent.KEYCODE_DPAD_DOWN -> press(Keys.DOWN)
            else -> if (e.unicodeChar != 0) type(String(Character.toChars(e.unicodeChar))) else return false
        }
        return true
    }

    // ---- The phone's keyboard ----

    override fun onCheckIsTextEditor() = interactive

    override fun onCreateInputConnection(info: EditorInfo): InputConnection {
        // A plain text field without suggestions: most keyboards then send letters one by one.
        info.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS or InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD
        info.imeOptions = EditorInfo.IME_FLAG_NO_EXTRACT_UI or EditorInfo.IME_FLAG_NO_FULLSCREEN or EditorInfo.IME_ACTION_NONE
        return object : BaseInputConnection(this, false) {
            /** Text that the keyboard may still change, and that the PC already shows. */
            private var composing = ""

            private fun replace(text: String) {
                val same = composing.commonPrefixWith(text)
                repeat(composing.length - same.length) { press(Keys.BACKSPACE) }
                if (text.length > same.length) type(text.substring(same.length))
            }

            override fun setComposingText(text: CharSequence, position: Int): Boolean {
                replace(text.toString())
                composing = text.toString()
                return true
            }

            override fun commitText(text: CharSequence, position: Int): Boolean {
                replace(text.toString())
                composing = ""
                return true
            }

            override fun finishComposingText(): Boolean {
                composing = ""
                return true
            }

            override fun deleteSurroundingText(before: Int, after: Int): Boolean {
                repeat(before) { press(Keys.BACKSPACE) }
                repeat(after) { press(Keys.DELETE) }
                return true
            }

            override fun performEditorAction(action: Int): Boolean {
                press(Keys.ENTER)
                return true
            }

            override fun sendKeyEvent(e: KeyEvent): Boolean {
                if (e.action == KeyEvent.ACTION_DOWN) softKey(e)
                return true
            }
        }
    }

    private companion object {
        const val LEFT = 1
        const val RIGHT = 4
        const val WHEEL_UP = 8
        const val WHEEL_DOWN = 16
    }
}
