package app.ujaas

import ai.onnxruntime.OnnxJavaType
import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.Context
import android.graphics.*
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.facemesh.FaceMeshDetection
import com.google.mlkit.vision.facemesh.FaceMeshDetectorOptions
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.nio.LongBuffer
import kotlin.math.*

/** On-device models. Nothing leaves the phone. */
class Ai(private val c: Context) {
    private val env = OrtEnvironment.getEnvironment()
    private var name = ""; private var ses: OrtSession? = null
    @Volatile var cancelled = false

    /** Models are copied out of the APK once, then memory mapped; one session is kept at a time to save RAM. */
    private fun model(n: String): OrtSession {
        if (name == n) ses?.let { return it }
        ses?.close(); ses = null; name = ""
        val f = File(c.filesDir, "models/${BuildConfig.VERSION_CODE}/$n.onnx")
        if (!f.exists()) { f.parentFile!!.parentFile!!.listFiles()?.forEach { if (it.name != "${BuildConfig.VERSION_CODE}") it.deleteRecursively() }; f.parentFile!!.mkdirs(); val t = File(f.path + ".tmp"); c.assets.open("models/$n.onnx").use { i -> t.outputStream().use { i.copyTo(it, 1 shl 18) } }; t.renameTo(f) }
        val o = OrtSession.SessionOptions().apply { setIntraOpNumThreads(max(2, min(6, Runtime.getRuntime().availableProcessors() - 2))); setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT) }
        return env.createSession(f.path, o).also { ses = it; name = n }
    }
    fun release() { ses?.close(); ses = null; name = "" }

    private fun buf(n: Int): ByteBuffer = ByteBuffer.allocateDirect(n * 4).order(ByteOrder.nativeOrder())
    private val IM = floatArrayOf(.485f, .456f, .406f); private val IS = floatArrayOf(.229f, .224f, .225f)
    private fun input(p: Long, w: Int, h: Int, m: FloatArray, s: FloatArray, r: FloatArray = floatArrayOf(0f, 0f, 1f, 1f)): OnnxTensor { val b = buf(3 * w * h); Engine.tensor(p, r[0], r[1], r[2], r[3], w, h, m, s, b); return OnnxTensor.createTensor(env, b.asFloatBuffer(), longArrayOf(1, 3, h.toLong(), w.toLong())) }
    private fun floats(t: OnnxTensor): FloatArray { val b = t.floatBuffer; return FloatArray(b.remaining()).also { b.get(it) } }
    private fun norm(f: FloatArray): ByteArray { var a = Float.MAX_VALUE; var b = -a; for (v in f) { a = min(a, v); b = max(b, v) }; val k = 255f / max(1e-6f, b - a); return ByteArray(f.size) { ((f[it] - a) * k).toInt().coerceIn(0, 255).toByte() } }
    private fun coverage(b: ByteArray): Double { var s = 0L; for (v in b) s += (v.toInt() and 255); return s / 255.0 / b.size }

    fun subject(p: Long, id: Int): Double {
        val s = model("subject"); input(p, 1024, 1024, floatArrayOf(.5f, .5f, .5f), floatArrayOf(1f, 1f, 1f)).use { x -> s.run(mapOf(s.inputNames.first() to x), setOf(s.outputNames.first())).use { r -> val b = norm(floats(r.get(0) as OnnxTensor)); val k = coverage(b); Engine.setBitmap(p, id, b, 1024, 1024, 1); return k } }
    }

    private val groups = mapOf("sky" to intArrayOf(2), "vegetation" to intArrayOf(4, 9, 17, 29, 66, 72), "water" to intArrayOf(21, 26, 60, 104, 109, 113, 128), "architecture" to intArrayOf(0, 1, 5, 8, 14, 25, 32, 42, 48, 53, 61, 79, 84), "mountain" to intArrayOf(16, 34, 68), "ground" to intArrayOf(3, 6, 11, 13, 46, 52, 54, 91, 94), "person" to intArrayOf(12))
    /** Soft masks for the requested kinds of things; returns how much of the photo each covers. */
    fun scene(p: Long, kinds: List<String>, ids: List<Int>): List<Double> {
        val s = model("scene"); val n = 512
        input(p, n, n, IM, IS).use { x -> s.run(mapOf(s.inputNames.first() to x)).use { r ->
            val f = floats(r.get(0) as OnnxTensor); val px = n * n; val cls = f.size / px; val sum = FloatArray(px); val mx = FloatArray(px) { -1e9f }
            for (k in 0 until cls) { val o = k * px; for (i in 0 until px) if (f[o + i] > mx[i]) mx[i] = f[o + i] }
            for (k in 0 until cls) { val o = k * px; for (i in 0 until px) sum[i] += exp(f[o + i] - mx[i]) }
            return kinds.mapIndexed { j, kind -> val a = FloatArray(px); for (k in groups[kind]!!) { val o = k * px; for (i in 0 until px) a[i] += exp(f[o + i] - mx[i]) / sum[i] }
                val b = ByteArray(px) { (((a[it] - .12f) / .7f) * 255).toInt().coerceIn(0, 255).toByte() }; val cv = coverage(b); if (ids[j] >= 0) Engine.setBitmap(p, ids[j], b, n, n, 2); cv }
        } }
    }

    /** Depth: 255 is closest to the camera. */
    fun depth(p: Long, id: Int) {
        val z = Engine.size(p); val k = 518f / min(z[0], z[1]); val w = min(1022, ((z[0] * k / 14).roundToInt() * 14)); val h = min(1022, ((z[1] * k / 14).roundToInt() * 14)); val s = model("depth")
        input(p, w, h, IM, IS).use { x -> s.run(mapOf(s.inputNames.first() to x)).use { r -> Engine.setBitmap(p, id, norm(floats(r.get(0) as OnnxTensor)), w, h, 3) } }
    }

    /** People parts. 0 background, 1 hair, 2 body skin, 3 face skin, 4 clothes, 5 other. Runs again on the person for finer edges. */
    fun people(p: Long, parts: List<String>, ids: List<Int>): List<Double> {
        val z = Engine.size(p); var box = floatArrayOf(0f, 0f, 1f, 1f); val s = model("people"); val n = 256; val px = n * n
        fun run(r: FloatArray): Array<FloatArray> { val nchw = buf(3 * px); Engine.tensor(p, r[0], r[1], r[2], r[3], n, n, floatArrayOf(0f, 0f, 0f), floatArrayOf(1f, 1f, 1f), nchw); val a = nchw.asFloatBuffer(); val shp = (s.inputInfo.values.first().info as ai.onnxruntime.TensorInfo).shape; val last = shp[3] == 3L; val d = buf(3 * px); val q = d.asFloatBuffer(); if (last) for (i in 0 until px) for (k in 0..2) q.put(i * 3 + k, a.get(k * px + i)) else q.put(a)
            OnnxTensor.createTensor(env, d.asFloatBuffer(), if (last) longArrayOf(1, 256, 256, 3) else longArrayOf(1, 3, 256, 256)).use { x -> s.run(mapOf(s.inputNames.first() to x)).use { o -> val t = o.get(0) as OnnxTensor; val f = floats(t); val cl = t.info.shape[3] == 6L; return Array(6) { k -> FloatArray(px) { i -> if (cl) f[i * 6 + k] else f[k * px + i] } } } } }
        fun soft(f: Array<FloatArray>): Array<FloatArray> { var neg = false; for (k in 0..5) for (v in f[k]) if (v < -.01f || v > 1.01f) { neg = true; break }; if (!neg) return f; for (i in 0 until px) { var m = -1e9f; for (k in 0..5) m = max(m, f[k][i]); var t = 0f; for (k in 0..5) { f[k][i] = exp(f[k][i] - m); t += f[k][i] }; for (k in 0..5) f[k][i] /= t }; return f }
        var f = soft(run(box)); var x0 = n; var y0 = n; var x1 = -1; var y1 = -1; for (y in 0 until n) for (x in 0 until n) if (f[0][y * n + x] < .5f) { x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y) }
        if (x1 < 0) return parts.map { 0.0 }
        val bw = (x1 - x0 + 1) / 256f; val bh = (y1 - y0 + 1) / 256f; if (bw * bh < .6f) { box = floatArrayOf(max(0f, x0 / 256f - bw * .12f), max(0f, y0 / 256f - bh * .12f), min(1f, (x1 + 1) / 256f + bw * .12f), min(1f, (y1 + 1) / 256f + bh * .12f)); f = soft(run(box)) }
        val face = if (parts.any { it in setOf("eyes", "brows", "lips", "teeth") }) faces(p) else null
        val W = 1024; val H = max(16, (W * z[1] / z[0].toFloat()).roundToInt()).coerceAtMost(2048)
        return parts.mapIndexed { j, part ->
            val b: ByteArray; val w: Int; val h: Int
            when (part) {
                "eyes", "brows", "lips", "teeth" -> { val m = face?.get(part); if (m == null) return@mapIndexed 0.0; b = m.third; w = m.first; h = m.second; val cv = coverage(b); if (cv > 0) Engine.setBitmap(p, ids[j], b, w, h, 0); return@mapIndexed cv }
                else -> { val ks = when (part) { "hair" -> intArrayOf(1); "bodyskin" -> intArrayOf(2); "faceskin" -> intArrayOf(3); "clothes" -> intArrayOf(4); "skin" -> intArrayOf(2, 3); else -> intArrayOf(1, 2, 3, 4, 5) }
                    w = W; h = H; b = ByteArray(w * h); for (y in 0 until h) { val v = ((y + .5f) / h - box[1]) / (box[3] - box[1]) * n - .5f; if (v < -.5f || v > n - .5f) continue; for (x in 0 until w) { val u = ((x + .5f) / w - box[0]) / (box[2] - box[0]) * n - .5f; if (u < -.5f || u > n - .5f) continue; val uu = u.coerceIn(0f, n - 1.001f); val vv = v.coerceIn(0f, n - 1.001f); val i = uu.toInt(); val q = vv.toInt(); val fx = uu - i; val fy = vv - q; var a = 0f; for (k in ks) { val g = f[k]; a += (g[q * n + i] * (1 - fx) + g[q * n + i + 1] * fx) * (1 - fy) + (g[(q + 1) * n + i] * (1 - fx) + g[(q + 1) * n + i + 1] * fx) * fy }; b[y * w + x] = (a * 255).toInt().coerceIn(0, 255).toByte() } } } }
            val cv = coverage(b); if (cv > .0005) Engine.setBitmap(p, ids[j], b, w, h, 1); if (cv > .0005) cv else 0.0 }
    }

    private val LEYE = intArrayOf(33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7); private val REYE = intArrayOf(263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249)
    private val LBROW = intArrayOf(70, 63, 105, 66, 107, 55, 65, 52, 53, 46); private val RBROW = intArrayOf(300, 293, 334, 296, 336, 285, 295, 282, 283, 276)
    private val LIPO = intArrayOf(61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146); private val LIPI = intArrayOf(78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95)
    private fun view(p: Long, dim: Int): Bitmap { val z = Engine.size(p); val k = min(1f, dim / max(z[0], z[1]).toFloat()); val w = max(32, (z[0] * k).toInt()); val h = max(32, (z[1] * k).toInt()); val b = buf(3 * w * h); Engine.tensor(p, 0f, 0f, 1f, 1f, w, h, floatArrayOf(0f, 0f, 0f), floatArrayOf(1f, 1f, 1f), b); val f = b.asFloatBuffer(); val n = w * h; val px = IntArray(n) { i -> Color.rgb((f.get(i) * 255).toInt().coerceIn(0, 255), (f.get(n + i) * 255).toInt().coerceIn(0, 255), (f.get(2 * n + i) * 255).toInt().coerceIn(0, 255)) }; return Bitmap.createBitmap(px, w, h, Bitmap.Config.ARGB_8888) }
    private fun faces(p: Long): Map<String, Triple<Int, Int, ByteArray>>? {
        val bm = view(p, 1280); val det = FaceMeshDetection.getClient(FaceMeshDetectorOptions.Builder().setUseCase(FaceMeshDetectorOptions.FACE_MESH).build())
        val fs = try { Tasks.await(det.process(InputImage.fromBitmap(bm, 0))) } finally { det.close() }; if (fs.isEmpty()) return null
        fun draw(f: (Canvas, Paint, (IntArray) -> Path) -> Unit): Triple<Int, Int, ByteArray> { val m = Bitmap.createBitmap(bm.width, bm.height, Bitmap.Config.ARGB_8888); val cv = Canvas(m); for (face in fs) { val pt = face.allPoints; val sz = face.boundingBox.width(); val pa = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; maskFilter = BlurMaskFilter(max(1f, sz * .008f), BlurMaskFilter.Blur.NORMAL) }; f(cv, pa) { ix -> Path().apply { ix.forEachIndexed { k, q -> val o = pt[q].position; if (k == 0) moveTo(o.x, o.y) else lineTo(o.x, o.y) }; close() } } }; val px = IntArray(m.width * m.height); m.getPixels(px, 0, m.width, 0, 0, m.width, m.height); return Triple(m.width, m.height, ByteArray(px.size) { (px[it] ushr 24).toByte() }) }
        val teeth = draw { cv, pa, path -> cv.drawPath(path(LIPI), pa) }; val px = IntArray(bm.width * bm.height); bm.getPixels(px, 0, bm.width, 0, 0, bm.width, bm.height)
        for (i in px.indices) if (teeth.third[i].toInt() != 0) { val r = Color.red(px[i]); val g = Color.green(px[i]); val b = Color.blue(px[i]); val l = (r + g + b) / 3f; val sat = (max(r, max(g, b)) - min(r, min(g, b))) / max(1f, l); val k = ((l - 70) / 50f).coerceIn(0f, 1f) * ((.75f - sat) / .25f).coerceIn(0f, 1f); teeth.third[i] = ((teeth.third[i].toInt() and 255) * k).toInt().toByte() }
        return mapOf("eyes" to draw { cv, pa, path -> cv.drawPath(path(LEYE), pa); cv.drawPath(path(REYE), pa) }, "brows" to draw { cv, pa, path -> cv.drawPath(path(LBROW), pa); cv.drawPath(path(RBROW), pa) }, "lips" to draw { cv, pa, path -> val o = path(LIPO); o.op(path(LIPI), Path.Op.DIFFERENCE); cv.drawPath(o, pa) }, "teeth" to teeth)
    }

    /** Object under a scribble: points are x,y pairs in 0..1. */
    fun objectAt(p: Long, id: Int, pts: DoubleArray): Double {
        val z = Engine.size(p); val k = 1024f / max(z[0], z[1]); val w = (z[0] * k).roundToInt().coerceIn(1, 1024); val h = (z[1] * k).roundToInt().coerceIn(1, 1024); val img = buf(3 * w * h); Engine.tensor(p, 0f, 0f, 1f, 1f, w, h, IM, IS, img); val a = img.asFloatBuffer(); val pad = buf(3 * 1024 * 1024); val q = pad.asFloatBuffer()
        for (ch in 0..2) for (y in 0 until h) { val row = FloatArray(w); a.position(ch * w * h + y * w); a.get(row); q.position(ch * 1048576 + y * 1024); q.put(row) }
        val emb: FloatArray; val pos: FloatArray; val es: LongArray; val ps: LongArray
        model("object_encoder").let { s -> OnnxTensor.createTensor(env, pad.asFloatBuffer(), longArrayOf(1, 3, 1024, 1024)).use { x -> s.run(mapOf("pixel_values" to x)).use { r -> val e = r.get("image_embeddings").get() as OnnxTensor; val o = r.get("image_positional_embeddings").get() as OnnxTensor; emb = floats(e); pos = floats(o); es = e.info.shape; ps = o.info.shape } } }
        val s = model("object_decoder"); val all = pts.size / 2; val n = min(8, all); val pf = FloatBuffer.allocate(n * 2); val pl = LongBuffer.allocate(n); for (i in 0 until n) { val j = if (n == 1) 0 else i * (all - 1) / (n - 1); pf.put((pts[j * 2] * w).toFloat()); pf.put((pts[j * 2 + 1] * h).toFloat()); pl.put(1L) }; pf.rewind(); pl.rewind()
        val m = mapOf("input_points" to OnnxTensor.createTensor(env, pf, longArrayOf(1, 1, n.toLong(), 2)), "input_labels" to OnnxTensor.createTensor(env, pl, longArrayOf(1, 1, n.toLong())), "image_embeddings" to OnnxTensor.createTensor(env, FloatBuffer.wrap(emb), es), "image_positional_embeddings" to OnnxTensor.createTensor(env, FloatBuffer.wrap(pos), ps))
        try { s.run(m.filterKeys { it in s.inputNames }).use { r -> val iou = floats(r.get("iou_scores").get() as OnnxTensor); val mk = floats(r.get("pred_masks").get() as OnnxTensor); var b = 0; for (i in iou.indices) if (iou[i] > iou[b]) b = i; val mw = max(1, w / 4); val mh = max(1, h / 4); val o = ByteArray(mw * mh); val off = b * 65536; for (y in 0 until mh) for (x in 0 until mw) o[y * mw + x] = (255 / (1 + exp(-mk[off + y * 256 + x] * 1.6f))).toInt().coerceIn(0, 255).toByte(); val cv = coverage(o); Engine.setBitmap(p, id, o, mw, mh, 1); return cv } } finally { m.values.forEach { it.close() } }
    }

    /** Fills the brushed area with matching surroundings. mask is w*h over box (0..1 of the photo); 255 marks what to remove. */
    fun remove(p: Long, id: Int, box: DoubleArray, mask: ByteArray, w: Int, h: Int): ByteArray {
        val img = buf(3 * w * h); Engine.tensor(p, box[0].toFloat(), box[1].toFloat(), box[2].toFloat(), box[3].toFloat(), w, h, floatArrayOf(0f, 0f, 0f), floatArrayOf(1f, 1f, 1f), img); val f = img.asFloatBuffer(); val n = w * h; val ib = ByteBuffer.allocateDirect(3 * n); for (i in 0 until 3 * n) ib.put((f.get(i) * 255 + .5f).toInt().coerceIn(0, 255).toByte()); ib.rewind(); val mb = ByteBuffer.allocateDirect(n); for (i in 0 until n) mb.put(if ((mask[i].toInt() and 255) > 8) 0 else 255.toByte()); mb.rewind(); val s = model("remove")
        OnnxTensor.createTensor(env, ib, longArrayOf(1, 3, h.toLong(), w.toLong()), OnnxJavaType.UINT8).use { a -> OnnxTensor.createTensor(env, mb, longArrayOf(1, 1, h.toLong(), w.toLong()), OnnxJavaType.UINT8).use { b -> s.run(mapOf("image" to a, "mask" to b)).use { r -> val o = (r.get(0) as OnnxTensor).byteBuffer; val rgb = ByteArray(3 * n); for (i in 0 until n) for (k in 0..2) rgb[i * 3 + k] = o.get(k * n + i); Engine.setPatch(p, id, rgb, w, h); return rgb } } }
    }

    /** Denoises the loaded photo in place, tile by tile. */
    fun denoise(p: Long, sigma: Double, amount: Double, progress: (Double) -> Unit): Boolean {
        cancelled = false; val z = Engine.size(p); val s = model("denoise"); val T = 384; val M = 16; val I = T - 2 * M; val sg = FloatBuffer.wrap(floatArrayOf(sigma.toFloat())); val nx = (z[0] + I - 1) / I; val ny = (z[1] + I - 1) / I; val rd = buf(3 * T * T); val nchw = buf(3 * T * T); val row = ArrayList<Triple<Int, Int, FloatArray>>(); var prev = ArrayList<Triple<Int, Int, FloatArray>>(); val wb = buf(3 * I * I)
        fun flush(l: List<Triple<Int, Int, FloatArray>>) { for ((x, y, d) in l) { val q = wb.asFloatBuffer(); q.put(d); Engine.write(p, x, y, I, I, wb, amount.toFloat()) } }
        // A row is written only after the next one has read its overlap, so every tile sees untouched pixels.
        for (j in 0 until ny) { for (i in 0 until nx) { if (cancelled) return false; Engine.read(p, i * I - M, j * I - M, T, T, rd); val a = rd.asFloatBuffer(); val b = nchw.asFloatBuffer(); val hw = FloatArray(3 * T * T); a.get(hw); val pl = FloatArray(3 * T * T); for (q in 0 until T * T) { pl[q] = hw[q * 3]; pl[T * T + q] = hw[q * 3 + 1]; pl[2 * T * T + q] = hw[q * 3 + 2] }; b.put(pl)
                OnnxTensor.createTensor(env, nchw.asFloatBuffer(), longArrayOf(1, 3, T.toLong(), T.toLong())).use { x -> sg.rewind(); OnnxTensor.createTensor(env, sg, longArrayOf(1)).use { g -> s.run(mapOf("image" to x, "sigma" to g)).use { r -> val o = floats(r.get(0) as OnnxTensor); val d = FloatArray(3 * I * I); for (y in 0 until I) for (q in 0 until I) { val u = (y + M) * T + q + M; for (k in 0..2) d[(y * I + q) * 3 + k] = o[k * T * T + u].coerceIn(0f, 1f) }; row.add(Triple(i * I, j * I, d)) } } }; progress((j * nx + i + 1.0) / (nx * ny)) }; flush(prev); prev = ArrayList(row); row.clear() }
        flush(prev); Engine.commit(p); return true
    }

    /** Doubles the resolution and returns a new bitmap. */
    fun upscale(p: Long, progress: (Double) -> Unit): Bitmap? {
        cancelled = false; val z = Engine.size(p); val s = model("upscale"); val T = 192; val M = 10; val I = T - 2 * M; val out = Bitmap.createBitmap(z[0] * 2, z[1] * 2, Bitmap.Config.ARGB_8888); val nx = (z[0] + I - 1) / I; val ny = (z[1] + I - 1) / I; val rd = buf(3 * T * T); val nchw = buf(3 * T * T); val px = IntArray(4 * I * I)
        for (j in 0 until ny) for (i in 0 until nx) { if (cancelled) { out.recycle(); return null }; Engine.read(p, i * I - M, j * I - M, T, T, rd); val a = rd.asFloatBuffer(); val hw = FloatArray(3 * T * T); a.get(hw); val pl = FloatArray(3 * T * T); for (q in 0 until T * T) { pl[q] = hw[q * 3]; pl[T * T + q] = hw[q * 3 + 1]; pl[2 * T * T + q] = hw[q * 3 + 2] }; nchw.asFloatBuffer().put(pl)
            OnnxTensor.createTensor(env, nchw.asFloatBuffer(), longArrayOf(1, 3, T.toLong(), T.toLong())).use { x -> s.run(mapOf(s.inputNames.first() to x)).use { r -> val o = floats(r.get(0) as OnnxTensor); val W = T * 4; val P = W * W; val w = min(2 * I, out.width - i * I * 2); val h = min(2 * I, out.height - j * I * 2); for (y in 0 until h) for (q in 0 until w) { val u = (y + 2 * M) * 2; val v = (q + 2 * M) * 2; var c = -0x1000000; for (k in 0..2) { val t = (o[k * P + u * W + v] + o[k * P + u * W + v + 1] + o[k * P + (u + 1) * W + v] + o[k * P + (u + 1) * W + v + 1]) * .25f; c = c or ((t * 255 + .5f).toInt().coerceIn(0, 255) shl (16 - 8 * k)) }; px[y * w + q] = c }; out.setPixels(px, 0, w, i * I * 2, j * I * 2, w, h) } }; progress((j * nx + i + 1.0) / (nx * ny)) }
        return out
    }
}
