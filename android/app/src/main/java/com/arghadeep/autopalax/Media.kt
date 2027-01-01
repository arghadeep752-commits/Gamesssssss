package com.arghadeep.autopalax

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.Paint
import android.graphics.RectF
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

/** Videos, pictures and sounds on the phone. */
class Media(private val context: Context) {
    enum class Kind(val letter: Char, val table: Uri, val path: String) {
        VIDEO('v', MediaStore.Video.Media.EXTERNAL_CONTENT_URI, "content://media/external/video/media/"),
        IMAGE('i', MediaStore.Images.Media.EXTERNAL_CONTENT_URI, "content://media/external/images/media/"),
        AUDIO('a', MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, "content://media/external/audio/media/"),
    }

    class Item(val kind: Kind, val id: Long, val name: String, val folder: String, val size: Long, val added: Long, val width: Int, val height: Int, val ms: Long) {
        val address get() = kind.path + id
        val line get() = buildString {
            append(kind.letter).append(id).append("  ").append(name)
            if (width > 0) append("  ${width}x$height")
            if (ms > 0) append("  ").append(seconds(ms)).append(" s")
            append("  ").append(Job.size(size)).append("  in ").append(folder.trimEnd('/').ifEmpty { "the storage" }).append("\n    ").append(address)
        }
    }

    fun list(kinds: List<Kind>, query: String, limit: Int): List<Item> = kinds.flatMap { read(it, query, limit) }.sortedByDescending { it.added }.take(limit)

    private fun read(kind: Kind, query: String, limit: Int, id: Long? = null): List<Item> {
        val columns = buildList {
            add(MediaStore.MediaColumns._ID); add(MediaStore.MediaColumns.DISPLAY_NAME); add(MediaStore.MediaColumns.RELATIVE_PATH)
            add(MediaStore.MediaColumns.SIZE); add(MediaStore.MediaColumns.DATE_ADDED); add(MediaStore.MediaColumns.WIDTH); add(MediaStore.MediaColumns.HEIGHT)
            if (kind != Kind.IMAGE) add(MediaStore.MediaColumns.DURATION)
        }
        val where = when {
            id != null -> "${MediaStore.MediaColumns._ID} = ?" to arrayOf("$id")
            query.isNotEmpty() -> "${MediaStore.MediaColumns.DISPLAY_NAME} LIKE ? OR ${MediaStore.MediaColumns.RELATIVE_PATH} LIKE ?" to arrayOf("%$query%", "%$query%")
            else -> null to null
        }
        val out = ArrayList<Item>()
        context.contentResolver.query(kind.table, columns.toTypedArray(), where.first, where.second, "${MediaStore.MediaColumns.DATE_ADDED} DESC")?.use { c ->
            while (c.moveToNext() && out.size < limit) {
                out += Item(
                    kind, c.getLong(0), c.getString(1).orEmpty(), c.getString(2).orEmpty(), c.getLong(3), c.getLong(4),
                    c.getInt(5), c.getInt(6), if (kind == Kind.IMAGE) 0 else c.getLong(7),
                )
            }
        }
        return out
    }

    fun find(id: String): Item {
        val kind = Kind.entries.firstOrNull { it.letter == id.firstOrNull() }
        val number = id.drop(1).toLongOrNull()
        if (kind == null || number == null) throw Refused("\"$id\" is not an id from list_media.")
        return read(kind, "", 1, number).firstOrNull() ?: throw Refused("There is no media with the id $id any more.")
    }

    // ------------------------------------------------------------ looking

    class Look(val text: String, val picture: Bitmap?)

    fun look(item: Item, fromS: Double, toS: Double?, frames: Int): Look = when (item.kind) {
        Kind.AUDIO -> Look(item.line + "\nThis is a sound. Use analyze_sound.", null)
        Kind.IMAGE -> {
            val picture = ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, Uri.parse(item.address))) { decoder, info, _ ->
                decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                val by = max(1f, max(info.size.width, info.size.height) / 1400f)
                decoder.setTargetSize((info.size.width / by).roundToInt().coerceAtLeast(1), (info.size.height / by).roundToInt().coerceAtLeast(1))
            }
            Look(item.line, picture)
        }
        Kind.VIDEO -> video(item, fromS, toS, frames)
    }

    private fun video(item: Item, fromS: Double, toS: Double?, frames: Int): Look {
        val reader = MediaMetadataRetriever()
        try {
            reader.setDataSource(context, Uri.parse(item.address))
            fun number(key: Int) = reader.extractMetadata(key)?.toDoubleOrNull() ?: 0.0
            val length = number(MediaMetadataRetriever.METADATA_KEY_DURATION).toLong()
            val turned = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION).toInt() % 180 != 0
            var w = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH).toInt().coerceAtLeast(1)
            var h = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT).toInt().coerceAtLeast(1)
            if (turned) w = h.also { h = w }
            val count = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_FRAME_COUNT)
            val sound = reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes"

            val from = (fromS * 1000).toLong().coerceIn(0, max(0, length - 1))
            val to = toS?.let { (it * 1000).toLong() }?.coerceIn(from, length) ?: length
            // Not the very last moment, where many files have no frame.
            val last = max(from, min(to, length - 60))
            val times = if (frames == 1) listOf(from) else (0 until frames).map { from + (last - from) * it / (frames - 1) }
            val sheet = Sheet(w, h, times.size)
            for ((i, ms) in times.withIndex()) {
                sheet.put(i, reader.getScaledFrameAtTime(ms * 1000, MediaMetadataRetriever.OPTION_CLOSEST, sheet.cellW, sheet.cellH), "${seconds(ms)} s")
            }
            val rate = if (count > 0 && length > 0) ", ${String.format(Locale.ROOT, "%.1f", count * 1000 / length)} fps" else ""
            return Look("${item.line}\n${w}x$h, ${seconds(length)} s$rate, ${if (sound) "with sound" else "no sound"}", sheet.bitmap)
        } catch (e: RuntimeException) {
            throw Refused("This video cannot be read: ${e.message}")
        } finally {
            reader.release()
        }
    }

    /** Several frames in one picture, each with its time. */
    private class Sheet(w: Int, h: Int, count: Int) {
        private val columns = ceil(sqrt(count.toDouble() * h / w)).toInt().coerceIn(1, count)
        private val rows = ceil(count / columns.toDouble()).toInt()
        private val by = min(1500f / (columns * w), 1500f / (rows * h)).coerceAtMost(1f)
        val cellW = max(2, (w * by).toInt())
        val cellH = max(2, (h * by).toInt())
        val bitmap: Bitmap = Bitmap.createBitmap(columns * (cellW + 4) - 4, rows * (cellH + 4) - 4, Bitmap.Config.ARGB_8888)
        private val canvas = Canvas(bitmap).apply { drawColor(Color.rgb(90, 90, 90)) }
        private val ink = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textSize = 20f }
        private val shade = Paint().apply { color = 0xB0000000.toInt() }

        fun put(i: Int, frame: Bitmap?, label: String) {
            val x = (i % columns) * (cellW + 4f)
            val y = (i / columns) * (cellH + 4f)
            if (frame != null) canvas.drawBitmap(frame, null, RectF(x, y, x + cellW, y + cellH), null)
            canvas.drawRect(x, y + cellH - 28, x + ink.measureText(label) + 14, y + cellH, shade)
            canvas.drawText(if (frame == null) "$label: no frame" else label, x + 7, y + cellH - 8, ink)
        }
    }

    // ------------------------------------------------------------ listening

    fun listen(item: Item, fromS: Double, lengthS: Double): Beats.Result {
        if (item.kind == Kind.IMAGE) throw Refused("A picture has no sound.")
        val source = MediaExtractor()
        var codec: MediaCodec? = null
        try {
            source.setDataSource(context, Uri.parse(item.address), null)
            val track = (0 until source.trackCount).firstOrNull { source.getTrackFormat(it).getString(MediaFormat.KEY_MIME).orEmpty().startsWith("audio/") }
                ?: throw Refused("This video has no sound.")
            val format = source.getTrackFormat(track)
            source.selectTrack(track)
            val from = (fromS * 1_000_000).toLong()
            val to = from + (lengthS * 1_000_000).toLong()
            source.seekTo(from, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
            val decoder = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!).also { codec = it }
            decoder.configure(format, null, null, 0)
            decoder.start()

            var rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
            var channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
            var floats = false
            var beats: Beats? = null
            var by = 1
            var sum = 0f
            var held = 0
            val block = FloatArray(8192)
            val info = MediaCodec.BufferInfo()
            var fed = false
            while (true) {
                if (!fed) {
                    val slot = decoder.dequeueInputBuffer(10_000)
                    if (slot >= 0) {
                        val n = source.readSampleData(decoder.getInputBuffer(slot)!!, 0)
                        if (n < 0 || source.sampleTime > to) {
                            decoder.queueInputBuffer(slot, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            fed = true
                        } else {
                            decoder.queueInputBuffer(slot, 0, n, source.sampleTime, 0)
                            source.advance()
                        }
                    }
                }
                val slot = decoder.dequeueOutputBuffer(info, 10_000)
                if (slot == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    val real = decoder.outputFormat
                    rate = real.getInteger(MediaFormat.KEY_SAMPLE_RATE)
                    channels = real.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
                    floats = real.containsKey(MediaFormat.KEY_PCM_ENCODING) && real.getInteger(MediaFormat.KEY_PCM_ENCODING) == AudioFormat.ENCODING_PCM_FLOAT
                }
                if (slot < 0) continue
                // 11 kHz is enough to hear beats and keeps slow phones quick.
                val finder = beats ?: run { by = max(1, rate / 11_000); Beats(rate / by).also { beats = it } }
                if (info.size > 0 && info.presentationTimeUs + 50_000 >= from) {
                    val data = decoder.getOutputBuffer(slot)!!.order(java.nio.ByteOrder.nativeOrder())
                    data.position(info.offset).limit(info.offset + info.size)
                    val shorts = data.asShortBuffer()
                    val decimals = data.asFloatBuffer()
                    val total = if (floats) decimals.remaining() else shorts.remaining()
                    var n = 0
                    var i = 0
                    while (i + channels <= total) {
                        var v = 0f
                        for (c in 0 until channels) v += if (floats) decimals.get(i + c) else shorts.get(i + c) / 32768f
                        i += channels
                        sum += v / channels
                        if (++held == by) {
                            block[n++] = sum / by
                            sum = 0f
                            held = 0
                            if (n == block.size) { finder.add(block, n); n = 0 }
                        }
                    }
                    finder.add(block, n)
                }
                decoder.releaseOutputBuffer(slot, false)
                if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) break
            }
            return beats?.finish() ?: throw Refused("There is no sound in this part.")
        } catch (e: java.io.IOException) {
            if (e is Refused) throw e
            throw Refused("This file cannot be read: ${e.message}")
        } catch (e: IllegalStateException) {
            throw Refused("This phone cannot decode the sound: ${e.message}")
        } finally {
            runCatching { codec?.stop() }
            codec?.release()
            source.release()
        }
    }

    // ------------------------------------------------------------ downloading

    fun download(address: String, wanted: String, job: Job): String {
        var url = URL(address)
        var http: HttpURLConnection
        var hops = 0
        while (true) {
            if (url.protocol != "https" && !BuildConfig.DEBUG) throw Refused("Only https addresses are possible.")
            http = (url.openConnection() as HttpURLConnection).apply {
                connectTimeout = 20_000
                readTimeout = 30_000
                instanceFollowRedirects = false
                setRequestProperty("User-Agent", "AutoPalax-Android")
            }
            if (http.responseCode !in 300..399) break
            val next = http.getHeaderField("Location") ?: break
            http.disconnect()
            if (++hops > 8) throw Refused("The address leads in circles.")
            url = URL(url, next)
        }
        try {
            if (http.responseCode != 200) throw Refused("The server answered ${http.responseCode}.")
            val given = Store.safeName(wanted.ifBlank { Uri.parse(url.toString()).lastPathSegment ?: "file" })
            var type = http.contentType.orEmpty().substringBefore(';').trim().lowercase()
            val ending = given.substringAfterLast('.', "").lowercase()
            if (!useful(type)) type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ending) ?: type
            if (type.startsWith("text/html")) throw Refused("This is a web page, not a file. Find the address of the file itself.")
            if (!useful(type)) throw Refused("This is not a video, picture, sound or font, but \"$type\".")
            val name = if (ending.isEmpty() || MimeTypeMap.getSingleton().getMimeTypeFromExtension(ending) == null) given + (MimeTypeMap.getSingleton().getExtensionFromMimeType(type)?.let { ".$it" } ?: "") else given
            val total = http.contentLengthLong
            if (total > 0 && total > context.filesDir.usableSpace - 200_000_000) throw Refused("There is not enough free storage for ${Job.size(total)}.")

            val kind = Kind.entries.firstOrNull { type.startsWith(it.name.lowercase() + "/") }
            val (table, folder) = when (kind) {
                Kind.VIDEO -> kind.table to Environment.DIRECTORY_MOVIES
                Kind.IMAGE -> kind.table to Environment.DIRECTORY_PICTURES
                Kind.AUDIO -> kind.table to Environment.DIRECTORY_MUSIC
                null -> MediaStore.Downloads.EXTERNAL_CONTENT_URI to Environment.DIRECTORY_DOWNLOADS
            }
            val row = context.contentResolver.insert(table, ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                put(MediaStore.MediaColumns.MIME_TYPE, type)
                put(MediaStore.MediaColumns.RELATIVE_PATH, "$folder/Auto Palax")
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }) ?: throw Refused("Android did not make a place for the file.")
            try {
                context.contentResolver.openOutputStream(row)!!.use { out ->
                    http.inputStream.use { input ->
                        val buffer = ByteArray(64 * 1024)
                        var done = 0L
                        while (true) {
                            job.check()
                            val n = input.read(buffer)
                            if (n < 0) break
                            out.write(buffer, 0, n)
                            done += n
                            job.progress(done, total)
                        }
                        if (total in 1 until Long.MAX_VALUE && done < total) throw Refused("The download broke off. Try again.")
                    }
                }
                context.contentResolver.update(row, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
            } catch (e: Throwable) {
                context.contentResolver.delete(row, null, null)
                throw e
            }
            val id = ContentUris.parseId(row)
            return if (kind == null) "Saved $name in Download/Auto Palax. In Alight Motion import it under the font list of a text layer." else "Saved.\n" + find("${kind.letter}$id").line
        } finally {
            http.disconnect()
        }
    }

    private fun useful(type: String) = Kind.entries.any { type.startsWith(it.name.lowercase() + "/") } || type.startsWith("font/") || type.contains("font")

    companion object {
        fun seconds(ms: Long): String = String.format(Locale.ROOT, "%.2f", ms / 1000.0)
    }
}
