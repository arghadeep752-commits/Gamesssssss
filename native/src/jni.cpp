// Kotlin bridge: moves pixels between Android bitmaps, AI tensors and the engine.
#ifdef __ANDROID__
#include <android/bitmap.h>
#include <jni.h>
#include "engine.h"
using namespace uj;
extern "C" {
int uj_load_rgba(Engine*, const uint8_t*, int, int, int, int);
int uj_render(Engine*, int, int, float, float, float, float, int, int, int, int, float, void*, int, uint32_t*);
int uj_set_bitmap(Engine*, int, const uint8_t*, int, int, int);
int uj_set_patch(Engine*, int, const uint8_t*, int, int);
int uj_read(Engine*, int, int, int, int, float*);
int uj_write(Engine*, int, int, int, int, const float*, float);
void uj_commit(Engine*);
#define J(r, n) JNIEXPORT r JNICALL Java_app_ujaas_Engine_##n
J(jint, load)(JNIEnv* e, jobject, jlong p, jobject bm, jint space) {
  AndroidBitmapInfo i; void* px; if (AndroidBitmap_getInfo(e, bm, &i) || i.format != ANDROID_BITMAP_FORMAT_RGBA_8888 || AndroidBitmap_lockPixels(e, bm, &px)) return -1;
  int r = uj_load_rgba((Engine*)p, (const uint8_t*)px, i.width, i.height, i.stride, space); AndroidBitmap_unlockPixels(e, bm); return r;
}
J(jint, renderInto)(JNIEnv* e, jobject, jlong p, jobject bm, jint space, jfloat sharp, jint y0, jint rows) {
  AndroidBitmapInfo i; void* px; if (AndroidBitmap_getInfo(e, bm, &i) || AndroidBitmap_lockPixels(e, bm, &px)) return -1; int H = i.height, n = std::min(rows, H - y0);
  int r = uj_render((Engine*)p, i.width, n, 0, y0 / (float)H, 1, (y0 + n) / (float)H, 0, -1, 8, space, sharp, (uint8_t*)px + (size_t)y0 * i.stride, i.stride, nullptr); AndroidBitmap_unlockPixels(e, bm); return r;
}
J(jintArray, size)(JNIEnv* e, jobject, jlong p) { Engine* g = (Engine*)p; jint v[2] = {g->sw, g->sh}; jintArray a = e->NewIntArray(2); e->SetIntArrayRegion(a, 0, 2, v); return a; }
// Resamples a source rectangle (0..1) to w x h as planar RGB floats: (value - mean) / std.
J(void, tensor)(JNIEnv* e, jobject, jlong p, jfloat x0, jfloat y0, jfloat x1, jfloat y1, jint w, jint h, jfloatArray mean, jfloatArray sd, jobject buf) {
  Engine* g = (Engine*)p; float m[3], s[3]; e->GetFloatArrayRegion(mean, 0, 3, m); e->GetFloatArrayRegion(sd, 0, 3, s); float* o = (float*)e->GetDirectBufferAddress(buf); std::lock_guard<std::mutex> l(g->m); float k = std::max((x1 - x0) * g->sw / w, (y1 - y0) * g->sh / h), ex = g->raw ? 1.35f : 1;
  pool().run(h, [&](int a, int b) { for (int y = a; y < b; y++) for (int x = 0; x < w; x++) { float c[3]; g->sample((x0 + (x1 - x0) * (x + .5f) / w) * g->sw, (y0 + (y1 - y0) * (y + .5f) / h) * g->sh, std::max(1.f, k), false, c); for (int q = 0; q < 3; q++) o[(size_t)q * w * h + (size_t)y * w + x] = (encode(std::min(1.f, c[q] * ex)) - m[q]) / s[q]; } });
}
J(jint, setBitmap)(JNIEnv* e, jobject, jlong p, jint id, jbyteArray d, jint w, jint h, jint refine) { jbyte* b = e->GetByteArrayElements(d, nullptr); int r = uj_set_bitmap((Engine*)p, id, (const uint8_t*)b, w, h, refine); e->ReleaseByteArrayElements(d, b, JNI_ABORT); return r; }
J(jint, setPatch)(JNIEnv* e, jobject, jlong p, jint id, jbyteArray d, jint w, jint h) { jbyte* b = e->GetByteArrayElements(d, nullptr); int r = uj_set_patch((Engine*)p, id, (const uint8_t*)b, w, h); e->ReleaseByteArrayElements(d, b, JNI_ABORT); return r; }
J(jint, read)(JNIEnv* e, jobject, jlong p, jint x, jint y, jint w, jint h, jobject buf) { return uj_read((Engine*)p, x, y, w, h, (float*)e->GetDirectBufferAddress(buf)); }
J(jint, write)(JNIEnv* e, jobject, jlong p, jint x, jint y, jint w, jint h, jobject buf, jfloat amt) { return uj_write((Engine*)p, x, y, w, h, (const float*)e->GetDirectBufferAddress(buf), amt); }
J(void, commit)(JNIEnv*, jobject, jlong p) { uj_commit((Engine*)p); }
}
#endif
