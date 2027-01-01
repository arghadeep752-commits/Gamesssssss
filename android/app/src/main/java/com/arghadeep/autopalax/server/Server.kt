package com.arghadeep.autopalax.server

import android.annotation.SuppressLint
import android.app.UiAutomation
import android.content.Context
import android.content.pm.ApplicationInfo
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.os.Binder
import android.os.Build
import android.os.Bundle
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.os.Parcel
import android.os.ParcelFileDescriptor
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import android.view.InputDevice
import android.view.InputEvent
import android.view.KeyCharacterMap
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.Surface
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import android.accessibilityservice.AccessibilityServiceInfo
import com.arghadeep.autopalax.BuildConfig
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

/** Carries out what the app asks for. */
@SuppressLint("PrivateApi", "DiscouragedPrivateApi", "BlockedPrivateApi")
internal class Server(private val context: Context, private val app: Int) : IPalax.Stub() {
    private val input = Hidden.service("input", "android.hardware.input.IInputManager")
    private val inject = input.javaClass.getMethod("injectInputEvent", InputEvent::class.java, Int::class.java)
    private val setDisplay = InputEvent::class.java.getMethod("setDisplayId", Int::class.java)
    private val windows = Hidden.service("window", "android.view.IWindowManager")
    private var screen: VirtualDisplay? = null
    private var awake: PowerManager.WakeLock? = null
    @Volatile private var panelOff = false

    /** Nobody but the app gets an answer. */
    override fun onTransact(code: Int, data: Parcel, reply: Parcel?, flags: Int): Boolean {
        if (Binder.getCallingUid() != app) throw SecurityException("Not for you")
        return super.onTransact(code, data, reply, flags)
    }

    override fun version() = BuildConfig.VERSION_CODE

    /** The user has Auto Palax switched on, so the app should come back when Android ends it. */
    @Volatile var wanted = true
        private set

    override fun on(value: Boolean) {
        wanted = value
        if (!value) closeScreen()
    }

    // ------------------------------------------------------------ the hidden screen

    @Synchronized
    override fun openScreen(width: Int, height: Int, dpi: Int, surface: Surface?): Int {
        screen?.let {
            it.surface = surface
            return it.display.displayId
        }
        // From Android 13 on, the screen stays on and unlocked while the phone itself is locked.
        val best = BASE or TRUSTED or OWN_GROUP or ALWAYS_UNLOCKED or NO_TOUCH_SOUND or (if (Build.VERSION.SDK_INT >= 34) OWN_FOCUS else 0)
        for (flags in listOf(best, BASE)) {
            try {
                val made = manager().createVirtualDisplay("Auto Palax", width, height, dpi, surface, flags) ?: continue
                screen = made
                Log.i(Main.TAG, "Hidden screen ${made.display.displayId}, ${width}x$height, flags $flags")
                if (flags == best) keepOn(made.display.displayId)
                keyboardOn(made.display.displayId, false)
                return made.display.displayId
            } catch (e: Exception) {
                Log.w(Main.TAG, "No hidden screen with flags $flags: $e")
            }
        }
        return -1
    }

    private fun manager(): DisplayManager =
        DisplayManager::class.java.getDeclaredConstructor(Context::class.java).apply { isAccessible = true }.newInstance(context)

    /** A screen with its own power would go to sleep after a while, like a phone that nobody touches. */
    @Suppress("DEPRECATION")
    private fun keepOn(display: Int) {
        runCatching {
            val power = context.getSystemService(PowerManager::class.java)
            val make = PowerManager::class.java.getMethod("newWakeLock", Int::class.java, String::class.java, Int::class.java)
            awake = (make.invoke(power, PowerManager.SCREEN_BRIGHT_WAKE_LOCK, "AutoPalax:screen", display) as PowerManager.WakeLock).apply {
                setReferenceCounted(false)
                acquire()
            }
        }.onFailure { Log.w(Main.TAG, "The hidden screen may fall asleep: $it") }
    }

    override fun screen(): Int = screen?.display?.displayId ?: -1

    override fun setSurface(surface: Surface?) {
        screen?.surface = surface
    }

    @Synchronized
    override fun closeScreen() {
        runCatching { awake?.release() }
        awake = null
        screen?.release()
        screen = null
    }

    override fun start(display: Int, words: Array<String>): String =
        run("cmd", "activity", "start-activity", "--user", "${app / 100_000}", "--display", "$display", *words)

    override fun stopApp(name: String) {
        run("cmd", "activity", "force-stop", "--user", "${app / 100_000}", name)
    }

    fun startService() {
        run("cmd", "activity", "start-foreground-service", "--user", "${app / 100_000}", "-n", "${BuildConfig.APPLICATION_ID}/.PalaxService")
    }

    private fun run(vararg command: String): String {
        val process = ProcessBuilder(*command).redirectErrorStream(true).start()
        process.outputStream.close()
        val text = StringBuilder()
        val reader = Thread { runCatching { process.inputStream.bufferedReader().forEachLine { synchronized(text) { text.append(it).append('\n') } } } }
        reader.start()
        if (!process.waitFor(20, TimeUnit.SECONDS)) process.destroy()
        reader.join(1000)
        return synchronized(text) { text.toString().trim() }
    }

    // ------------------------------------------------------------ fingers and keys

    override fun gesture(display: Int, fingers: Int, points: FloatArray, times: IntArray): Boolean {
        val ids = Array(fingers) { i -> MotionEvent.PointerProperties().apply { id = i; toolType = MotionEvent.TOOL_TYPE_FINGER } }
        val at = Array(fingers) { MotionEvent.PointerCoords().apply { pressure = 1f; size = 1f } }
        val down = SystemClock.uptimeMillis()

        fun place(ms: Int) {
            var next = times.indexOfFirst { it >= ms }
            if (next < 0) next = times.size - 1
            val before = maxOf(next - 1, 0)
            val length = times[next] - times[before]
            val part = if (length <= 0) 1f else (ms - times[before]) / length.toFloat()
            for (f in 0 until fingers) {
                fun value(i: Int, axis: Int) = points[(i * fingers + f) * 2 + axis]
                at[f].x = value(before, 0) + (value(next, 0) - value(before, 0)) * part
                at[f].y = value(before, 1) + (value(next, 1) - value(before, 1)) * part
            }
        }

        fun send(action: Int, count: Int, wait: Boolean): Boolean {
            val event = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, count, ids, at, 0, 0, 1f, 1f, 0, 0, InputDevice.SOURCE_TOUCHSCREEN, 0)
            try {
                return send(event, display, wait)
            } finally {
                event.recycle()
            }
        }

        fun second(action: Int) = action or (1 shl MotionEvent.ACTION_POINTER_INDEX_SHIFT)

        place(0)
        if (!send(MotionEvent.ACTION_DOWN, 1, true)) return false
        if (fingers == 2) send(second(MotionEvent.ACTION_POINTER_DOWN), 2, true)
        val end = times.last()
        while (true) {
            val now = (SystemClock.uptimeMillis() - down).toInt()
            if (now >= end) break
            place(now)
            send(MotionEvent.ACTION_MOVE, fingers, false)
            SystemClock.sleep(8)
        }
        place(end)
        send(MotionEvent.ACTION_MOVE, fingers, true)
        if (fingers == 2) send(second(MotionEvent.ACTION_POINTER_UP), 2, true)
        return send(MotionEvent.ACTION_UP, 1, true)
    }

    override fun touch(display: Int, event: MotionEvent) {
        event.source = InputDevice.SOURCE_TOUCHSCREEN
        send(event, display, false)
    }

    private fun send(event: InputEvent, display: Int, wait: Boolean): Boolean {
        setDisplay.invoke(event, display)
        return inject.invoke(input, event, if (wait) 2 else 0) as Boolean
    }

    override fun key(display: Int, code: Int): Boolean {
        val now = SystemClock.uptimeMillis()
        fun event(action: Int) = KeyEvent(now, SystemClock.uptimeMillis(), action, code, 0, 0, KeyCharacterMap.VIRTUAL_KEYBOARD, 0, 0, InputDevice.SOURCE_KEYBOARD)
        return send(event(KeyEvent.ACTION_DOWN), display, true) && send(event(KeyEvent.ACTION_UP), display, true)
    }

    override fun type(display: Int, text: String, add: Boolean): String {
        val field = roots(display).firstNotNullOfOrNull { (_, root) -> root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT) }
        if (field != null && field.isEditable) {
            val old = if (add && !field.isShowingHintText) field.text?.toString().orEmpty() else ""
            val value = Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, old + text) }
            if (field.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, value)) return ""
        }
        // Fields that are drawn by the app itself only hear keys, and keys exist for plain letters alone.
        val keys = KeyCharacterMap.load(KeyCharacterMap.VIRTUAL_KEYBOARD).getEvents(text.toCharArray())
            ?: return "No text field has the cursor. Tap the field first."
        if (field == null) return "No text field has the cursor. Tap the field first."
        if (!add) {
            key(display, KeyEvent.KEYCODE_MOVE_END)
            repeat(minOf(field.text?.length ?: 0, 200)) { key(display, KeyEvent.KEYCODE_DEL) }
        }
        for (event in keys) if (!send(event, display, true)) return "The field did not take the text."
        return ""
    }

    // ------------------------------------------------------------ reading the screen

    private val eyes: UiAutomation by lazy {
        val thread = HandlerThread("eyes").apply { start() }
        val connection = Class.forName("android.app.UiAutomationConnection").getDeclaredConstructor().apply { isAccessible = true }.newInstance()
        val made = UiAutomation::class.java
            .getDeclaredConstructor(Looper::class.java, Class.forName("android.app.IUiAutomationConnection")).apply { isAccessible = true }
            .newInstance(thread.looper, connection)
        // Screen readers and other helpers of the user go on working.
        UiAutomation::class.java.getMethod("connect", Int::class.java).invoke(made, UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES)
        made.serviceInfo = made.serviceInfo.apply {
            flags = flags or AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS or AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS
        }
        made
    }

    /** The windows of a screen with their content, the top one first. */
    private fun roots(display: Int): List<Pair<AccessibilityWindowInfo, AccessibilityNodeInfo>> {
        val all = eyes.windowsOnAllDisplays.get(display).orEmpty()
        return all.sortedByDescending { it.layer }.mapNotNull { w -> w.root?.let { w to it } }
    }

    override fun apps(display: Int): Array<String> =
        roots(display).filter { it.first.type == AccessibilityWindowInfo.TYPE_APPLICATION }.mapNotNull { it.second.packageName?.toString() }.distinct().toTypedArray()

    override fun read(display: Int, scale: Float): String {
        val list = roots(display).filter { display != 0 || it.first.type != AccessibilityWindowInfo.TYPE_SYSTEM }
        return Reading.describe(list.map { it.second }, scale)
    }

    override fun settle(quietMs: Int, maxMs: Int) {
        try {
            eyes.waitForIdle(quietMs.toLong(), maxMs.toLong())
        } catch (_: TimeoutException) {
            // Something moves all the time, a playing video for example.
        }
    }

    // ------------------------------------------------------------ the phone's own screen

    override fun shot(): ParcelFileDescriptor {
        val (read, write) = ParcelFileDescriptor.createPipe()
        Thread {
            ParcelFileDescriptor.AutoCloseOutputStream(write).use { out ->
                runCatching {
                    val process = ProcessBuilder("screencap", "-p").start()
                    process.inputStream.copyTo(out)
                    process.waitFor()
                }
            }
        }.start()
        return read
    }

    override fun dark(on: Boolean): Boolean = try {
        // Newer versions keep these in another place, and do not need it: there the hidden screen goes on under the lock screen.
        val control = Class.forName("android.view.SurfaceControl")
        val panels = (runCatching {
            val numbers = control.getMethod("getPhysicalDisplayIds").invoke(null) as LongArray
            numbers.map { control.getMethod("getPhysicalDisplayToken", Long::class.java).invoke(null, it) as IBinder? }
        }.getOrNull() ?: listOf(control.getMethod("getInternalDisplayToken").invoke(null) as IBinder?)).filterNotNull()
        for (panel in panels) control.getMethod("setDisplayPowerMode", IBinder::class.java, Int::class.java).invoke(null, panel, if (on) 0 else 2)
        panelOff = on && panels.isNotEmpty()
        panels.isNotEmpty()
    } catch (e: Throwable) {
        Log.w(Main.TAG, "The panel does not switch: $e")
        false
    }

    override fun wake() {
        key(0, KeyEvent.KEYCODE_WAKEUP)
        run("wm", "dismiss-keyguard")
    }

    override fun keyboardOn(display: Int, show: Boolean) {
        if (Build.VERSION.SDK_INT < 31) return
        // 1: on the phone's own screen. 2: nowhere, so that no keyboard pops up over what the user does.
        runCatching { windows.javaClass.getMethod("setDisplayImePolicy", Int::class.java, Int::class.java).invoke(windows, display, if (show) 1 else 2) }
            .onFailure { Log.w(Main.TAG, "Keyboard: $it") }
    }

    // ------------------------------------------------------------ the end

    /** Without the app nobody would switch the panel on again. */
    fun appGone() {
        if (panelOff) dark(false)
        screen?.surface = null
    }

    fun appStopped(): Boolean = try {
        val info = context.packageManager.getApplicationInfo(BuildConfig.APPLICATION_ID, 0)
        info.flags and ApplicationInfo.FLAG_STOPPED != 0
    } catch (_: Exception) {
        true
    }

    fun appRemoved(): Boolean = runCatching { context.packageManager.getApplicationInfo(BuildConfig.APPLICATION_ID, 0) }.isFailure

    override fun restart(apk: String) {
        if (!apk.startsWith("/data/app/") || !apk.endsWith(".apk") || apk.contains('\'')) return
        ProcessBuilder("sh", "-c", "sleep 1; ${command(apk, app)}").start()
        quit()
    }

    override fun quit() {
        Thread { SystemClock.sleep(200); leave() }.start()
    }

    fun leave(): Nothing {
        if (panelOff) dark(false)
        closeScreen()
        end()
    }

    companion object {
        /** Starts the helper, free from the connection that starts it. */
        fun command(apk: String, uid: Int) =
            "CLASSPATH='$apk' setsid app_process /system/bin --nice-name=auto_palax com.arghadeep.autopalax.server.Main $uid </dev/null >$LOG 2>&1 &"

        const val LOG = "/data/local/tmp/auto_palax.log"

        // Flags of DisplayManager, most of them not in the public list.
        private const val BASE = DisplayManager.VIRTUAL_DISPLAY_FLAG_PUBLIC or DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY or (1 shl 6)
        private const val TRUSTED = 1 shl 10
        private const val OWN_GROUP = 1 shl 11
        private const val ALWAYS_UNLOCKED = 1 shl 12
        private const val NO_TOUCH_SOUND = 1 shl 13
        private const val OWN_FOCUS = 1 shl 14
    }
}
