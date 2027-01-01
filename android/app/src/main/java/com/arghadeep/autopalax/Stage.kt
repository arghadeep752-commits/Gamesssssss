package com.arghadeep.autopalax

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.media.Image
import android.media.ImageReader
import android.os.Handler
import android.os.HandlerThread
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.util.DisplayMetrics
import android.view.Display
import android.view.MotionEvent
import android.view.PixelCopy
import android.view.Surface
import com.arghadeep.autopalax.server.IPalax
import kotlinx.coroutines.flow.MutableStateFlow
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.math.max
import kotlin.math.min

/** Something that cannot be done, with words for Claude. */
class Refused(message: String) : IOException(message)

/** Where Claude touched, for the ring on the screen. */
data class Touch(val x: Float, val y: Float, val at: Long)

/**
 * The screen on which Alight Motion runs. Normally a hidden one that only Claude and this app see. On
 * phones that cannot show apps on a second screen it is the phone's own screen.
 */
class Stage(private val context: Context, private val store: Store, private val changed: () -> Unit) {
    val width: Int
    val height: Int
    private val dpi: Int
    /** How much smaller than the real screen the pictures for Claude are. */
    val scale: Float

    init {
        val real = DisplayMetrics()
        @Suppress("DEPRECATION")
        context.getSystemService(DisplayManager::class.java).getDisplay(Display.DEFAULT_DISPLAY).getRealMetrics(real)
        width = min(real.widthPixels, real.heightPixels)
        height = max(real.widthPixels, real.heightPixels)
        dpi = real.densityDpi
        scale = max(1f, height / LONGEST.toFloat())
    }

    /** -1: closed, 0: the phone's own screen, otherwise the hidden one. */
    @Volatile var display = -1
        private set
    val hidden get() = display > 0
    val canHide get() = !store.mainOnly && context.packageManager.hasSystemFeature("android.software.activities_on_secondary_displays")
    val lastTouch = MutableStateFlow<Touch?>(null)

    private val thread = HandlerThread("stage").apply { start() }
    private val handler = Handler(thread.looper)
    private var reader: ImageReader? = null
    private var latest: Image? = null
    private var latestAt = 0L
    /** The view in the app, while somebody looks at it. */
    private var viewer: Surface? = null

    fun helper(): IPalax = Helper.live.value
        ?: throw Refused("The hidden screen is off, so Alight Motion cannot be reached. Ask the user to open Auto Palax on the phone and tap \"Turn on\" in the setup list.")

    // ------------------------------------------------------------ opening and closing

    @Synchronized
    fun open(): Int {
        val helper = helper()
        if (display >= 0) return display
        display = if (canHide) helper.openScreen(width, height, dpi, target()) else 0
        if (display < 0) display = 0
        helper.keyboardOn(display, viewer != null || display == 0)
        changed()
        return display
    }

    /** The helper is new or gone. A hidden screen from before is found again by [open]. */
    @Synchronized
    fun helperChanged() {
        display = -1
        synchronized(this) { latest?.close(); latest = null }
        changed()
    }

    @Synchronized
    fun close() {
        if (hidden) runCatching { Helper.live.value?.closeScreen() }
        display = -1
        latest?.close()
        latest = null
        reader?.close()
        reader = null
        changed()
    }

    private fun target(): Surface = viewer ?: reader().surface

    private fun reader(): ImageReader = reader ?: ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 3).also { made ->
        made.setOnImageAvailableListener({ source ->
            synchronized(this) {
                if (reader !== source) return@synchronized
                latest?.close()
                latest = null
                latest = runCatching { source.acquireLatestImage() }.getOrNull()
                latestAt = SystemClock.uptimeMillis()
            }
        }, handler)
        reader = made
    }

    /** Shows the hidden screen in the app, or stops that. Alight Motion does not notice. */
    @Synchronized
    fun show(surface: Surface?) {
        if (viewer === surface) return
        viewer = surface
        if (!hidden) return
        latest?.close()
        latest = null
        latestAt = 0
        runCatching {
            Helper.live.value?.setSurface(target())
            Helper.live.value?.keyboardOn(display, surface != null)
        }
    }

    // ------------------------------------------------------------ pictures

    fun picture(): Bitmap {
        val helper = helper()
        if (display < 0) throw Refused(CLOSED)
        if (!hidden) {
            return ParcelFileDescriptor.AutoCloseInputStream(helper.shot()).use { BitmapFactory.decodeStream(it) }
                ?: throw Refused("The phone gave no picture of its screen. It may be locked.")
        }
        synchronized(this) { viewer }?.let { copy(it)?.let { picture -> return picture } }
        // Right after a change the first picture takes a moment.
        val until = SystemClock.uptimeMillis() + 2500
        while (SystemClock.uptimeMillis() < until) {
            synchronized(this) { latest?.let { return toBitmap(it) } }
            SystemClock.sleep(40)
        }
        // Nothing has moved since the change, so ask for the picture again.
        synchronized(this) {
            helper.setSurface(null)
            helper.setSurface(target())
        }
        SystemClock.sleep(700)
        synchronized(this) { latest?.let { return toBitmap(it) } }
        throw Refused("The hidden screen shows no picture. If the phone is locked, ask the user to unlock it once, or call open_alight_motion.")
    }

    private fun copy(from: Surface): Bitmap? {
        if (!from.isValid) return null
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val done = CountDownLatch(1)
        var ok = false
        runCatching {
            PixelCopy.request(from, bitmap, { ok = it == PixelCopy.SUCCESS; done.countDown() }, handler)
            done.await(2, TimeUnit.SECONDS)
        }
        return bitmap.takeIf { ok }
    }

    private fun toBitmap(image: Image): Bitmap {
        val plane = image.planes[0]
        val padded = plane.rowStride / plane.pixelStride
        plane.buffer.rewind()
        val whole = Bitmap.createBitmap(padded, image.height, Bitmap.Config.ARGB_8888).apply { copyPixelsFromBuffer(plane.buffer) }
        return if (padded == image.width) whole else Bitmap.createBitmap(whole, 0, 0, image.width, image.height)
    }

    // ------------------------------------------------------------ Alight Motion

    fun installed(): Boolean = context.packageManager.getLaunchIntentForPackage(MOTION) != null

    fun motionVersion(): String? = runCatching { context.packageManager.getPackageInfo(MOTION, 0).versionName }.getOrNull()

    /** True when Alight Motion, or something it has opened, is on the stage. */
    fun running(): Boolean = display >= 0 && runCatching { helper().apps(display).any { it == MOTION } }.getOrDefault(false)

    fun launch(restart: Boolean) {
        val helper = helper()
        val main = context.packageManager.getLaunchIntentForPackage(MOTION)?.component
            ?: throw Refused("Alight Motion is not installed. Ask the user to install it from the Play Store.")
        open()
        if (restart) {
            helper.stopApp(MOTION)
            SystemClock.sleep(400)
        }
        start(main)
        if (arrives(8_000)) return
        // An Alight Motion that is open on the phone's own screen may not want to move.
        helper.stopApp(MOTION)
        SystemClock.sleep(500)
        val said = start(main)
        if (arrives(12_000)) return
        if (hidden) {
            val elsewhere = runCatching { helper.apps(0).contains(MOTION) }.getOrDefault(false)
            if (elsewhere || said.contains("display", true)) {
                store.mainOnly = true
                close()
                open()
                start(main)
                if (arrives(12_000)) return
            }
        }
        throw Refused("Alight Motion did not open. Android said: ${said.take(300)}")
    }

    private fun start(what: ComponentName): String =
        helper().start(display, arrayOf("-a", Intent.ACTION_MAIN, "-c", Intent.CATEGORY_LAUNCHER, "-n", what.flattenToString(), "-f", NEW_TASK))

    private fun arrives(ms: Long): Boolean {
        val until = SystemClock.uptimeMillis() + ms
        while (SystemClock.uptimeMillis() < until) {
            if (running()) {
                changed()
                return true
            }
            SystemClock.sleep(300)
        }
        return false
    }

    /** Makes sure that a touch lands in Alight Motion and nowhere else. */
    fun guard(): IPalax {
        val helper = helper()
        if (display < 0) throw Refused(CLOSED)
        val top = helper.apps(display).firstOrNull() ?: throw Refused(if (hidden) CLOSED else "Alight Motion is not on the screen. Call open_alight_motion.")
        if (top == "com.android.vending") throw Refused("Google Play is open. Buying and installing is up to the user. Go back with do_steps and the key \"back\".")
        if (!hidden && top !in AROUND) throw Refused("The user has another app on the screen now. Call open_alight_motion to go on, or ask the user first.")
        return helper
    }

    fun gesture(fingers: Int, points: FloatArray, times: IntArray) {
        val helper = guard()
        lastTouch.value = Touch(points[0], points[1], SystemClock.uptimeMillis())
        if (!helper.gesture(display, fingers, points, times)) throw Refused("Android did not take the touch. Take a screenshot and try again.")
    }

    /** The user's own finger on the view in the app. */
    fun touch(event: MotionEvent) {
        if (hidden) runCatching { Helper.live.value?.touch(display, event) }
    }

    fun back() {
        if (hidden) runCatching { Helper.live.value?.key(display, android.view.KeyEvent.KEYCODE_BACK) }
    }

    companion object {
        const val MOTION = "com.alightcreative.motion"
        const val CLOSED = "Alight Motion is not open. Call open_alight_motion."
        const val NEW_TASK = "0x10000000"
        private const val LONGEST = 1620
        /** What may come up around Alight Motion: permission questions, file pickers and share lists. */
        private val AROUND = setOf(
            MOTION, BuildConfig.APPLICATION_ID, "android", "com.android.intentresolver",
            "com.android.permissioncontroller", "com.google.android.permissioncontroller", "com.android.packageinstaller",
            "com.android.documentsui", "com.google.android.documentsui",
            "com.android.providers.media.module", "com.google.android.providers.media.module",
        )
    }
}
