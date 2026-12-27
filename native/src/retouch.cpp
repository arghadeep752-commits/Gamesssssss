// Heal, clone, remove and red-eye. Pixels under each edit are saved so any edit can be undone or changed later.
#include "engine.h"
namespace uj {
struct Region { int x, y, w, h; Plane a; };
static Region cover(const Engine& e, const RetouchOp& op) {
  float dim = (float)std::max(e.sw, e.sh), rad = std::max(2.f, op.radius * dim), x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (auto& p : op.pts) { x0 = std::min(x0, p.x * e.sw - rad); y0 = std::min(y0, p.y * e.sh - rad); x1 = std::max(x1, p.x * e.sw + rad); y1 = std::max(y1, p.y * e.sh + rad); }
  Region r; r.x = std::max(0, (int)x0 - 1); r.y = std::max(0, (int)y0 - 1); r.w = std::min(e.sw, (int)x1 + 2) - r.x; r.h = std::min(e.sh, (int)y1 + 2) - r.y; if (r.w <= 0 || r.h <= 0) { r.w = r.h = 0; return r; }
  r.a.assign((size_t)r.w * r.h, 0); float in = 1 - clampf(op.feather, .04f, .95f);
  pool().run(r.h, [&](int a, int b) { for (int y = a; y < b; y++) for (int x = 0; x < r.w; x++) { float px = r.x + x + .5f, py = r.y + y + .5f, d = 1e9; for (size_t i = 0; i < op.pts.size(); i++) { float ax = op.pts[i].x * e.sw, ay = op.pts[i].y * e.sh; if (op.pts.size() == 1) d = std::hypot(px - ax, py - ay); else if (i) { float bx = op.pts[i - 1].x * e.sw, by = op.pts[i - 1].y * e.sh, vx = ax - bx, vy = ay - by, l = vx * vx + vy * vy, t = l < 1e-6f ? 0 : clampf(((px - bx) * vx + (py - by) * vy) / l, 0, 1); d = std::min(d, std::hypot(px - bx - vx * t, py - by - vy * t)); } } d /= rad; r.a[(size_t)y * r.w + x] = d >= 1 ? 0 : 1 - smooth(in, 1, d); } }, 4);
  return r;
}
void findSource(Engine& e, const RetouchOp& op, float& dx, float& dy) {
  // Looks around the spot for the area whose border matches best.
  if (op.pts.empty()) return; int l = 0; float dim = (float)std::max(e.sw, e.sh), rad = std::max(2.f, op.radius * dim); float x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (auto& p : op.pts) { x0 = std::min(x0, p.x * e.sw); y0 = std::min(y0, p.y * e.sh); x1 = std::max(x1, p.x * e.sw); y1 = std::max(y1, p.y * e.sh); }
  float ex = (x1 - x0) / 2 + rad, ey = (y1 - y0) / 2 + rad, s = std::max(1.f, rad / 9); (void)l; vector<Pt> ring; for (size_t i = 0; i < op.pts.size(); i += std::max<size_t>(1, op.pts.size() / 24)) for (int k = 0; k < 16; k++) { float a = k * .3926991f, X = op.pts[i].x * e.sw + std::cos(a) * rad * 1.12f, Y = op.pts[i].y * e.sh + std::sin(a) * rad * 1.12f; bool in = false; for (auto& q : op.pts) if (std::hypot(q.x * e.sw - X, q.y * e.sh - Y) < rad * 1.02f) { in = true; break; } if (!in && X > 0 && Y > 0 && X < e.sw && Y < e.sh) ring.push_back({X, Y}); }
  vector<float> ref(ring.size() * 3); for (size_t i = 0; i < ring.size(); i++) { float c[3]; e.sample(ring[i].x, ring[i].y, s, false, c); for (int k = 0; k < 3; k++) ref[i * 3 + k] = std::sqrt(c[k]); }
  double best = 1e30; for (int ri = 0; ri < 6; ri++) for (int k = 0; k < 28; k++) { float a = k * .2243995f + ri * .11f, m = 1.f + ri * .42f, ox = std::cos(a) * (ex * 1.15f * m + rad * .4f), oy = std::sin(a) * (ey * 1.15f * m + rad * .4f); if (std::fabs(ox) < ex * 1.0f && std::fabs(oy) < ey * 1.0f && std::hypot(ox / (2 * ex), oy / (2 * ey)) < .5f) continue; if (x0 - rad + ox < 0 || y0 - rad + oy < 0 || x1 + rad + ox >= e.sw || y1 + rad + oy >= e.sh) continue;
    double E = 0, V = 0, m1 = 0; int n = 0; float D[3] = {0, 0, 0}; for (size_t i = 0; i < ring.size(); i++) { float c[3]; e.sample(ring[i].x + ox, ring[i].y + oy, s, false, c); for (int q = 0; q < 3; q++) { float d = std::sqrt(c[q]) - ref[i * 3 + q]; D[q] += d; E += d * d; } n++; } for (float q : D) E -= .6 * q * q / std::max(1, n);
    for (int i = 0; i < 24; i++) { auto& p = op.pts[(size_t)i * op.pts.size() / 24]; float c[3]; e.sample(p.x * e.sw + ox + rad * .6f * std::cos(i * 2.4f), p.y * e.sh + oy + rad * .6f * std::sin(i * 2.4f), s, false, c); float q = std::sqrt(c[1]); V += q * q; m1 += q; } V = V / 24 - (m1 / 24) * (m1 / 24); double sc = E / std::max(1, n) + V * .35 + ri * 2e-5; if (sc < best) { best = sc; dx = ox / e.sw; dy = oy / e.sh; } }
}
// Smooth membrane that carries the border difference inward (coarse-to-fine relaxation).
static void membrane(vector<float>& d, const vector<uint8_t>& known, int w, int h) {
  if (w > 6 && h > 6) { int W = (w + 1) / 2, H = (h + 1) / 2; vector<float> D((size_t)W * H * 3, 0.f); vector<uint8_t> K((size_t)W * H, 0); for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { float s[3] = {0, 0, 0}; int n = 0; for (int j = 0; j < 4; j++) { int u = x * 2 + (j & 1), v = y * 2 + (j >> 1); if (u < w && v < h && known[(size_t)v * w + u]) { n++; for (int k = 0; k < 3; k++) s[k] += d[((size_t)v * w + u) * 3 + k]; } } if (n) { K[(size_t)y * W + x] = 1; for (int k = 0; k < 3; k++) D[((size_t)y * W + x) * 3 + k] = s[k] / n; } } membrane(D, K, W, H); for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) if (!known[(size_t)y * w + x]) for (int k = 0; k < 3; k++) d[((size_t)y * w + x) * 3 + k] = D[((size_t)(y / 2) * W + x / 2) * 3 + k]; }
  int it = w * h < 4000 ? 60 : 14; for (int i = 0; i < it; i++) for (int c = 0; c < 2; c++) for (int y = 0; y < h; y++) for (int x = (y + c) & 1; x < w; x += 2) { size_t q = (size_t)y * w + x; if (known[q]) continue; for (int k = 0; k < 3; k++) { float s = 0; int n = 0; if (x) { s += d[(q - 1) * 3 + k]; n++; } if (x < w - 1) { s += d[(q + 1) * 3 + k]; n++; } if (y) { s += d[(q - w) * 3 + k]; n++; } if (y < h - 1) { s += d[(q + w) * 3 + k]; n++; } d[q * 3 + k] = s / n; } }
}
static void applyOne(Engine& e, RetouchOp& op) {
  Region r = cover(e, op); int B = e.bpp() * 3; Patch sv{r.x, r.y, r.w, r.h, {}}; sv.save.resize((size_t)r.w * r.h * B); uint8_t* px = e.px16.empty() ? e.px8.data() : (uint8_t*)e.px16.data(); for (int y = 0; y < r.h; y++) std::memcpy(&sv.save[(size_t)y * r.w * B], px + ((size_t)(r.y + y) * e.sw + r.x) * B, (size_t)r.w * B); e.saved.push_back(std::move(sv)); if (!r.w) return;
  size_t N = (size_t)r.w * r.h; auto clampi = [](int v, int m) { return v < 0 ? 0 : v >= m ? m - 1 : v; };
  if (op.type == 3) {
    pool().run(r.h, [&](int a, int b) { for (int y = a; y < b; y++) for (int x = 0; x < r.w; x++) { float w = r.a[(size_t)y * r.w + x] * op.opacity; if (w <= 0) continue; float c[3]; e.getLin(r.x + x, r.y + y, c); float R = encode(c[0]), G = encode(c[1]), Bl = encode(c[2]), red = smooth(.10f, .30f, R - std::max(G, Bl)); w *= red; if (w <= 0) continue; float t = std::min(c[1], c[2]) * .55f; for (float& q : c) q = mixf(q, t, w); e.setLin(r.x + x, r.y + y, c); } }); 
  } else {
    vector<float> src(N * 3); const Bitmap8* pt = nullptr; if (op.type == 2) { auto it = e.patches.find(op.patchId); if (it == e.patches.end()) return; pt = &it->second; }
    int ox = (int)std::lround(op.dx * e.sw), oy = (int)std::lround(op.dy * e.sh);
    pool().run(r.h, [&](int a, int b) { for (int y = a; y < b; y++) for (int x = 0; x < r.w; x++) { float* c = &src[((size_t)y * r.w + x) * 3]; if (pt) { float u = ((r.x + x + .5f) / e.sw - op.box[0]) / (op.box[2] - op.box[0]) * pt->w - .5f, v = ((r.y + y + .5f) / e.sh - op.box[1]) / (op.box[3] - op.box[1]) * pt->h - .5f; u = clampf(u, 0, pt->w - 1.001f); v = clampf(v, 0, pt->h - 1.001f); int i = (int)u, j = (int)v; float fx = u - i, fy = v - j; for (int k = 0; k < 3; k++) { auto q = [&](int X, int Y) { return decode(pt->d[((size_t)std::min(Y, pt->h - 1) * pt->w + std::min(X, pt->w - 1)) * 3 + k] / 255.f); }; c[k] = (q(i, j) * (1 - fx) + q(i + 1, j) * fx) * (1 - fy) + (q(i, j + 1) * (1 - fx) + q(i + 1, j + 1) * fx) * fy; } } else e.getLin(clampi(r.x + x + ox, e.sw), clampi(r.y + y + oy, e.sh), c); } });
    if (op.type != 1) {  // match tone along the border
      int st = std::max(1, std::max(r.w, r.h) / 160), W = (r.w + st - 1) / st, H = (r.h + st - 1) / st; vector<float> d((size_t)W * H * 3, 0.f); vector<uint8_t> kn((size_t)W * H, 0);
      for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { int X = std::min(r.w - 1, x * st + st / 2), Y = std::min(r.h - 1, y * st + st / 2); size_t q = (size_t)Y * r.w + X; if (r.a[q] < .02f) { float c[3] = {0, 0, 0}, s[3] = {0, 0, 0}; int n = 0; for (int j = 0; j < st; j += std::max(1, st / 3)) for (int i = 0; i < st; i += std::max(1, st / 3)) { int u = std::min(r.w - 1, x * st + i), v = std::min(r.h - 1, y * st + j); float t[3]; e.getLin(r.x + u, r.y + v, t); for (int k = 0; k < 3; k++) { c[k] += std::sqrt(t[k]); s[k] += std::sqrt(src[((size_t)v * r.w + u) * 3 + k]); } n++; } kn[(size_t)y * W + x] = 1; for (int k = 0; k < 3; k++) d[((size_t)y * W + x) * 3 + k] = (c[k] - s[k]) / n; } }
      membrane(d, kn, W, H); pool().run(r.h, [&](int a, int b) { for (int y = a; y < b; y++) for (int x = 0; x < r.w; x++) { float u = clampf((x - st / 2) / (float)st, 0, W - 1.001f), v = clampf((y - st / 2) / (float)st, 0, H - 1.001f); int i = (int)u, j = (int)v, i1 = std::min(i + 1, W - 1), j1 = std::min(j + 1, H - 1); float fx = u - i, fy = v - j; for (int k = 0; k < 3; k++) { float D = (d[((size_t)j * W + i) * 3 + k] * (1 - fx) + d[((size_t)j * W + i1) * 3 + k] * fx) * (1 - fy) + (d[((size_t)j1 * W + i) * 3 + k] * (1 - fx) + d[((size_t)j1 * W + i1) * 3 + k] * fx) * fy; float& q = src[((size_t)y * r.w + x) * 3 + k]; float z = std::max(0.f, std::sqrt(q) + D); q = z * z; } } });
    }
    pool().run(r.h, [&](int a, int b) { for (int y = a; y < b; y++) for (int x = 0; x < r.w; x++) { float w = r.a[(size_t)y * r.w + x] * op.opacity; if (w <= 0) continue; float c[3]; e.getLin(r.x + x, r.y + y, c); const float* s = &src[((size_t)y * r.w + x) * 3]; for (int k = 0; k < 3; k++) c[k] = mixf(c[k], s[k], w); e.setLin(r.x + x, r.y + y, c); } });
  }
  e.buildMips(r.x, r.y, r.x + r.w, r.y + r.h);
}
void applyRetouch(Engine& e, vector<RetouchOp>& ops) {
  size_t k = 0; while (k < ops.size() && k < e.ops.size() && ops[k].hash == e.ops[k].hash) k++; if (k == e.ops.size() && k == ops.size()) return;
  int B = e.bpp() * 3; uint8_t* px = e.px16.empty() ? e.px8.data() : (uint8_t*)e.px16.data();
  while (e.saved.size() > k) { Patch& p = e.saved.back(); for (int y = 0; y < p.h; y++) std::memcpy(px + ((size_t)(p.y + y) * e.sw + p.x) * B, &p.save[(size_t)y * p.w * B], (size_t)p.w * B); if (p.w) e.buildMips(p.x, p.y, p.x + p.w, p.y + p.h); e.saved.pop_back(); }
  for (size_t i = k; i < ops.size(); i++) { applyOne(e, ops[i]); if (e.saved.size() <= i) e.saved.push_back({0, 0, 0, 0, {}}); }
  e.ops = ops; e.srcVersion++;
}
}  // namespace uj
