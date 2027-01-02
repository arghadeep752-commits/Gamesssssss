package com.arghadeep.jodi

import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.max
import kotlin.math.roundToInt

/** A picture that the user took over from ChatGPT. */
internal class Picture(val name: String, val width: Int, val height: Int, val small: String, val link: String?)

internal object Images {
	/** Claude takes about 150,000 characters per answer, so the copy for Claude stays below that. */
	private const val SMALL_BYTES = 95_000

	class Shape(val mime: String, val width: Int, val height: Int)

	/** Null when this is not a picture. */
	fun shape(bytes: ByteArray): Shape? {
		val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
		BitmapFactory.decodeByteArray(bytes, 0, bytes.size, o)
		val mime = o.outMimeType ?: return null
		return if (o.outWidth > 0 && o.outHeight > 0) Shape(mime, o.outWidth, o.outHeight) else null
	}

	/** Puts the picture into the gallery in full quality and returns its name. */
	fun save(context: Context, bytes: ByteArray, mime: String): String {
		val ending = when (mime) {
			"image/png" -> "png"
			"image/webp" -> "webp"
			"image/gif" -> "gif"
			else -> "jpg"
		}
		val name = "chatgpt-${SimpleDateFormat("yyyyMMdd-HHmmss-SSS", Locale.US).format(Date())}.$ending"
		val values = ContentValues().apply {
			put(MediaStore.Images.Media.DISPLAY_NAME, name)
			put(MediaStore.Images.Media.MIME_TYPE, mime)
			put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Jodi")
			put(MediaStore.Images.Media.IS_PENDING, 1)
		}
		val files = context.contentResolver
		val uri = files.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values) ?: throw IOException("no place in the gallery")
		try {
			(files.openOutputStream(uri) ?: throw IOException("cannot write")).use { it.write(bytes) }
			files.update(uri, ContentValues().apply { put(MediaStore.Images.Media.IS_PENDING, 0) }, null, null)
		} catch (e: Exception) {
			files.delete(uri, null, null)
			throw e
		}
		return name
	}

	/** A smaller JPEG for Claude, as base64. */
	fun small(bytes: ByteArray, shape: Shape): String {
		val long = max(shape.width, shape.height)
		var step = 1
		while (long / (step * 2) >= 1024) step *= 2
		val rough = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = step })
			?: throw IOException("cannot read the picture")
		var side = 1024
		while (true) {
			val k = minOf(1f, side.toFloat() / max(rough.width, rough.height))
			val w = max(1, (rough.width * k).roundToInt())
			val h = max(1, (rough.height * k).roundToInt())
			// White below see-through pictures, because JPEG would turn them black.
			val page = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
			Canvas(page).apply {
				drawColor(Color.WHITE)
				drawBitmap(Bitmap.createScaledBitmap(rough, w, h, true), 0f, 0f, null)
			}
			for (quality in intArrayOf(85, 72, 60)) {
				val out = ByteArrayOutputStream()
				page.compress(Bitmap.CompressFormat.JPEG, quality, out)
				if (out.size() <= SMALL_BYTES || side <= 320 && quality == 60) return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
			}
			side = (side * 0.75f).roundToInt()
		}
	}
}
