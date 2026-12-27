// C interface used from Dart (FFI) and Kotlin (JNI).
#include "engine.h"
#include <cstdio>
#ifdef UJ_RAW
#include "libraw/libraw.h"
#endif
using namespace uj;
#define API extern "C" __attribute__((visibility("default"))) __attribute__((used))
API Engine* uj_create() { return new Engine(); }
API void uj_destroy(Engine* e) { delete e; }
API int uj_load_rgba(Engine* e, const uint8_t* p, int w, int h, int stride, int space) {
  if (w < 2 || h < 2) return -1; std::lock_guard<std::mutex> l(e->m); e->sw = w; e->sh = h; e->raw = false; e->wide = space != 0; e->gain = 1; e->px16.clear(); e->px8.resize((size_t)w * h * 3);
  pool().run(h, [&](int a, int b) { for (int y = a; y < b; y++) { const uint8_t* s = p + (size_t)y * stride; uint8_t* d = &e->px8[(size_t)y * w * 3]; for (int x = 0; x < w; x++) { d[x * 3] = s[x * 4]; d[x * 3 + 1] = s[x * 4 + 1]; d[x * 3 + 2] = s[x * 4 + 2]; } } }); e->finishLoad(); return 0;
}
static int load16(Engine* e, vector<uint16_t>&& d, int w, int h, float gain, bool wide) { e->sw = w; e->sh = h; e->raw = true; e->wide = wide; e->gain = gain; e->px8.clear(); e->px16 = std::move(d); e->finishLoad(); return 0; }
API int uj_load_uj16(Engine* e, const char* path) {
  FILE* f = fopen(path, "rb"); if (!f) return -1; int32_t hd[4]; float g; if (fread(hd, 4, 4, f) != 4 || hd[0] != 0x36314a55 || fread(&g, 4, 1, f) != 1 || hd[1] < 2 || hd[2] < 2 || (int64_t)hd[1] * hd[2] > 200000000) { fclose(f); return -2; }
  vector<uint16_t> d((size_t)hd[1] * hd[2] * 3); size_t n = fread(d.data(), 2, d.size(), f); fclose(f); if (n != d.size()) return -3; std::lock_guard<std::mutex> l(e->m); return load16(e, std::move(d), hd[1], hd[2], g, hd[3] != 0);
}
API int uj_load_raw(Engine* e, const char* path, int half) {
#ifdef UJ_RAW
  LibRaw r; auto& o = r.imgdata.params; o.half_size = half; o.use_camera_wb = 1; o.output_color = 8; o.output_bps = 16; o.no_auto_bright = 1; o.gamm[0] = o.gamm[1] = 1; o.highlight = 2; o.user_qual = 3; o.fbdd_noiserd = 0;
  int q = r.open_file(path); if (q) return -100 + q; if ((q = r.unpack())) return -200 + q; if ((q = r.dcraw_process())) return -300 + q; libraw_processed_image_t* im = r.dcraw_make_mem_image(&q); if (!im) return -4; if (im->type != LIBRAW_IMAGE_BITMAP || im->bits != 16 || im->colors != 3) { LibRaw::dcraw_clear_mem(im); return -5; }
  int w = im->width, h = im->height; vector<uint16_t> d((size_t)w * h * 3); const uint16_t* s = (const uint16_t*)im->data; static const float M[9] = {1.3435783f, -.2821797f, -.0613986f, -.0652975f, 1.0757879f, -.0104905f, .0028218f, -.0195985f, 1.0167767f};
  pool().run(h, [&](int a, int b) { for (int y = a; y < b; y++) for (int x = 0; x < w; x++) { size_t i = ((size_t)y * w + x) * 3; float c[3] = {s[i] / 65535.f, s[i + 1] / 65535.f, s[i + 2] / 65535.f}; for (int k = 0; k < 3; k++) d[i + k] = (uint16_t)clampf(std::sqrt(std::max(0.f, M[k * 3] * c[0] + M[k * 3 + 1] * c[1] + M[k * 3 + 2] * c[2])) * 65535.f + .5f, 0, 65535); } });
  LibRaw::dcraw_clear_mem(im); std::lock_guard<std::mutex> l(e->m); return load16(e, std::move(d), w, h, 2.6f, true);
#else
  (void)e; (void)path; (void)half; return -9;
#endif
}
API void uj_size(Engine* e, int* w, int* h) { *w = e->sw; *h = e->sh; }
API int uj_is_raw(Engine* e) { return e->raw; }
API int uj_set_recipe(Engine* e, const float* p, int n) { std::lock_guard<std::mutex> l(e->m); Recipe r; if (!r.parse(p, n)) return -1; e->rec = std::move(r); return 0; }
API int uj_set_overlay(Engine* e, float r, float g, float b) { e->ovl[0] = r; e->ovl[1] = g; e->ovl[2] = b; return 0; }
API int uj_render(Engine* e, int W, int H, float x0, float y0, float x1, float y1, int flags, int mask, int bits, int space, float sharp, void* out, int stride, uint32_t* hist) { std::lock_guard<std::mutex> l(e->m); float r[4] = {x0, y0, x1, y1}; return e->render(W, H, r, flags, mask, bits, space, sharp, out, stride, hist); }
API void uj_out_size(Engine* e, float* w, float* h) { std::lock_guard<std::mutex> l(e->m); GeoMap g; g.build(e->rec, e->sw, e->sh); *w = g.outW; *h = g.outH; }
API void uj_map(Engine* e, int toOutput, float* p, int n) { std::lock_guard<std::mutex> l(e->m); GeoMap g; g.build(e->rec, e->sw, e->sh); for (int i = 0; i < n; i++) { float a, b; if (toOutput) { if (!g.toOutput(p[i * 2], p[i * 2 + 1], a, b)) a = b = -9; } else g.toSource(p[i * 2], p[i * 2 + 1], a, b); p[i * 2] = a; p[i * 2 + 1] = b; } }
// Stores a mask or depth map; refine snaps soft model output to real image edges.
API int uj_set_bitmap(Engine* e, int id, const uint8_t* d, int w, int h, int refine) {
  std::lock_guard<std::mutex> l(e->m); Bitmap8 b; if (!refine) { b.w = w; b.h = h; b.d.assign(d, d + (size_t)w * h); e->bitmaps[id] = std::move(b); e->view[0].mk.clear(); e->view[1].mk.clear(); e->blur.key = 0; return 0; }
  int W = e->thumb.w, H = e->thumb.h; size_t N = (size_t)W * H; Plane I(N), p(N), A, B, a(N), c(N); for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { size_t i = (size_t)y * W + x; const uint8_t* t = &e->thumb.d[i * 3]; I[i] = (.3f * t[0] + .59f * t[1] + .11f * t[2]) / 255.f; float u = clampf((x + .5f) * w / W - .5f, 0, w - 1.001f), v = clampf((y + .5f) * h / H - .5f, 0, h - 1.001f); int m = (int)u, n = (int)v; float fx = u - m, fy = v - n; int m1 = std::min(m + 1, w - 1), n1 = std::min(n + 1, h - 1); p[i] = ((d[(size_t)n * w + m] * (1 - fx) + d[(size_t)n * w + m1] * fx) * (1 - fy) + (d[(size_t)n1 * w + m] * (1 - fx) + d[(size_t)n1 * w + m1] * fx) * fy) / 255.f; }
  int r = std::max(3, std::max(W, H) / (refine > 1 ? 90 : 200)); guided(I, p, W, H, r, refine == 3 ? .004f : .0008f, A, B); boxBlur(A.data(), a.data(), W, H, r); boxBlur(B.data(), c.data(), W, H, r); b.w = W; b.h = H; b.d.resize(N); for (size_t i = 0; i < N; i++) { float q = a[i] * I[i] + c[i]; if (refine != 3) q = smooth(.12f, .88f, q); b.d[i] = (uint8_t)clampf(q * 255 + .5f, 0, 255); } e->bitmaps[id] = std::move(b); e->view[0].mk.clear(); e->view[1].mk.clear(); e->blur.key = 0; return 0;
}
API int uj_get_bitmap(Engine* e, int id, uint8_t* o, int cap, int* w, int* h) { std::lock_guard<std::mutex> l(e->m); auto it = e->bitmaps.find(id); if (it == e->bitmaps.end()) return -1; *w = it->second.w; *h = it->second.h; if (!o) return (int)it->second.d.size(); if (cap < (int)it->second.d.size()) return -2; std::memcpy(o, it->second.d.data(), it->second.d.size()); return (int)it->second.d.size(); }
API int uj_set_lut(Engine* e, int id, const float* d, int n) { std::lock_guard<std::mutex> l(e->m); if (n < 2 || n > 65) return -1; Cube c; c.n = n; c.d.assign(d, d + (size_t)n * n * n * 3); e->luts[id] = std::move(c); e->cubeKey = 0; return 0; }
API int uj_set_patch(Engine* e, int id, const uint8_t* rgb, int w, int h) { std::lock_guard<std::mutex> l(e->m); Bitmap8 b; b.w = w; b.h = h; b.d.assign(rgb, rgb + (size_t)w * h * 3); e->patches[id] = std::move(b); return 0; }
// ops: count, then per op: type dx dy radius feather opacity patch box[4] nPts (x y)*
API int uj_set_retouch(Engine* e, const float* p, int n) {
  std::lock_guard<std::mutex> l(e->m); int i = 0; auto f = [&] { return i < n ? p[i++] : 0.f; }; int c = (int)f(); vector<RetouchOp> ops; for (int k = 0; k < c && i < n; k++) { RetouchOp o; int s = i; o.type = (int)f(); o.dx = f(); o.dy = f(); o.radius = f(); o.feather = f(); o.opacity = f(); o.patchId = (int)f(); for (float& b : o.box) b = f(); int m = (int)f(); if (m < 1 || m > 200000 || i + m * 2 > n) return -1; o.pts.resize(m); for (auto& q : o.pts) { q.x = f(); q.y = f(); } o.hash = hashBytes(p + s, (i - s) * 4); ops.push_back(std::move(o)); } applyRetouch(*e, ops); return 0;
}
API int uj_find_source(Engine* e, float radius, const float* pts, int n, float* out) { std::lock_guard<std::mutex> l(e->m); RetouchOp o; o.radius = radius; for (int i = 0; i < n; i++) o.pts.push_back({pts[i * 2], pts[i * 2 + 1]}); float dx = 0, dy = 0; findSource(*e, o, dx, dy); out[0] = dx; out[1] = dy; return 0; }
API void uj_auto_tone(Engine* e, float* o) { std::lock_guard<std::mutex> l(e->m); autoTone(*e, o); }
API void uj_auto_wb(Engine* e, float* o) { std::lock_guard<std::mutex> l(e->m); autoWB(*e, o); }
API void uj_pick(Engine* e, float sx, float sy, float* o) {  // out: temp, tint, encoded rgb, Oklab before edits
  std::lock_guard<std::mutex> l(e->m); float c[3], s[3] = {0, 0, 0}, r = std::max(e->sw, e->sh) / 400.f; for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { e->sample(clampf(sx * e->sw + i * r, 0, e->sw - 1.f), clampf(sy * e->sh + j * r, 0, e->sh - 1.f), std::max(1.f, r), false, c); for (int k = 0; k < 3; k++) s[k] += c[k] / 25; } solveWB(s, o[0], o[1]); for (int k = 0; k < 3; k++) o[2 + k] = encode(s[k]); linToLab(s, e->wide, o + 5); }
API void uj_rgb_to_lab(const float* rgb, float* lab) { float c[3] = {uj::decode(rgb[0]), uj::decode(rgb[1]), uj::decode(rgb[2])}; linToLab(c, false, lab); }
API void uj_upright(Engine* e, int mode, const float* l, int n, float* o) { std::lock_guard<std::mutex> g(e->m); upright(*e, mode, l, n, o); }
API void uj_fit_crop(Engine* e, float aspect, float* o) { std::lock_guard<std::mutex> l(e->m); fitCrop(*e, e->rec, aspect, o); }
API int uj_profile_count() { return profileCount(); }
API const char* uj_profile_name(int i) { return profileName(i); }
API const char* uj_profile_group(int i) { return profileGroup(i); }
API int uj_thumb(Engine* e, uint8_t* o, int cap, int* w, int* h) { std::lock_guard<std::mutex> l(e->m); *w = e->thumb.w; *h = e->thumb.h; int n = (int)e->thumb.d.size(); if (o && cap >= n) std::memcpy(o, e->thumb.d.data(), n); return n; }
// Copies level-0 pixels as 8-bit sRGB-encoded RGB (AI tools read tiles this way) and writes them back.
API int uj_read(Engine* e, int x, int y, int w, int h, float* rgb) { std::lock_guard<std::mutex> l(e->m); pool().run(h, [&](int a, int b) { for (int j = a; j < b; j++) for (int i = 0; i < w; i++) { float c[3]; e->getLin(std::min(e->sw - 1, std::max(0, x + i)), std::min(e->sh - 1, std::max(0, y + j)), c); float* o = rgb + ((size_t)j * w + i) * 3; for (int k = 0; k < 3; k++) o[k] = encode(c[k] / e->gain); } }); return 0; }
API int uj_write(Engine* e, int x, int y, int w, int h, const float* rgb, float amount) { std::lock_guard<std::mutex> l(e->m); pool().run(h, [&](int a, int b) { for (int j = a; j < b; j++) for (int i = 0; i < w; i++) { int X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= e->sw || Y >= e->sh) continue; float c[3]; e->getLin(X, Y, c); const float* s = rgb + ((size_t)j * w + i) * 3; for (int k = 0; k < 3; k++) c[k] = uj::decode(mixf(encode(c[k] / e->gain), s[k], amount)) * e->gain; e->setLin(X, Y, c); } }); return 0; }
API void uj_commit(Engine* e) { std::lock_guard<std::mutex> l(e->m); e->mips.clear(); e->buildMips(0, 0, e->sw, e->sh); e->srcVersion++; e->analyse(); }
API int uj_merge_hdr(const uint8_t** im, int n, int w, int h, const float* ev, const char* path) { vector<const uint8_t*> v(im, im + n); vector<float> x(ev, ev + n); vector<uint16_t> o; if (!mergeHDR(v, w, h, x, o)) return -1; FILE* f = fopen(path, "wb"); if (!f) return -2; int32_t hd[4] = {0x36314a55, w, h, 0}; float g = 8; fwrite(hd, 4, 4, f); fwrite(&g, 4, 1, f); size_t k = fwrite(o.data(), 2, o.size(), f); fclose(f); return k == o.size() ? 0 : -3; }
static vector<uint8_t> gPano;
API int uj_panorama(const uint8_t** im, int n, const int* w, const int* h, int* W, int* H) { return panorama(vector<const uint8_t*>(im, im + n), vector<int>(w, w + n), vector<int>(h, h + n), gPano, *W, *H) ? (int)gPano.size() : -1; }
API void uj_panorama_take(uint8_t* o) { std::memcpy(o, gPano.data(), gPano.size()); vector<uint8_t>().swap(gPano); }
// Full-size 16-bit TIFF, written strip by strip so large photos stay light on memory.
API int uj_export_tiff(Engine* e, const char* path, int W, int H, float sharp) {
  FILE* f = fopen(path, "wb"); if (!f) return -1; uint32_t row = (uint32_t)W * 6, data = 8 + 2 + 12 * 12 + 4 + 6 + 16; vector<uint8_t> h(data, 0); auto p16 = [&](size_t o, int v) { h[o] = v & 255; h[o + 1] = v >> 8; }; auto p32 = [&](size_t o, uint32_t v) { for (int i = 0; i < 4; i++) h[o + i] = v >> (8 * i); };
  h[0] = h[1] = 'I'; p16(2, 42); p32(4, 8); p16(8, 12); size_t o = 10; uint32_t ex = 8 + 2 + 12 * 12 + 4; auto tag = [&](int t, int ty, uint32_t n, uint32_t v) { p16(o, t); p16(o + 2, ty); p32(o + 4, n); if (ty == 3 && n == 1) p16(o + 8, v); else p32(o + 8, v); o += 12; };
  tag(256, 4, 1, W); tag(257, 4, 1, H); tag(258, 3, 3, ex); tag(259, 3, 1, 1); tag(262, 3, 1, 2); tag(273, 4, 1, data); tag(277, 3, 1, 3); tag(278, 4, 1, H); tag(279, 4, 1, row * H); tag(282, 5, 1, ex + 6); tag(283, 5, 1, ex + 14); tag(296, 3, 1, 2); p16(ex, 16); p16(ex + 2, 16); p16(ex + 4, 16); p32(ex + 6, 300); p32(ex + 10, 1); p32(ex + 14, 300); p32(ex + 18, 1); fwrite(h.data(), 1, h.size(), f);
  const int S = 384; vector<uint8_t> buf((size_t)row * S); int rc = 0; for (int y = 0; y < H && !rc; y += S) { int n = std::min(S, H - y); rc = uj_render(e, W, n, 0, y / (float)H, 1, (y + n) / (float)H, 0, -1, 16, 0, sharp, buf.data(), row, nullptr); if (!rc && fwrite(buf.data(), row, n, f) != (size_t)n) rc = -2; } fclose(f); return rc;
}
API int uj_version() { return 1; }
