package app.verdland.vm

import android.graphics.Bitmap
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import app.verdland.core.Keys
import app.verdland.core.Rfb
import java.nio.ByteBuffer
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** A live view of the running PC: its picture, its sound, and a way to send input. */
class ScreenLink(machine: VirtualMachine, private val withSound: Boolean, private val changed: () -> Unit) : Rfb.Listener {
    /** Guards [bitmap]. */
    val lock = Any()
    var bitmap: Bitmap? = null
        private set
    private val rfb = Rfb(machine.openScreen(), this)
    private var row = IntArray(0)
    private var track: AudioTrack? = null
    private val keyboard = Executors.newSingleThreadExecutor { Thread(it, "typing").apply { isDaemon = true } }
    private val held = LinkedHashSet<Int>()

    init {
        Thread({ rfb.run() }, "pc-screen").start()
    }

    override fun onSize(width: Int, height: Int) {
        if (width <= 0 || height <= 0) return
        synchronized(lock) {
            bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).apply { setHasAlpha(false) }
        }
        changed()
    }

    override fun onPixels(x: Int, y: Int, w: Int, h: Int, pixels: ByteBuffer) {
        if (row.size < w * h) row = IntArray(w * h)
        pixels.asIntBuffer().get(row, 0, w * h)
        for (i in 0 until w * h) row[i] = row[i] or (0xff shl 24)
        synchronized(lock) { bitmap?.setPixels(row, 0, w, x, y, w, h) }
    }

    override fun onFrame() = changed()

    override fun onSoundStart() {
        if (!withSound) return
        val format = AudioFormat.Builder().setSampleRate(Rfb.SAMPLE_RATE).setEncoding(AudioFormat.ENCODING_PCM_16BIT)
            .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).build()
        val smallest = AudioTrack.getMinBufferSize(Rfb.SAMPLE_RATE, AudioFormat.CHANNEL_OUT_STEREO, AudioFormat.ENCODING_PCM_16BIT)
        track = runCatching {
            AudioTrack.Builder()
                .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                // A quarter of a second of slack: the PC delivers sound in uneven portions.
                .setAudioFormat(format).setBufferSizeInBytes(maxOf(smallest * 2, Rfb.SAMPLE_RATE)).build().apply { play() }
        }.getOrNull()
    }

    override fun onSound(samples: ByteArray, length: Int) {
        // Never wait here: a full buffer means we are late, and the picture comes over the same line.
        track?.write(samples, 0, length, AudioTrack.WRITE_NON_BLOCKING)
    }

    override fun onSoundStop() {
        track?.run { runCatching { stop() }; release() }
        track = null
    }

    override fun onClosed() = onSoundStop()

    fun pointer(x: Int, y: Int, buttons: Int) = post { rfb.pointer(x, y, buttons) }

    fun key(code: Int, down: Boolean) = post {
        synchronized(held) { if (down) held.add(code) else held.remove(code) }
        rfb.key(code, down)
    }

    /** Types text or a key combination at a pace that a slow PC can follow. */
    fun strokes(list: List<Keys.Stroke>) = post {
        for (s in list) {
            rfb.key(s.scancode, s.down)
            TimeUnit.MILLISECONDS.sleep(12)
        }
    }

    /** Lets go of every key, so that none gets stuck when the view goes away. */
    fun releaseKeys() = post {
        val all = synchronized(held) { held.toList().also { held.clear() } }
        all.forEach { rfb.key(it, false) }
    }

    private fun post(action: () -> Unit) {
        if (!keyboard.isShutdown) runCatching { keyboard.execute(action) }
    }

    fun close() {
        releaseKeys()
        post { rfb.close() }
        keyboard.shutdown()
    }
}
