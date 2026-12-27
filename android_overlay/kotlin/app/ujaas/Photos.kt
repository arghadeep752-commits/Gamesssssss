package app.ujaas

import android.content.ContentValues
import android.content.Context
import android.graphics.*
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import androidx.exifinterface.media.ExifInterface
import java.io.File
import java.io.FileOutputStream
import java.util.Locale
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

object Photos {
    private val RAW = setOf("dng", "cr2", "cr3", "crw", "nef", "nrw", "arw", "srf", "sr2", "raf", "orf", "rw2", "pef", "srw", "3fr", "fff", "iiq", "mrw", "x3f", "erf", "kdc", "dcr", "mos", "raw", "rwl", "gpr")
    fun isRaw(name: String) = name.substringAfterLast('.', "").lowercase(Locale.US) in RAW

    private fun displayName(c: Context, u: Uri): String {
        if (u.scheme == "file") return File(u.path ?: "photo.jpg").name
        try { c.contentResolver.query(u, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0)?.let { n -> return n } } } catch (_: Exception) {}
        val ext = android.webkit.MimeTypeMap.getSingleton().getExtensionFromMimeType(c.contentResolver.getType(u) ?: "image/jpeg") ?: "jpg"
        return "photo.$ext"
    }

    /** Copies one picture into the library folder and reads what the camera recorded about it. */
    fun import(c: Context, u: Uri, dir: File, id: String): Map<String, Any?>? {
        val name = displayName(c, u); val ext = name.substringAfterLast('.', "jpg").lowercase(Locale.US).filter { it.isLetterOrDigit() }.ifEmpty { "jpg" }
        val out = File(dir, "$id.$ext")
        try {
            val s = if (u.scheme == "file") File(u.path!!).inputStream() else c.contentResolver.openInputStream(u)
            (s ?: return null).use { i -> FileOutputStream(out).use { i.copyTo(it, 1 shl 18) } }
        } catch (e: Exception) { out.delete(); return null }
        return describe(out, name)
    }

    fun describe(f: File, name: String): Map<String, Any?>? {
        val raw = isRaw(f.name); val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        if (!f.name.endsWith(".uj16")) BitmapFactory.decodeFile(f.path, o)
        if (o.outWidth <= 0 && !raw && !f.name.endsWith(".uj16")) { f.delete(); return null }
        val m = HashMap<String, Any?>(); m["path"] = f.path; m["name"] = name; m["raw"] = raw; m["size"] = f.length(); m["w"] = o.outWidth; m["h"] = o.outHeight
        try {
            val x = ExifInterface(f.path); fun s(t: String) = x.getAttribute(t)?.trim()?.ifEmpty { null }
            m["make"] = s(ExifInterface.TAG_MAKE); m["model"] = s(ExifInterface.TAG_MODEL); m["lens"] = s(ExifInterface.TAG_LENS_MODEL)
            m["focal"] = x.getAttributeDouble(ExifInterface.TAG_FOCAL_LENGTH, 0.0); m["focal35"] = x.getAttributeInt(ExifInterface.TAG_FOCAL_LENGTH_IN_35MM_FILM, 0)
            m["aperture"] = x.getAttributeDouble(ExifInterface.TAG_F_NUMBER, 0.0); m["shutter"] = x.getAttributeDouble(ExifInterface.TAG_EXPOSURE_TIME, 0.0)
            m["iso"] = x.getAttributeInt(ExifInterface.TAG_PHOTOGRAPHIC_SENSITIVITY, 0); m["bias"] = x.getAttributeDouble(ExifInterface.TAG_EXPOSURE_BIAS_VALUE, 0.0)
            m["date"] = s(ExifInterface.TAG_DATETIME_ORIGINAL) ?: s(ExifInterface.TAG_DATETIME); m["copyright"] = s(ExifInterface.TAG_COPYRIGHT); m["artist"] = s(ExifInterface.TAG_ARTIST)
            x.latLong?.let { m["lat"] = it[0]; m["lon"] = it[1] }
            if (x.rotationDegrees % 180 != 0) { val w = m["w"]; m["w"] = m["h"]; m["h"] = w }
        } catch (_: Exception) {}
        return m
    }

    /** Decodes upright in 8-bit sRGB or Display P3, no larger than maxPixels. */
    fun decode(f: File, maxPixels: Long): Bitmap {
        var bm: Bitmap
        if (Build.VERSION.SDK_INT >= 28 && !isRaw(f.name)) {
            bm = ImageDecoder.decodeBitmap(ImageDecoder.createSource(f)) { d, i, _ ->
                d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE; d.isMutableRequired = false
                val wide = i.colorSpace?.isWideGamut == true; d.setTargetColorSpace(ColorSpace.get(if (wide) ColorSpace.Named.DISPLAY_P3 else ColorSpace.Named.SRGB))
                val px = i.size.width.toLong() * i.size.height
                if (px > maxPixels) { val k = Math.sqrt(maxPixels.toDouble() / px); d.setTargetSize((i.size.width * k).toInt(), (i.size.height * k).toInt()) }
            }
        } else {
            val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }; BitmapFactory.decodeFile(f.path, o)
            var s = 1; while (o.outWidth.toLong() * o.outHeight / (s * s) > maxPixels) s *= 2
            bm = BitmapFactory.decodeFile(f.path, BitmapFactory.Options().apply { inSampleSize = s; if (Build.VERSION.SDK_INT >= 26) inPreferredColorSpace = ColorSpace.get(ColorSpace.Named.SRGB) }) ?: throw IllegalStateException("This file could not be read as a photo")
            val r = try { ExifInterface(f.path).rotationDegrees } catch (_: Exception) { 0 }
            if (r != 0) bm = Bitmap.createBitmap(bm, 0, 0, bm.width, bm.height, Matrix().apply { postRotate(r.toFloat()) }, true)
        }
        return if (bm.config == Bitmap.Config.ARGB_8888) bm else bm.copy(Bitmap.Config.ARGB_8888, false)
    }

    fun loadInto(p: Long, path: String, maxPixels: Long): IntArray {
        val bm = decode(File(path), maxPixels); val wide = Build.VERSION.SDK_INT >= 26 && bm.colorSpace == ColorSpace.get(ColorSpace.Named.DISPLAY_P3)
        val r = Engine.load(p, bm, if (wide) 1 else 0); bm.recycle(); check(r == 0) { "The photo could not be opened" }; return Engine.size(p)
    }

    /** Renders the edit at full quality in strips, adds the watermark, and encodes it. */
    fun export(c: Context, p: Long, a: Map<String, Any?>, progress: (Double) -> Unit): Map<String, Any?> {
        val w = a["w"] as Int; val h = a["h"] as Int; val fmt = a["format"] as String; val q = a["quality"] as Int; val space = a["space"] as Int; val sharp = (a["sharp"] as Double).toFloat()
        val cs = ColorSpace.get(when (space) { 1 -> ColorSpace.Named.DISPLAY_P3; 2 -> ColorSpace.Named.ADOBE_RGB; else -> ColorSpace.Named.SRGB })
        val bm = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888, false, cs)
        var y = 0; val step = max(64, min(512, 3_000_000 / w)); while (y < h) { val n = min(step, h - y); check(Engine.renderInto(p, bm, space, sharp, y, n) == 0) { "Rendering failed" }; y += n; progress(0.9 * y / h) }
        val border = (a["border"] as? Double) ?: 0.0
        var out = bm
        if (border > 0) { val b = (min(w, h) * border).roundToInt(); out = Bitmap.createBitmap(w + 2 * b, h + 2 * b, Bitmap.Config.ARGB_8888, false, cs); Canvas(out).apply { drawColor((a["borderColor"] as Number).toInt()); drawBitmap(bm, b.toFloat(), b.toFloat(), null) }; bm.recycle() }
        (a["watermark"] as? String)?.takeIf { it.isNotBlank() }?.let { mark(c, out, it, a) }
        val tmp = File(c.cacheDir, "export.tmp"); FileOutputStream(tmp).use { s ->
            val f = when (fmt) { "png" -> Bitmap.CompressFormat.PNG; "webp" -> if (Build.VERSION.SDK_INT >= 30) (if (q >= 100) Bitmap.CompressFormat.WEBP_LOSSLESS else Bitmap.CompressFormat.WEBP_LOSSY) else @Suppress("DEPRECATION") Bitmap.CompressFormat.WEBP; else -> Bitmap.CompressFormat.JPEG }
            check(out.compress(f, q, s)) { "Encoding failed" }
        }
        val ow = out.width; val oh = out.height; out.recycle(); copyExif(a, tmp, ow, oh); progress(0.97)
        val mime = when (fmt) { "png" -> "image/png"; "webp" -> "image/webp"; else -> "image/jpeg" }
        return publish(c, tmp, a["name"] as String, mime, (a["share"] as? Boolean) == true).also { tmp.delete() }
    }

    private fun mark(c: Context, bm: Bitmap, text: String, a: Map<String, Any?>) {
        val size = min(bm.width, bm.height) * ((a["markSize"] as? Double) ?: 0.035).toFloat(); val pad = size * 1.1f; val pos = (a["markPos"] as? Int) ?: 8
        val pt = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; alpha = (255 * ((a["markOpacity"] as? Double) ?: 0.8)).toInt(); textSize = size
            typeface = try { Typeface.createFromAsset(c.assets, "flutter_assets/assets/fonts/AnekLatin-Medium.ttf") } catch (_: Exception) { Typeface.SANS_SERIF }; setShadowLayer(size * .12f, 0f, 0f, 0x66000000) }
        val tw = pt.measureText(text); val fm = pt.fontMetrics; val col = pos % 3; val row = pos / 3
        val x = when (col) { 0 -> pad; 1 -> (bm.width - tw) / 2; else -> bm.width - tw - pad }; val y = when (row) { 0 -> pad - fm.ascent; 1 -> bm.height / 2f - (fm.ascent + fm.descent) / 2; else -> bm.height - pad - fm.descent }
        Canvas(bm).drawText(text, x, y, pt)
    }

    private val KEEP = arrayOf(ExifInterface.TAG_MAKE, ExifInterface.TAG_MODEL, ExifInterface.TAG_LENS_MAKE, ExifInterface.TAG_LENS_MODEL, ExifInterface.TAG_FOCAL_LENGTH, ExifInterface.TAG_FOCAL_LENGTH_IN_35MM_FILM, ExifInterface.TAG_F_NUMBER, ExifInterface.TAG_EXPOSURE_TIME, ExifInterface.TAG_PHOTOGRAPHIC_SENSITIVITY, ExifInterface.TAG_EXPOSURE_BIAS_VALUE, ExifInterface.TAG_METERING_MODE, ExifInterface.TAG_FLASH, ExifInterface.TAG_DATETIME, ExifInterface.TAG_DATETIME_ORIGINAL, ExifInterface.TAG_DATETIME_DIGITIZED, ExifInterface.TAG_OFFSET_TIME_ORIGINAL)
    private val GPS = arrayOf(ExifInterface.TAG_GPS_LATITUDE, ExifInterface.TAG_GPS_LATITUDE_REF, ExifInterface.TAG_GPS_LONGITUDE, ExifInterface.TAG_GPS_LONGITUDE_REF, ExifInterface.TAG_GPS_ALTITUDE, ExifInterface.TAG_GPS_ALTITUDE_REF)
    private fun copyExif(a: Map<String, Any?>, f: File, w: Int, h: Int) {
        try {
            val o = ExifInterface(f.path); val mode = a["metadata"] as? String ?: "all"; if (mode == "none") return
            if (mode == "all") { val s = ExifInterface(a["source"] as String); for (t in KEEP) s.getAttribute(t)?.let { o.setAttribute(t, it) }; if (a["location"] == true) for (t in GPS) s.getAttribute(t)?.let { o.setAttribute(t, it) } }
            (a["artist"] as? String)?.takeIf { it.isNotBlank() }?.let { o.setAttribute(ExifInterface.TAG_ARTIST, it) }; (a["copyright"] as? String)?.takeIf { it.isNotBlank() }?.let { o.setAttribute(ExifInterface.TAG_COPYRIGHT, it) }
            (a["caption"] as? String)?.takeIf { it.isNotBlank() }?.let { o.setAttribute(ExifInterface.TAG_IMAGE_DESCRIPTION, it) }
            o.setAttribute(ExifInterface.TAG_ORIENTATION, "1"); o.setAttribute(ExifInterface.TAG_PIXEL_X_DIMENSION, "$w"); o.setAttribute(ExifInterface.TAG_PIXEL_Y_DIMENSION, "$h"); o.setAttribute(ExifInterface.TAG_SOFTWARE, "Ujaas"); o.saveAttributes()
        } catch (_: Exception) {}
    }

    /** Puts a finished file into Pictures/Ujaas, or into the share cache. */
    fun publish(c: Context, f: File, name: String, mime: String, share: Boolean): Map<String, Any?> {
        val size = f.length()
        if (share) { val d = File(c.cacheDir, "share").apply { mkdirs() }; val o = File(d, name); f.copyTo(o, true); return mapOf("path" to o.path, "mime" to mime, "bytes" to size) }
        if (Build.VERSION.SDK_INT >= 29) {
            val v = ContentValues().apply { put(MediaStore.Images.Media.DISPLAY_NAME, name); put(MediaStore.Images.Media.MIME_TYPE, mime); put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Ujaas"); put(MediaStore.Images.Media.IS_PENDING, 1) }
            val u = c.contentResolver.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), v) ?: throw IllegalStateException("The gallery did not accept the file")
            c.contentResolver.openOutputStream(u)!!.use { o -> f.inputStream().use { it.copyTo(o, 1 shl 18) } }; v.clear(); v.put(MediaStore.Images.Media.IS_PENDING, 0); c.contentResolver.update(u, v, null, null)
            return mapOf("uri" to u.toString(), "mime" to mime, "bytes" to size)
        }
        @Suppress("DEPRECATION") val d = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "Ujaas").apply { mkdirs() }
        var o = File(d, name); var i = 2; while (o.exists()) { o = File(d, name.substringBeforeLast('.') + "-$i." + name.substringAfterLast('.')); i++ }; f.copyTo(o)
        android.media.MediaScannerConnection.scanFile(c, arrayOf(o.path), arrayOf(mime), null); return mapOf("path" to o.path, "mime" to mime, "bytes" to size)
    }

    /** Small rendered copy for the library grid. */
    fun thumb(p: Long, w: Int, h: Int, path: String) { val b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); check(Engine.renderInto(p, b, 0, 0f, 0, h) == 0); val t = File("$path.tmp"); FileOutputStream(t).use { @Suppress("DEPRECATION") b.compress(Bitmap.CompressFormat.WEBP, 82, it) }; t.renameTo(File(path)); b.recycle() }
    fun quickThumb(src: String, path: String, dim: Int): Boolean {
        return try { val b = decode(File(src), 1_600_000); val k = min(1f, dim / max(b.width, b.height).toFloat()); val s = Bitmap.createScaledBitmap(b, max(1, (b.width * k).toInt()), max(1, (b.height * k).toInt()), true); FileOutputStream(path).use { @Suppress("DEPRECATION") s.compress(Bitmap.CompressFormat.WEBP, 82, it) }; true } catch (_: Throwable) { false }
    }
}
