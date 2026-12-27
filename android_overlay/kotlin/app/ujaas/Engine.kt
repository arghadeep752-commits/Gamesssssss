package app.ujaas

import android.graphics.Bitmap
import java.nio.ByteBuffer

/** The C++ photo engine. Dart owns the engine's lifetime and passes its address here. */
object Engine {
    init { System.loadLibrary("ujaas") }
    external fun load(p: Long, bm: Bitmap, space: Int): Int
    external fun renderInto(p: Long, bm: Bitmap, space: Int, sharp: Float, y0: Int, rows: Int): Int
    external fun size(p: Long): IntArray
    external fun tensor(p: Long, x0: Float, y0: Float, x1: Float, y1: Float, w: Int, h: Int, mean: FloatArray, sd: FloatArray, buf: ByteBuffer)
    external fun setBitmap(p: Long, id: Int, d: ByteArray, w: Int, h: Int, refine: Int): Int
    external fun setPatch(p: Long, id: Int, d: ByteArray, w: Int, h: Int): Int
    external fun read(p: Long, x: Int, y: Int, w: Int, h: Int, buf: ByteBuffer): Int
    external fun write(p: Long, x: Int, y: Int, w: Int, h: Int, buf: ByteBuffer, amount: Float): Int
    external fun commit(p: Long)
}
