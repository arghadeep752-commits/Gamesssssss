package app.ujaas

import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import androidx.core.content.FileProvider
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.Executors

class MainActivity : FlutterActivity() {
    private val work = Executors.newSingleThreadExecutor(); private lateinit var ch: MethodChannel; private lateinit var ai: Ai
    private var pick: MethodChannel.Result? = null; private var shot: File? = null; private var incoming = ArrayList<Uri>()

    override fun configureFlutterEngine(engine: FlutterEngine) {
        super.configureFlutterEngine(engine); ai = Ai(applicationContext); ch = MethodChannel(engine.dartExecutor.binaryMessenger, "ujaas/native"); ch.setMethodCallHandler { c, r -> handle(c, r) }
    }
    override fun onCreate(b: Bundle?) { super.onCreate(b); if (b == null) collect(intent) }
    override fun onNewIntent(i: Intent) { super.onNewIntent(i); collect(i); ch.invokeMethod("incoming", null) }
    @Suppress("DEPRECATION") private fun collect(i: Intent?) { when (i?.action) { Intent.ACTION_SEND -> i.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)?.let { incoming.add(it) }; Intent.ACTION_SEND_MULTIPLE -> i.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)?.let { incoming.addAll(it) }; Intent.ACTION_VIEW, Intent.ACTION_EDIT -> i.data?.let { incoming.add(it) } } }

    private fun <T> bg(r: MethodChannel.Result, f: () -> T) = work.execute { try { val v = f(); runOnUiThread { r.success(if (v is Unit) null else v) } } catch (e: OutOfMemoryError) { runOnUiThread { r.error("memory", "This phone ran out of memory for that photo. Try a smaller size.", null) } } catch (e: Throwable) { android.util.Log.e("Ujaas", "native call failed", e); runOnUiThread { r.error("failed", e.message ?: "Something went wrong", null) } } }
    private fun progress(tag: String): (Double) -> Unit { var last = 0L; return { v -> val t = System.currentTimeMillis(); if (t - last > 90 || v >= 1) { last = t; runOnUiThread { ch.invokeMethod("progress", mapOf("tag" to tag, "value" to v)) } } } }
    private fun p(c: MethodCall) = c.argument<Number>("ptr")!!.toLong()

    private fun handle(c: MethodCall, r: MethodChannel.Result) {
        when (c.method) {
            "env" -> r.success(mapOf("files" to filesDir.path, "cache" to cacheDir.path, "sdk" to Build.VERSION.SDK_INT, "version" to BuildConfig.VERSION_NAME, "ram" to ((getSystemService(ACTIVITY_SERVICE) as android.app.ActivityManager).let { m -> android.app.ActivityManager.MemoryInfo().also { m.getMemoryInfo(it) }.totalMem })))
            "pick" -> { pick?.success(emptyList<String>()); pick = r; val files = c.argument<Boolean>("files") == true
                val i = if (!files && Build.VERSION.SDK_INT >= 33) Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*").putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, MediaStore.getPickImagesMaxLimit()) else Intent(if (files) Intent.ACTION_OPEN_DOCUMENT else Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(if (files) (c.argument<String>("type") ?: "*/*") else "image/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                try { startActivityForResult(i, 1) } catch (e: Exception) { pick = null; r.error("failed", "No app on this phone can choose photos", null) } }
            "camera" -> { pick?.success(emptyList<String>()); pick = r; shot = File(File(cacheDir, "share").apply { mkdirs() }, "IMG_${System.currentTimeMillis()}.jpg"); val u = FileProvider.getUriForFile(this, "$packageName.files", shot!!); try { startActivityForResult(Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, u).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION), 2) } catch (e: Exception) { pick = null; r.error("failed", "No camera app was found", null) } }
            "incoming" -> { r.success(incoming.map { it.toString() }); incoming.clear() }
            "import" -> bg(r) { Photos.import(this, Uri.parse(c.argument("uri")), File(c.argument<String>("dir")!!).apply { mkdirs() }, c.argument("id")!!) }
            "readText" -> bg(r) { contentResolver.openInputStream(Uri.parse(c.argument("uri")))!!.use { String(it.readBytes().copyOf(), Charsets.UTF_8) } }
            "describe" -> bg(r) { Photos.describe(File(c.argument<String>("path")!!), c.argument("name")!!) }
            "load" -> bg(r) { Photos.loadInto(p(c), c.argument("path")!!, c.argument<Number>("max")!!.toLong()).toList() }
            "thumb" -> bg(r) { Photos.thumb(p(c), c.argument("w")!!, c.argument("h")!!, c.argument("path")!!) }
            "quickThumb" -> bg(r) { Photos.quickThumb(c.argument("src")!!, c.argument("path")!!, c.argument("dim")!!) }
            "export" -> bg(r) { @Suppress("UNCHECKED_CAST") Photos.export(this, p(c), c.arguments as Map<String, Any?>, progress("export")) }
            "publish" -> bg(r) { Photos.publish(this, File(c.argument<String>("path")!!), c.argument("name")!!, c.argument("mime")!!, c.argument<Boolean>("share") == true) }
            "saveCopy" -> bg(r) { File(c.argument<String>("from")!!).copyTo(File(c.argument<String>("to")!!), true); true }
            "share" -> { val us = ArrayList(c.argument<List<String>>("paths")!!.map { FileProvider.getUriForFile(this, "$packageName.files", File(it)) }); val i = Intent(if (us.size == 1) Intent.ACTION_SEND else Intent.ACTION_SEND_MULTIPLE).setType(c.argument<String>("mime") ?: "image/*").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION); if (us.size == 1) i.putExtra(Intent.EXTRA_STREAM, us[0]) else i.putParcelableArrayListExtra(Intent.EXTRA_STREAM, us); i.clipData = ClipData.newRawUri(null, us[0]).also { d -> us.drop(1).forEach { d.addItem(ClipData.Item(it)) } }; startActivity(Intent.createChooser(i, null)); r.success(null) }
            "bitmaps" -> bg(r) { c.argument<List<String>>("paths")!!.map { f -> val b = Photos.decode(File(f), c.argument<Number>("max")!!.toLong()); val n = b.width * b.height * 4; val o = File(cacheDir, "merge_${b.hashCode()}.rgba"); val bb = java.nio.ByteBuffer.allocateDirect(b.rowBytes * b.height); b.copyPixelsToBuffer(bb); bb.rewind(); FileOutputStream(o).channel.use { it.write(bb) }; mapOf("path" to o.path, "w" to b.width, "h" to b.height, "n" to n).also { b.recycle() } } }
            "saveRgba" -> bg(r) { val w = c.argument<Int>("w")!!; val h = c.argument<Int>("h")!!; val b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); java.io.RandomAccessFile(c.argument<String>("path")!!, "r").use { b.copyPixelsFromBuffer(it.channel.map(java.nio.channels.FileChannel.MapMode.READ_ONLY, 0, w * h * 4L)) }; FileOutputStream(c.argument<String>("out")!!).use { b.compress(Bitmap.CompressFormat.JPEG, 97, it) }; b.recycle() }
            "ai.subject" -> bg(r) { ai.subject(p(c), c.argument("id")!!) }
            "ai.scene" -> bg(r) { ai.scene(p(c), c.argument("kinds")!!, c.argument("ids")!!) }
            "ai.people" -> bg(r) { ai.people(p(c), c.argument("kinds")!!, c.argument("ids")!!) }
            "ai.depth" -> bg(r) { ai.depth(p(c), c.argument("id")!!) }
            "ai.object" -> bg(r) { ai.objectAt(p(c), c.argument("id")!!, c.argument("pts")!!) }
            "ai.remove" -> bg(r) { ai.remove(p(c), c.argument("id")!!, c.argument("box")!!, c.argument("mask")!!, c.argument("w")!!, c.argument("h")!!) }
            "ai.denoise" -> bg(r) { ai.denoise(p(c), c.argument("sigma")!!, c.argument("amount")!!, progress("denoise")) }
            "ai.upscale" -> bg(r) { val b = ai.upscale(p(c), progress("upscale")); if (b == null) false else { FileOutputStream(c.argument<String>("out")!!).use { b.compress(Bitmap.CompressFormat.JPEG, 97, it) }; b.recycle(); true } }
            "ai.cancel" -> { ai.cancelled = true; r.success(null) }
            "ai.release" -> bg(r) { ai.release() }
            else -> r.notImplemented()
        }
    }

    @Deprecated("Deprecated in Java") override fun onActivityResult(q: Int, code: Int, d: Intent?) {
        super.onActivityResult(q, code, d); val r = pick ?: return; pick = null; if (code != Activity.RESULT_OK) { r.success(emptyList<String>()); return }
        if (q == 2) { r.success(if ((shot?.length() ?: 0) > 0) listOf(Uri.fromFile(shot).toString()) else emptyList<String>()); return }
        val l = ArrayList<String>(); d?.clipData?.let { for (i in 0 until it.itemCount) l.add(it.getItemAt(i).uri.toString()) }; if (l.isEmpty()) d?.data?.let { l.add(it.toString()) }; r.success(l)
    }
    override fun onDestroy() { work.execute { ai.release() }; work.shutdown(); super.onDestroy() }
}
