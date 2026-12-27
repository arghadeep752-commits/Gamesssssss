// Source handling, geometry, masks and the render pass.
#include "engine.h"
namespace uj {
// ---------------------------------------------------------------- thread pool
Pool::Pool() { int n = std::max(1, std::min(8, (int)std::thread::hardware_concurrency())) - 1; for (int i = 0; i < n; i++) th_.emplace_back([this] { work(); }); }
Pool::~Pool() { { std::lock_guard<std::mutex> l(m_); quit_ = true; } cv_.notify_all(); for (auto& t : th_) t.join(); }
void Pool::work() {
  int seen = 0;
  for (;;) {
    std::unique_lock<std::mutex> l(m_);
    cv_.wait(l, [&] { return quit_ || gen_ != seen; });
    if (quit_) return;
    seen = gen_; auto* f = fn_; int n = n_, g = grain_; if (!f) continue; busy_++; l.unlock();
    for (int i; (i = next_.fetch_add(g)) < n;) (*f)(i, std::min(n, i + g));
    l.lock(); if (--busy_ == 0) done_.notify_all();
  }
}
static thread_local bool inPool = false;
void Pool::run(int n, const std::function<void(int, int)>& fn, int grain) {
  if (n <= 0) return;
  if (inPool || th_.empty() || n <= grain) { fn(0, n); return; }
  std::lock_guard<std::mutex> o(outer_);
  std::function<void(int, int)> f = [&](int a, int b) { inPool = true; fn(a, b); inPool = false; };
  { std::lock_guard<std::mutex> l(m_); fn_ = &f; n_ = n; grain_ = grain; next_ = 0; gen_++; }
  cv_.notify_all();
  for (int i; (i = next_.fetch_add(grain)) < n;) f(i, std::min(n, i + grain));
  std::unique_lock<std::mutex> l(m_); fn_ = nullptr; done_.wait(l, [&] { return busy_ == 0; });
}
Pool& pool() { static Pool p; return p; }

// ---------------------------------------------------------------- recipe
Recipe::Recipe() {
  std::memset(g, 0, sizeof(g));
  g[CROP_X] = g[CROP_Y] = 0.5f; g[CROP_W] = g[CROP_H] = 1; g[SHARP_RADIUS] = 1; g[SHARP_DETAIL] = 25; g[VIG_MID] = 50; g[VIG_FEATHER] = 50;
  g[GRAIN_SIZE] = 25; g[GRAIN_ROUGH] = 50; g[NR_LUM_DETAIL] = 50; g[NR_COL_DETAIL] = 50; g[NR_COL_SMOOTH] = 50; g[PROFILE_AMT] = 100;
  g[PC_S1] = 25; g[PC_S2] = 50; g[PC_S3] = 75; g[LENS_DIST_AMT] = g[LENS_VIG_AMT] = 100; g[BLUR_DEPTH_ID] = -1; g[MAN_VIG_MID] = 50; g[BLUR_FAR] = 1;
  g[DEF_P_LO] = 290; g[DEF_P_HI] = 345; g[DEF_G_LO] = 120; g[DEF_G_HI] = 175;
}
struct Cur {
  const float* p; int n, i = 0; bool ok = true;
  float f() { if (i >= n) { ok = false; return 0; } float v = p[i++]; return std::isfinite(v) ? v : 0; }
  int count(int mx) { int c = (int)f(); if (c < 0 || c > mx || (c > 0 && i >= n)) { ok = false; return 0; } return c; }
  void pts(vector<Pt>& o, int mx) { int c = count(mx); o.resize(c); for (auto& q : o) { q.x = f(); q.y = f(); } }
  void color(ColorBlock& c) {
    for (float& v : c.mix) v = f(); for (float& v : c.bw) v = f(); for (float& v : c.grade) v = f(); for (float& v : c.cal) v = f();
    int k = count(32); c.points.resize(k);
    for (auto& q : c.points) { q.L = f(); q.C = f(); q.h = f(); q.dh = f(); q.ds = f(); q.dl = f(); q.var = f(); q.range = f(); }
  }
};
bool Recipe::parse(const float* p, int n) {
  Cur c{p, n};
  for (float& v : g) v = c.f();
  for (auto& q : curve) c.pts(q, 64);
  c.color(color);
  masks.clear(); int nm = c.count(64);
  for (int i = 0; i < nm && c.ok; i++) {
    Mask m; m.on = c.f() != 0; m.invert = c.f() != 0; m.amount = c.f();
    for (float& v : m.v) v = c.f();
    c.pts(m.curve, 64); m.hasColor = c.f() != 0; if (m.hasColor) c.color(m.color);
    int nc = c.count(64), start = c.i;
    for (int k = 0; k < nc && c.ok; k++) {
      Component q; int s = c.i; q.type = (int)c.f(); q.op = (int)c.f(); q.invert = c.f() != 0;
      if (q.type == 0) {
        int ns = c.count(4096); q.strokes.resize(ns);
        for (auto& t : q.strokes) { t.erase = c.f(); t.size = c.f(); t.feather = c.f(); t.flow = c.f(); t.density = c.f(); t.autoMask = c.f(); c.pts(t.pts, 1 << 18); if (!c.ok) break; }
      } else { q.bitmap = (int)c.f(); for (float& v : q.p) v = c.f(); int k2 = c.count(64); q.samples.resize(k2 * 3); for (float& v : q.samples) v = c.f(); }
      q.hash = hashBytes(p + s, (c.i - s) * 4); m.comps.push_back(std::move(q));
    }
    m.hash = hashBytes(p + start, std::max(0, c.i - start) * 4, m.invert ? 7 : 3);
    masks.push_back(std::move(m));
  }
  return c.ok;
}

// ---------------------------------------------------------------- source pixels
static float kDec8[256]; static float kDec16[65536 / 16 + 2];
static bool decInit = [] { for (int i = 0; i < 256; i++) kDec8[i] = decode(i / 255.f); return true; }();
void Engine::getLin(int x, int y, float* c) const {
  size_t i = ((size_t)y * sw + x) * 3;
  if (px16.empty()) { c[0] = kDec8[px8[i]]; c[1] = kDec8[px8[i + 1]]; c[2] = kDec8[px8[i + 2]]; }
  else for (int k = 0; k < 3; k++) { float v = px16[i + k] * (1 / 65535.f); c[k] = v * v * gain; }
}
void Engine::setLin(int x, int y, const float* c) {
  size_t i = ((size_t)y * sw + x) * 3;
  if (px16.empty()) for (int k = 0; k < 3; k++) px8[i + k] = (uint8_t)clampf(encode(c[k]) * 255.f + .5f, 0, 255);
  else for (int k = 0; k < 3; k++) px16[i + k] = (uint16_t)clampf(std::sqrt(std::max(0.f, c[k] / gain)) * 65535.f + .5f, 0, 65535);
}
static inline void get16(const Img16& m, int x, int y, float g, float* c) {
  const uint16_t* p = &m.d[((size_t)y * m.w + x) * 3];
  for (int k = 0; k < 3; k++) { float v = p[k] * (1 / 65535.f); c[k] = v * v * g; }
}
void Engine::buildMips(int x0, int y0, int x1, int y1) {
  bool all = mips.empty();
  if (all) { int w = sw, h = sh; while (std::max(w, h) > 400) { w = (w + 1) / 2; h = (h + 1) / 2; Img16 m; m.w = w; m.h = h; m.d.resize((size_t)w * h * 3); mips.push_back(std::move(m)); } }
  for (size_t l = 0; l < mips.size(); l++) {
    Img16& d = mips[l]; const Img16* s = l ? &mips[l - 1] : nullptr; int pw = l ? s->w : sw, ph = l ? s->h : sh;
    x0 = std::max(0, x0 / 2 - 1); y0 = std::max(0, y0 / 2 - 1); x1 = std::min(d.w, x1 / 2 + 2); y1 = std::min(d.h, y1 / 2 + 2);
    pool().run(y1 - y0, [&](int a, int b) {
      for (int y = y0 + a; y < y0 + b; y++) for (int x = x0; x < x1; x++) {
        float t[3] = {0, 0, 0}, c[3];
        for (int j = 0; j < 4; j++) { int u = std::min(pw - 1, x * 2 + (j & 1)), v = std::min(ph - 1, y * 2 + (j >> 1)); if (s) get16(*s, u, v, gain, c); else getLin(u, v, c); for (int k = 0; k < 3; k++) t[k] += c[k]; }
        uint16_t* o = &d.d[((size_t)y * d.w + x) * 3];
        for (int k = 0; k < 3; k++) o[k] = (uint16_t)clampf(std::sqrt(t[k] * .25f / gain) * 65535.f + .5f, 0, 65535);
      }
    }, 16);
  }
}
void Engine::finishLoad() {
  mips.clear(); buildMips(0, 0, sw, sh); caDone = false; caR = caB = 1; ops.clear(); saved.clear(); rasters.clear(); bitmaps.clear();
  blur.key = 0; for (auto& v : view) v.key = 0; srcVersion++; analyse();
}
void Engine::sample(float x, float y, float s, bool cubic, float* c) const {  // x,y in level-0 pixels
  int l = s <= 1.3f ? -1 : std::min((int)mips.size() - 1, (int)std::floor(std::log2(s) + 0.25f) - 1);
  int w = sw, h = sh; float k = 1; if (l >= 0) { w = mips[l].w; h = mips[l].h; k = 1.f / (float)(2 << l); }
  float fx = x * k - .5f, fy = y * k - .5f; int ix = (int)std::floor(fx), iy = (int)std::floor(fy); fx -= ix; fy -= iy;
  auto at = [&](int a, int b, float* o) { a = a < 0 ? 0 : (a >= w ? w - 1 : a); b = b < 0 ? 0 : (b >= h ? h - 1 : b); if (l < 0) getLin(a, b, o); else get16(mips[l], a, b, gain, o); };
  float t[3]; c[0] = c[1] = c[2] = 0;
  if (!cubic) {
    float wx[2] = {1 - fx, fx}, wy[2] = {1 - fy, fy};
    for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { at(ix + i, iy + j, t); float q = wx[i] * wy[j]; c[0] += t[0] * q; c[1] += t[1] * q; c[2] += t[2] * q; }
    return;
  }
  auto cr = [](float f, float* o) { float f2 = f * f, f3 = f2 * f; o[0] = -.5f * f3 + f2 - .5f * f; o[1] = 1.5f * f3 - 2.5f * f2 + 1; o[2] = -1.5f * f3 + 2 * f2 + .5f * f; o[3] = .5f * f3 - .5f * f2; };
  float wx[4], wy[4]; cr(fx, wx); cr(fy, wy);
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) { at(ix + i - 1, iy + j - 1, t); float q = wx[i] * wy[j]; c[0] += t[0] * q; c[1] += t[1] * q; c[2] += t[2] * q; }
  for (int i = 0; i < 3; i++) if (c[i] < 0) c[i] = 0;
}

// ---------------------------------------------------------------- geometry
static void inv3(const float* m, float* o) {
  double a = m[0], b = m[1], c = m[2], d = m[3], e = m[4], f = m[5], g = m[6], h = m[7], i = m[8];
  double D = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g); if (std::fabs(D) < 1e-12) D = 1e-12;
  double r[9] = {e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d};
  for (int k = 0; k < 9; k++) o[k] = (float)(r[k] / D);
}
static void mul3(const float* a, const float* b, float* o) { float t[9]; for (int r = 0; r < 3; r++) for (int c = 0; c < 3; c++) t[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]; std::memcpy(o, t, 36); }
void GeoMap::build(const Recipe& r, int w, int h) {
  const float* g = r.g; SW = w; SH = h; q = ((int)g[QUARTER] % 4 + 4) % 4; fh = g[FLIP_H] != 0; fv = g[FLIP_V] != 0;
  OW = q & 1 ? h : w; OH = q & 1 ? w : h; half = .5f * std::max(OW, OH);
  cx = g[CROP_X]; cy = g[CROP_Y]; cw = std::max(.01f, g[CROP_W]); ch = std::max(.01f, g[CROP_H]);
  float a = g[CROP_ANGLE] / 57.29578f; ca = std::cos(a); sa = std::sin(a);
  float v = g[GEO_V] / 100 * .42f, hz = g[GEO_H] / 100 * .42f, ro = g[GEO_ROT] / 57.29578f, as = std::exp2(g[GEO_ASPECT] / 100 * .5f), sc = g[GEO_SCALE] == 0 ? 1 : g[GEO_SCALE] / 100;
  float P[9] = {1, 0, 0, 0, 1, 0, hz, v, 1}, R[9] = {std::cos(ro), -std::sin(ro), 0, std::sin(ro), std::cos(ro), 0, 0, 0, 1};
  float S[9] = {sc * std::sqrt(as), 0, g[GEO_X] / 100, 0, sc / std::sqrt(as), -g[GEO_Y] / 100, 0, 0, 1}, M[9];
  mul3(R, P, M); mul3(S, M, M); inv3(M, inv);
  float k = g[LENS_ON] ? g[LENS_DIST_AMT] / 100 : 0; la = g[LENS_A] * k; lb = g[LENS_B] * k; lc = g[LENS_C] * k;
  lensNorm = std::max(OW, OH) / (float)std::max(1, std::min(OW, OH)); man = g[MAN_DIST] / 100 * .28f;
  outW = cw * OW; outH = ch * OH;
}
void GeoMap::toSource(float u, float v, float& sx, float& sy) const {
  float dx = (u - .5f) * cw * OW, dy = (v - .5f) * ch * OH;
  float x = (cx * OW + dx * ca - dy * sa - .5f * OW) / half, y = (cy * OH + dx * sa + dy * ca - .5f * OH) / half;
  float w = inv[6] * x + inv[7] * y + inv[8]; if (w < .02f) { sx = sy = -9; return; }
  float X = (inv[0] * x + inv[1] * y + inv[2]) / w, Y = (inv[3] * x + inv[4] * y + inv[5]) / w;
  float r2 = X * X + Y * Y, k = 1 + man * r2 * .7f;
  if (la || lb || lc) { float r = std::sqrt(r2) * lensNorm; k *= r * (r * (r * la + lb) + lc) + 1 - la - lb - lc; }
  X = X * k * half / OW + .5f; Y = Y * k * half / OH + .5f;
  if (fh) X = 1 - X; if (fv) Y = 1 - Y;
  switch (q) { case 1: sx = Y; sy = 1 - X; break; case 2: sx = 1 - X; sy = 1 - Y; break; case 3: sx = 1 - Y; sy = X; break; default: sx = X; sy = Y; }
}
bool GeoMap::toOutput(float tx, float ty, float& u, float& v) const {  // Newton solve of toSource
  u = v = .5f;
  for (int i = 0; i < 24; i++) {
    float a, b, ax, ay, bx, by; const float e = 1e-3f; toSource(u, v, a, b); toSource(u + e, v, ax, ay); toSource(u, v + e, bx, by);
    float j00 = (ax - a) / e, j01 = (bx - a) / e, j10 = (ay - b) / e, j11 = (by - b) / e, D = j00 * j11 - j01 * j10, rx = tx - a, ry = ty - b;
    if (std::fabs(D) < 1e-9f) return false;
    float du = (rx * j11 - ry * j01) / D, dv = (ry * j00 - rx * j10) / D, m = std::max(std::fabs(du), std::fabs(dv)); if (m > .5f) { du *= .5f / m; dv *= .5f / m; }
    u += du; v += dv; if (m < 1e-5f) return true;
  }
  return std::fabs(u) < 4 && std::fabs(v) < 4;
}

// ---------------------------------------------------------------- masks
static uint8_t samp8(const Bitmap8& b, float u, float v) {
  float x = u * b.w - .5f, y = v * b.h - .5f; x = clampf(x, 0, b.w - 1.001f); y = clampf(y, 0, b.h - 1.001f);
  int i = (int)x, j = (int)y; float fx = x - i, fy = y - j; int i1 = std::min(i + 1, b.w - 1), j1 = std::min(j + 1, b.h - 1); const uint8_t* d = b.d.data();
  return (uint8_t)((d[j * b.w + i] * (1 - fx) + d[j * b.w + i1] * fx) * (1 - fy) + (d[j1 * b.w + i] * (1 - fx) + d[j1 * b.w + i1] * fx) * fy + .5f);
}
static float sampF(const Bitmap8& b, float u, float v) {
  float x = clampf(u * b.w - .5f, 0, b.w - 1.001f), y = clampf(v * b.h - .5f, 0, b.h - 1.001f);
  int i = (int)x, j = (int)y; float fx = x - i, fy = y - j; int i1 = std::min(i + 1, b.w - 1), j1 = std::min(j + 1, b.h - 1); const uint8_t* d = b.d.data();
  return ((d[j * b.w + i] * (1 - fx) + d[j * b.w + i1] * fx) * (1 - fy) + (d[j1 * b.w + i] * (1 - fx) + d[j1 * b.w + i1] * fx) * fy) * (1 / 255.f);
}
const Bitmap8& Engine::brush(const Component& c) {
  // Strokes are painted once and kept, so a growing stroke only adds new dabs.
  uint64_t head = 11; if (!c.strokes.empty()) { auto& s = c.strokes[0]; head = hashBytes(&s, 6 * 4); if (!s.pts.empty()) head = hashBytes(&s.pts[0], 8, head); }
  Raster& R = rasters[head]; int W = thumb.w, H = thumb.h;
  if (R.full == c.hash && R.img.w) return R.img;
  bool grow = R.img.w == W && (int)c.strokes.size() >= R.strokes && R.strokes > 0 && (int)c.strokes[R.strokes - 1].pts.size() >= R.pts;
  // Growing is only valid while earlier strokes are untouched.
  uint64_t pre = 5; if (grow) for (int i = 0; i < R.strokes; i++) { auto& s = c.strokes[i]; pre = hashBytes(&s, 24, pre); pre = hashBytes(s.pts.data(), (i == R.strokes - 1 ? R.pts : s.pts.size()) * 8, pre); }
  if (!grow || pre != R.head) { R.img.w = W; R.img.h = H; R.img.d.assign((size_t)W * H, 0); R.strokes = 0; R.pts = 0; }
  float dim = (float)std::max(W, H); int s0 = std::max(0, R.strokes - 1), p0 = R.pts;
  for (int si = s0; si < (int)c.strokes.size(); si++) {
    const Stroke& s = c.strokes[si]; float rad = std::max(1.f, s.size * dim * .5f); int pi = si == s0 ? p0 : 0;
    auto dab = [&](float cx, float cy) {
      int x0 = std::max(0, (int)(cx - rad - 1)), x1 = std::min(W - 1, (int)(cx + rad + 1)), y0 = std::max(0, (int)(cy - rad - 1)), y1 = std::min(H - 1, (int)(cy + rad + 1));
      if (x0 > x1 || y0 > y1) return;
      float in = 1 - clampf(s.feather, 0, .98f), dens = s.density * 255; int mx = std::min(W - 1, std::max(0, (int)cx)), my = std::min(H - 1, std::max(0, (int)cy)); const uint8_t* ref = &thumb.d[((size_t)my * W + mx) * 3];
      for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) {
        float d = std::hypot(x + .5f - cx, y + .5f - cy) / rad; if (d >= 1) continue;
        float f = d <= in ? 1 : 1 - smooth(in, 1, d); f *= s.flow;
        if (s.autoMask) { const uint8_t* q = &thumb.d[((size_t)y * W + x) * 3]; float e = 0; for (int k = 0; k < 3; k++) { float t = (float)q[k] - ref[k]; e += t * t; } f *= std::exp(-e / (2 * 26.f * 26.f)); }
        uint8_t& o = R.img.d[(size_t)y * W + x];
        if (s.erase) o = (uint8_t)(o * (1 - f) + .3f); else if (o < dens) o = (uint8_t)std::min(dens, o + (255 - o) * f + .5f);
      }
    };
    float step = std::max(1.f, rad * .18f);
    for (int i = pi; i < (int)s.pts.size(); i++) {
      float x = s.pts[i].x * W, y = s.pts[i].y * H;
      if (i == 0) { dab(x, y); continue; }
      float px = s.pts[i - 1].x * W, py = s.pts[i - 1].y * H, L = std::hypot(x - px, y - py); int n = std::max(1, (int)std::ceil(L / step));
      for (int k = 1; k <= n; k++) dab(px + (x - px) * k / n, py + (y - py) * k / n);
    }
  }
  R.strokes = (int)c.strokes.size(); R.pts = R.strokes ? (int)c.strokes.back().pts.size() : 0;
  pre = 5; for (int i = 0; i < R.strokes; i++) { auto& s = c.strokes[i]; pre = hashBytes(&s, 24, pre); pre = hashBytes(s.pts.data(), s.pts.size() * 8, pre); }
  R.head = pre; R.full = c.hash; return R.img;
}
void Engine::maskWeights(View& v, const Mask& m, vector<uint16_t>& out) {
  size_t N = (size_t)v.w * v.h; out.assign(N, 0); bool first = true; float asp = sh / (float)sw;
  for (const Component& c : m.comps) {
    const Bitmap8* bm = nullptr; if (c.type == 0) bm = &brush(c); else if (c.bitmap >= 0) { auto it = bitmaps.find(c.bitmap); if (it != bitmaps.end()) bm = &it->second; }
    bool f0 = first; first = false;
    pool().run(v.h, [&](int a, int b) {
      for (int y = a; y < b; y++) for (int x = 0; x < v.w; x++) {
        size_t i = (size_t)y * v.w + x; float sx = v.sx[i], sy = v.sy[i], w = 0;
        if (sx > -8) switch (c.type) {
          case 0: case 3: w = bm ? sampF(*bm, sx, sy) : 0; break;
          case 1: { float dx = c.p[2] - c.p[0], dy = (c.p[3] - c.p[1]) * asp, l = dx * dx + dy * dy, t = l < 1e-9f ? 0 : ((sx - c.p[0]) * dx + (sy - c.p[1]) * asp * dy) / l; w = 1 - smooth(0, 1, t); break; }
          case 2: { float dx = sx - c.p[0], dy = (sy - c.p[1]) * asp, ca = std::cos(c.p[4]), sa = std::sin(c.p[4]); float X = (dx * ca + dy * sa) / std::max(1e-4f, c.p[2]), Y = (-dx * sa + dy * ca) / std::max(1e-4f, c.p[3]); w = 1 - smooth(1 - clampf(c.p[5], .01f, 1), 1.0001f, std::sqrt(X * X + Y * Y)); break; }
          case 4: { float rgb[3] = {v.r[i], v.g[i], v.b[i]}, lab[3]; linToLab(rgb, wide, lab); float tol = .025f + c.p[0] / 100 * .12f, best = 9;
            for (size_t k = 0; k + 2 < c.samples.size(); k += 3) { float dl = (lab[0] - c.samples[k]) * .45f, da = lab[1] - c.samples[k + 1], db = lab[2] - c.samples[k + 2]; best = std::min(best, std::sqrt(dl * dl + da * da + db * db)); }
            w = 1 - smooth(tol * .55f, tol * 1.6f, best); break; }
          case 5: case 6: { float t; if (c.type == 6) t = bm ? sampF(*bm, sx, sy) : 0; else t = encode(fexp2(v.T[i])); w = smooth(c.p[0] - std::max(.004f, c.p[2]), c.p[0], t) * (1 - smooth(c.p[1], c.p[1] + std::max(.004f, c.p[3]), t)); break; }
        }
        if (c.invert) w = 1 - w;
        float o = out[i] / 65535.f; o = f0 ? (c.op == 1 ? 0 : w) : c.op == 0 ? 1 - (1 - o) * (1 - w) : c.op == 1 ? o * (1 - w) : o * w;
        out[i] = (uint16_t)(o * 65535.f + .5f);
      }
    });
  }
  if (m.invert) for (auto& q : out) q = 65535 - q;
}

// ---------------------------------------------------------------- resampled view with cached local maps
static void atrous(Plane& p, const Plane* guide, int w, int h, int levels, const float* thr, float gs) {
  Plane tmp(p.size()), out(p.size()); static const float K[3] = {.375f, .25f, .0625f};
  Plane acc(p.size(), 0.f);
  for (int l = 0; l < levels; l++) {
    int st = 1 << l; const Plane& G = guide ? *guide : p; float inv = 1 / (gs * gs), t = thr[l];
    pool().run(h, [&](int a, int b) { for (int y = a; y < b; y++) for (int x = 0; x < w; x++) { size_t i = (size_t)y * w + x; float s = 0, W = 0, c = G[i]; for (int k = -2; k <= 2; k++) { int u = x + k * st; if (u < 0 || u >= w) continue; float d = G[i + k * st] - c, q = K[k < 0 ? -k : k] / (1 + d * d * inv); s += p[i + k * st] * q; W += q; } tmp[i] = s / W; } });
    pool().run(h, [&](int a, int b) { for (int y = a; y < b; y++) for (int x = 0; x < w; x++) { size_t i = (size_t)y * w + x; float s = 0, W = 0, c = G[i]; for (int k = -2; k <= 2; k++) { int u = y + k * st; if (u < 0 || u >= h) continue; ptrdiff_t o = (ptrdiff_t)k * st * w; float d = G[i + o] - c, q = K[k < 0 ? -k : k] / (1 + d * d * inv); s += tmp[i + o] * q; W += q; } out[i] = s / W;
      float d = p[i] - out[i], m = std::fabs(d); acc[i] += m <= t ? 0 : (d > 0 ? m - t * t / m : t * t / m - m); } });
    p.swap(out);
  }
  for (size_t i = 0; i < p.size(); i++) p[i] += acc[i];
}
static float coefAt(const Plane& p, int w, int h, float u, float v) {
  float x = clampf(u * w - .5f, 0, w - 1.001f), y = clampf(v * h - .5f, 0, h - 1.001f); int i = (int)x, j = (int)y; float fx = x - i, fy = y - j; const float* q = &p[(size_t)j * w + i]; int dx = i + 1 < w, dy = j + 1 < h ? w : 0;
  return (q[0] * (1 - fx) + q[dx] * fx) * (1 - fy) + (q[dy] * (1 - fx) + q[dy + dx] * fx) * fy;
}
static const float LR = .2289746f, LG = .6917385f, LB = .0792869f;  // P3 luminance; close enough for sRGB tone maps
void Engine::buildView(View& v, int W, int H, const float* rect, bool draft) {
  const float* g = rec.g; GeoMap gm; gm.build(rec, sw, sh);
  if (g[CA_ON] && !caDone) { measureCA(*this); caDone = true; }
  uint64_t k = hashBytes(&g[CA_ON], (CROP_ANGLE - CA_ON + 1) * 4, srcVersion * 31 + W * 7 + H); k = hashBytes(rect, 16, k); k = hashBytes(&g[NR_LUM], 6 * 4, k + draft); k = hashBytes(&g[BLUR_AMT], 6 * 4, k);
  if (v.key == k) return;
  v.key = k; v.hpKey = 0; v.mk.clear(); v.W = W; v.H = H;
  float ow = gm.outW * (rect[2] - rect[0]), oh = gm.outH * (rect[3] - rect[1]); v.s = std::max(ow / W, oh / H);
  float dim = std::max(gm.outW, gm.outH) / v.s; int rT = std::max(1, (int)std::lround(dim * .0032f)), nl = 0; bool nr = g[NR_LUM] > 0 || g[NR_COL] > 0; if (nr) nl = 4;
  bool part = rect[0] > 0 || rect[1] > 0 || rect[2] < 1 || rect[3] < 1; v.pad = part ? std::min(56, rT * 2 + 4 + (nr ? 24 : 0)) : 0;
  int w = v.w = W + 2 * v.pad, h = v.h = H + 2 * v.pad; size_t N = (size_t)w * h;
  for (Plane* p : {&v.r, &v.g, &v.b, &v.sx, &v.sy, &v.L, &v.T}) p->resize(N);
  float k1 = 0, k2 = 0, k3 = 0; if (g[LENS_ON]) { float a = g[LENS_VIG_AMT] / 100; k1 = g[LENS_K1] * a; k2 = g[LENS_K2] * a; k3 = g[LENS_K3] * a; }
  float mv = g[MAN_VIG] / 100, mm = .15f + g[MAN_VIG_MID] / 100 * .7f, sr = g[CA_ON] ? caR : 1, sb = g[CA_ON] ? caB : 1; bool ca = sr != 1 || sb != 1; float dg = 1 / std::hypot((float)sw, (float)sh) * 2, asp = 1; (void)asp;
  bool cubic = !draft;
  pool().run(h, [&](int a, int b) {
    for (int y = a; y < b; y++) for (int x = 0; x < w; x++) {
      size_t i = (size_t)y * w + x; float sx, sy, c[3];
      gm.toSource(rect[0] + (rect[2] - rect[0]) * (x - v.pad + .5f) / W, rect[1] + (rect[3] - rect[1]) * (y - v.pad + .5f) / H, sx, sy);
      const float e = 1e-4f; if (sx < -e || sy < -e || sx > 1 + e || sy > 1 + e) { v.sx[i] = v.sy[i] = -9; v.r[i] = v.g[i] = v.b[i] = .002f; v.L[i] = -9; continue; }
      float X = sx * sw, Y = sy * sh; v.sx[i] = sx; v.sy[i] = sy; sample(X, Y, v.s, cubic, c);
      if (ca) { float t[3], dx = X - .5f * sw, dy = Y - .5f * sh; sample(.5f * sw + dx * sr, .5f * sh + dy * sr, v.s, cubic, t); c[0] = t[0]; sample(.5f * sw + dx * sb, .5f * sh + dy * sb, v.s, cubic, t); c[2] = t[2]; }
      if (k1 || k2 || k3 || mv) { float r = std::hypot(X - .5f * sw, Y - .5f * sh) * dg, r2 = r * r, q = 1 / std::max(.15f, 1 + r2 * (k1 + r2 * (k2 + r2 * k3))); q *= fexp2(mv * 1.6f * smooth(mm - .5f, 1.15f, r) * r2); c[0] *= q; c[1] *= q; c[2] *= q; }
      v.r[i] = c[0]; v.g[i] = c[1]; v.b[i] = c[2];
    }
  });
  if (nr && !draft) {
    Plane y(N), cb(N), cr(N); float fs = 1 / std::max(1.f, v.s);
    pool().run((int)N, [&](int a, int b) { for (int i = a; i < b; i++) { float q = std::sqrt(LR * v.r[i] + LG * v.g[i] + LB * v.b[i]); y[i] = q; cr[i] = std::sqrt(v.r[i]) - q; cb[i] = std::sqrt(v.b[i]) - q; } }, 4096);
    if (g[NR_COL] > 0) { float q = g[NR_COL] / 100 * .11f * fs, dt = g[NR_COL_DETAIL] / 100, sm = .4f + g[NR_COL_SMOOTH] / 100 * 1.2f, t[4] = {q, q * .8f * (1.2f - .4f * dt), q * .6f * sm, q * .45f * sm}; Plane gy = y; atrous(cr, &gy, w, h, nl, t, .06f + .1f * (1 - dt)); atrous(cb, &gy, w, h, nl, t, .06f + .1f * (1 - dt)); }
    if (g[NR_LUM] > 0) { float q = g[NR_LUM] / 100 * .075f * fs, dt = 1.45f - g[NR_LUM_DETAIL] / 100 * .9f, cn = 1.2f - g[NR_LUM_CONTRAST] / 100 * .8f, t[4] = {q * dt, q * .55f * dt, q * .3f * cn, q * .16f * cn}; atrous(y, nullptr, w, h, nl, t, .12f); }
    pool().run((int)N, [&](int a, int b) { for (int i = a; i < b; i++) { float q = std::max(0.f, y[i]), R = q + cr[i], B = q + cb[i]; R = R < 0 ? 0 : R * R; B = B < 0 ? 0 : B * B; v.r[i] = R; v.b[i] = B; v.g[i] = std::max(0.f, (q * q - LR * R - LB * B) / LG); } }, 4096);
  }
  float dp = g[DEF_P] / 20, dgr = g[DEF_G] / 20;
  if ((dp > 0 || dgr > 0) && !draft) {  // defringe: calm purple/green next to strong edges
    Plane Y(N), ed(N); for (size_t i = 0; i < N; i++) Y[i] = std::sqrt(LG * v.g[i] + LR * v.r[i] + LB * v.b[i]);
    pool().run(h, [&](int a, int b) { for (int y = a; y < b; y++) for (int x = 0; x < w; x++) { float mn = 9, mx = 0; for (int j = -2; j <= 2; j++) for (int k = -2; k <= 2; k++) { int u = clampf(x + k, 0, w - 1), t = clampf(y + j, 0, h - 1); float q = Y[(size_t)t * w + u]; mn = std::min(mn, q); mx = std::max(mx, q); } ed[(size_t)y * w + x] = smooth(.08f, .3f, mx - mn); } });
    pool().run((int)N, [&](int a, int b) { for (int i = a; i < b; i++) if (ed[i] > 0) { float c[3] = {v.r[i], v.g[i], v.b[i]}, l[3]; linToLab(c, wide, l); float hu = std::atan2(l[2], l[1]) * 57.29578f; if (hu < 0) hu += 360;
      auto in = [&](float lo, float hi) { return smooth(lo - 12, lo, hu) * (1 - smooth(hi, hi + 12, hu)); }; float q = ed[i] * std::max(dp * in(g[DEF_P_LO], g[DEF_P_HI]), dgr * in(g[DEF_G_LO], g[DEF_G_HI])); if (q <= 0) continue; q = std::max(0.f, 1 - q * 1.3f); l[1] *= q; l[2] *= q; labToLin(l, wide ? 1 : 0, c); v.r[i] = std::max(0.f, c[0]); v.g[i] = std::max(0.f, c[1]); v.b[i] = std::max(0.f, c[2]); } }, 2048);
  }
  if (g[BLUR_AMT] > 0) lensBlur(v, gm);
  pool().run((int)N, [&](int a, int b) { for (int i = a; i < b; i++) v.L[i] = flog2(LR * v.r[i] + LG * v.g[i] + LB * v.b[i] + .0004f); }, 8192);
  Plane a, b, ab(N), bb(N); guided(v.L, v.L, w, h, rT, .06f, a, b); boxBlur(a.data(), ab.data(), w, h, rT); boxBlur(b.data(), bb.data(), w, h, rT);
  for (size_t i = 0; i < N; i++) v.T[i] = ab[i] * v.L[i] + bb[i];
}

// ---------------------------------------------------------------- lens blur
void Engine::lensBlur(View& v, const GeoMap& gm) {
  const float* g = rec.g; auto it = bitmaps.find((int)g[BLUR_DEPTH_ID]); if (it == bitmaps.end()) return; const Bitmap8& D = it->second;
  int bw, bh; float md = 1500 / std::max(gm.outW, gm.outH); if (md > 1) md = 1; bw = std::max(8, (int)(gm.outW * md)); bh = std::max(8, (int)(gm.outH * md));
  float lo = g[BLUR_NEAR], hi = g[BLUR_FAR], amt = g[BLUR_AMT] / 100, maxR = amt * .032f * std::max(bw, bh);
  auto coc = [&](float d) { float o = d < lo ? lo - d : d > hi ? d - hi : 0; return clampf(o * 2.2f, 0, 1); };
  uint64_t k = hashBytes(&g[CA_ON], (CROP_ANGLE - CA_ON + 1) * 4, srcVersion); k = hashBytes(&g[BLUR_AMT], 24, k);
  if (blur.key != k) {
    blur.key = k; blur.w = bw; blur.h = bh; size_t N = (size_t)bw * bh; Plane r(N), gg(N), b(N); blur.coc.resize(N); blur.r.resize(N); blur.g.resize(N); blur.b.resize(N);
    float s = gm.outW / bw, boost = g[BLUR_BOOST] / 100; int shape = (int)g[BLUR_SHAPE];
    pool().run(bh, [&](int a, int e) { for (int y = a; y < e; y++) for (int x = 0; x < bw; x++) { size_t i = (size_t)y * bw + x; float sx, sy, c[3] = {0, 0, 0}; gm.toSource((x + .5f) / bw, (y + .5f) / bh, sx, sy); bool in = sx >= 0 && sy >= 0 && sx <= 1 && sy <= 1; if (in) sample(sx * sw, sy * sh, s, false, c); r[i] = c[0]; gg[i] = c[1]; b[i] = c[2]; blur.coc[i] = in ? coc(sampF(D, sx, sy)) * maxR : 0; } });
    vector<Pt> ker; vector<float> kw; int n = maxR > 24 ? 160 : 96;
    for (int i = 0; i < n; i++) { float t = (i + .5f) / n, rr = std::sqrt(t), th = i * 2.399963f, W = 1, x = rr * std::cos(th), y = rr * std::sin(th);
      if (shape == 1) { float seg = 6.2831853f / 6, q = std::fmod(th, seg) - seg / 2, lim = std::cos(seg / 2) / std::cos(q); x *= lim; y *= lim; }          // six blades
      if (shape == 2) W = .55f + 1.6f * smooth(.72f, .95f, rr);                                                                                         // soap bubble
      if (shape == 3) { rr = .55f + .45f * rr; x = rr * std::cos(th); y = rr * std::sin(th); }                                                       // ring
      if (shape == 4) x *= .55f;                                                                                                                      // anamorphic oval
      ker.push_back({x, y}); kw.push_back(W); }
    pool().run(bh, [&](int a, int e) { for (int y = a; y < e; y++) for (int x = 0; x < bw; x++) {
      size_t i = (size_t)y * bw + x; float c0 = blur.coc[i], R = 0, G = 0, B = 0, W = 0; float jit = (float)((x * 73856093u ^ y * 19349663u) & 1023) / 1023.f * 6.2831853f, cj = std::cos(shape == 1 || shape == 4 ? 0 : jit), sj = std::sin(shape == 1 || shape == 4 ? 0 : jit), nx = (x / (float)bw - .5f) * 2, ny = (y / (float)bh - .5f) * 2; float reach = maxR;
      for (int q = 0; q < n; q++) { float dx = (ker[q].x * cj - ker[q].y * sj), dy = (ker[q].x * sj + ker[q].y * cj); if (shape == 5) { float o = std::hypot(dx + nx * .75f, dy + ny * .75f); if (o > 1.12f) continue; } dx *= reach; dy *= reach; int u = (int)std::lround(x + dx), t = (int)std::lround(y + dy); if (u < 0 || t < 0 || u >= bw || t >= bh) continue; size_t j = (size_t)t * bw + u;
        float d = std::hypot(dx, dy), cs = blur.coc[j]; if (cs > c0 * 1.6f + 1.5f && c0 < 1) cs = c0; float w = smooth(d - 1.2f, d + 1.2f, cs) * kw[q] / (cs * cs + 1.5f); if (w <= 0) continue; float l = LR * r[j] + LG * gg[j] + LB * b[j]; w *= 1 + boost * 14 * smooth(.45f, 1.f, l); R += r[j] * w; G += gg[j] * w; B += b[j] * w; W += w; }
      float w0 = 1.f / (c0 * c0 + 1.5f) + 1e-5f; R += r[i] * w0; G += gg[i] * w0; B += b[i] * w0; W += w0; blur.r[i] = R / W; blur.g[i] = G / W; blur.b[i] = B / W; } }, 4);
  }
  float sc = maxR > 0 ? 1.f : 0.f; if (!sc) return; float ox = 1 / gm.outW, oy = 1 / gm.outH; (void)ox; (void)oy;
  pool().run(v.h, [&](int a, int e) { for (int y = a; y < e; y++) for (int x = 0; x < v.w; x++) { size_t i = (size_t)y * v.w + x; if (v.sx[i] < -8) continue; float u, t; u = viewRect[0] + (viewRect[2] - viewRect[0]) * (x - v.pad + .5f) / v.W; t = viewRect[1] + (viewRect[3] - viewRect[1]) * (y - v.pad + .5f) / v.H;
    float c = coc(sampF(D, v.sx[i], v.sy[i])) * maxR, m = smooth(.35f, 1.8f, c); if (m <= 0) continue; float R = coefAt(blur.r, blur.w, blur.h, u, t), G = coefAt(blur.g, blur.w, blur.h, u, t), B = coefAt(blur.b, blur.w, blur.h, u, t); v.r[i] = mixf(v.r[i], R, m); v.g[i] = mixf(v.g[i], G, m); v.b[i] = mixf(v.b[i], B, m); } });
}

// ---------------------------------------------------------------- render
static inline float contrast(float v, float c) { const float p = .46f; float k = v < 0 ? 0 : (v > 1 ? 1 : v); return v + c * (c > 0 ? 1.75f : 1.3f) * k * (1 - k) * (k - p); }
int Engine::render(int W, int H, const float* rect, int flags, int mi, int bits, int space, float outSharp, void* out, int stride, uint32_t* hist) {
  // flags: 1 clipping warnings, 2 mask overlay, 4 draft, 8 sharpening-mask view, 16 depth view, 32 no grain/vignette
  std::memcpy(viewRect, rect, 16); View& v = view[(rect[0] > 0 || rect[1] > 0 || rect[2] < 1 || rect[3] < 1) ? 1 : 0]; const Recipe& R = rec; const float* g = R.g;
  if (!sw || W < 1 || H < 1) return -1;
  buildView(v, W, H, rect, flags & 4);
  int w = v.w, h = v.h; size_t N = (size_t)w * h; bool anySharp = g[SHARP_AMT] > 0 || outSharp > 0; for (auto& m : R.masks) anySharp |= m.on && m.v[L_SHARP] != 0;
  if (anySharp) { uint64_t k = hashBytes(&g[SHARP_RADIUS], 4, v.key + (outSharp > 0)); if (v.hpKey != k) { v.hpKey = k; float r = (outSharp > 0 ? std::max(.7f, g[SHARP_RADIUS] / v.s) : g[SHARP_RADIUS] / v.s), at = 1; if (r < .5f) { at = r / .5f; r = .5f; } Plane bl; gaussian(v.L, bl, w, h, r); v.hp.resize(N); v.edge.resize(N); for (size_t i = 0; i < N; i++) v.hp[i] = (v.L[i] - bl[i]) * at; Plane e(N); pool().run(h, [&](int a, int b) { for (int y = a; y < b; y++) for (int x = 0; x < w; x++) { int x0 = std::max(0, x - 1), x1 = std::min(w - 1, x + 1), y0 = std::max(0, y - 1), y1 = std::min(h - 1, y + 1); float gx = bl[(size_t)y * w + x1] - bl[(size_t)y * w + x0], gy = bl[(size_t)y1 * w + x] - bl[(size_t)y0 * w + x]; e[(size_t)y * w + x] = std::sqrt(gx * gx + gy * gy); } }); gaussian(e, v.edge, w, h, 1.2f); } }
  // masks
  int nm = (int)R.masks.size(); v.mw.resize(nm); v.mk.resize(nm, 0); vector<int> act;
  for (int i = 0; i < nm; i++) { const Mask& m = R.masks[i]; if (!m.on && !((flags & 2) && mi == i)) continue; uint64_t bk = m.hash; for (auto& c : m.comps) bk = bk * 31 + (c.bitmap >= 0 && bitmaps.count(c.bitmap) ? bitmaps[c.bitmap].d.size() + c.bitmap : 0); if (v.mk[i] != bk || v.mw[i].size() != N) { maskWeights(v, m, v.mw[i]); v.mk[i] = bk; } if (m.on && m.amount > 0) act.push_back(i); }
  // colour cube
  int prof = (int)g[PROFILE]; const Cube* lut = nullptr; if (prof >= 1000) { auto it = luts.find(prof); if (it != luts.end()) lut = &it->second; prof = 0; }
  bool identity = !g[VIBRANCE] && !g[SATURATION] && !g[BW] && prof == 0 && !lut && R.color.isDefault() && !wide && space == 0;
  if (!identity) { struct { float a, b, c, d, e; int s; bool w; } q; std::memset(&q, 0, sizeof q); q.a = g[VIBRANCE]; q.b = g[SATURATION]; q.c = g[BW]; q.d = g[PROFILE]; q.e = g[PROFILE_AMT]; q.s = space; q.w = wide; int n = (flags & 4) ? 25 : 33; uint64_t k = hashBytes(&q, sizeof q, n); k = hashBytes(&R.color, sizeof(float) * 53, k); k = hashBytes(R.color.points.data(), R.color.points.size() * sizeof(PointColor), k); if (k != cubeKey) { cubeKey = k; bakeCube({&R.color, g[VIBRANCE], g[SATURATION], g[BW] != 0, prof, g[PROFILE_AMT] / 100, lut, wide, space}, cube, n); } }
  maskCube.resize(nm); maskCubeKey.resize(nm, 0);
  for (int i : act) if (R.masks[i].hasColor && !R.masks[i].color.isDefault()) { const ColorBlock& c = R.masks[i].color; uint64_t k = hashBytes(&c, sizeof(float) * 53, 77); k = hashBytes(c.points.data(), c.points.size() * sizeof(PointColor), k); if (k != maskCubeKey[i]) { maskCubeKey[i] = k; bakeCube({&c, 0, 0, false, 0, 0, nullptr, space == 1, space == 2 ? 0 : space}, maskCube[i], 25); } }
  // tone curves
  const int CN = 1024; static thread_local vector<float> cl; vector<float> cv[4], mc(nm * CN); bool curveOn = false, chOn = false;
  { float ps[5] = {g[PC_SHADOWS], g[PC_DARKS], g[PC_LIGHTS], g[PC_HIGHLIGHTS], 0}; bool par = ps[0] || ps[1] || ps[2] || ps[3]; for (int c = 0; c < 4; c++) { cv[c].resize(CN); buildCurve(R.curve[c], cv[c].data(), CN); if (R.curve[c].size() >= 2) (c ? chOn : curveOn) = true; }
    if (par) { curveOn = true; float s1 = g[PC_S1] / 100, s2 = g[PC_S2] / 100, s3 = g[PC_S3] / 100, cc[4] = {s1 / 2, (s1 + s2) / 2, (s2 + s3) / 2, (s3 + 1) / 2}; vector<float> base = cv[0]; vector<Pt> pp; pp.push_back({0, 0}); for (int i = 0; i < 4; i++) pp.push_back({cc[i], clampf(cc[i] + ps[i] / 100 * .13f * (i == 0 ? std::min(1.f, s1 * 3.2f) : i == 3 ? std::min(1.f, (1 - s3) * 3.2f) : 1), .002f, .998f)}); pp.push_back({1, 1}); for (int i = 1; i < 6; i++) pp[i].y = std::max(pp[i].y, pp[i - 1].y); vector<float> pl(CN); buildCurve(pp, pl.data(), CN); for (int i = 0; i < CN; i++) { float t = pl[i] * (CN - 1); int a = std::min(CN - 2, (int)t); cv[0][i] = mixf(base[a], base[a + 1], t - a); } } }
  for (int i : act) if (R.masks[i].curve.size() >= 2) buildCurve(R.masks[i].curve, &mc[i * CN], CN);
  auto lk = [CN](const float* t, float x) { x = (x < 0 ? 0 : x > 1 ? 1 : x) * (CN - 1); int a = (int)x; if (a > CN - 2) a = CN - 2; return t[a] + (t[a + 1] - t[a]) * (x - a); };
  // grain tile
  bool anyGrain = g[GRAIN_AMT] > 0 && !(flags & 32); for (int i : act) anyGrain |= R.masks[i].v[L_GRAIN] > 0;
  const int GT = 512; float gk = g[GRAIN_ROUGH];
  if (anyGrain && grainKey != gk) { grainKey = gk; Plane a(GT * GT), b, c; uint32_t s = 2463534242u; for (float& q : a) { float t = 0; for (int i = 0; i < 4; i++) { s ^= s << 13; s ^= s >> 17; s ^= s << 5; t += (s & 0xffff) / 65535.f - .5f; } q = t; } gaussian(a, b, GT, GT, .8f); gaussian(a, c, GT, GT, 2.4f); grain.resize(GT * GT); float m = gk / 100; double sd = 0; for (int i = 0; i < GT * GT; i++) { grain[i] = b[i] * (1 - m * .5f) + c[i] * m * 3.2f; sd += grain[i] * grain[i]; } sd = std::sqrt(sd / (GT * GT)); for (float& q : grain) q /= (float)sd; }
  GeoMap gm; gm.build(R, sw, sh); float gdim = 2600.f / std::max(gm.outW, gm.outH), gsz = 1.f / (.7f + g[GRAIN_SIZE] / 100 * 2.6f), gstep = gdim * v.s * gsz, gatt = 1.f / std::max(1.f, gstep * .9f);
  // global constants
  float lg0[3]; wbGains(g[TEMP], g[TINT], lg0); float va = g[VIG_AMT] / 100, vmid = g[VIG_MID] / 100, vf = .06f + g[VIG_FEATHER] / 100 * .9f, vr = g[VIG_ROUND] / 100, vhl = g[VIG_HIGHLIGHTS] / 100; if (flags & 32) va = 0;
  float asp = gm.outW / gm.outH; bool mono = g[BW] != 0 || (prof > 0 && profileIsMono(prof)); (void)mono; const Coef& C = coef; float knee = raw ? .55f : .78f;
  std::mutex hm; if (hist) std::memset(hist, 0, 1024 * 4);
  pool().run(H, [&](int ya, int yb) {
    vector<float> buf(14 * W); float* P[14]; for (int k = 0; k < 14; k++) P[k] = &buf[k * W]; vector<float> vv(3 * W), wg(W); vector<uint32_t> hh(hist ? 1024 : 0, 0);
    enum { eEV, eCON, eHL, eSH, eWH, eBL, eTX, eCL, eDH, eGR, eGG, eGB, eSP, eNS };
    for (int y = ya; y < yb; y++) {
      size_t o = (size_t)(y + v.pad) * w + v.pad; float base[14] = {g[EXPOSURE], g[CONTRAST] / 100, g[HIGHLIGHTS] / 100, g[SHADOWS] / 100, g[WHITES] / 100, g[BLACKS] / 100, g[TEXTURE] / 100, g[CLARITY] / 100, g[DEHAZE] / 100, lg0[0], lg0[1], lg0[2], g[SHARP_AMT] / 100, 0};
      for (int k = 0; k < 14; k++) for (int x = 0; x < W; x++) P[k][x] = base[k];
      std::fill(wg.begin(), wg.end(), g[GRAIN_AMT] / 100);
      for (int i : act) { const Mask& m = R.masks[i]; const uint16_t* q = &v.mw[i][o]; float am = m.amount, lm[3]; wbGains(m.v[L_TEMP], m.v[L_TINT], lm); float d[14] = {m.v[L_EXPOSURE], m.v[L_CONTRAST] / 100, m.v[L_HIGHLIGHTS] / 100, m.v[L_SHADOWS] / 100, m.v[L_WHITES] / 100, m.v[L_BLACKS] / 100, m.v[L_TEXTURE] / 100, m.v[L_CLARITY] / 100, m.v[L_DEHAZE] / 100, lm[0], lm[1], lm[2], m.v[L_SHARP] / 100, m.v[L_NOISE] / 100}; for (int k = 0; k < 14; k++) if (d[k]) { float s = d[k] * am / 65535.f; float* p = P[k]; for (int x = 0; x < W; x++) p[x] += s * q[x]; } if (m.v[L_GRAIN]) for (int x = 0; x < W; x++) wg[x] += m.v[L_GRAIN] / 100 * am * q[x] / 65535.f; }
      float ny = ((rect[1] + (rect[3] - rect[1]) * (y + .5f) / H) - .5f) * 2; int cw = C.w, chh = C.h;
      for (int x = 0; x < W; x++) {
        size_t i = o + x; float r = v.r[i], gg = v.g[i], b = v.b[i], L = v.L[i], T = v.T[i], sx = v.sx[i], sy = v.sy[i]; float* px = &vv[x * 3];
        if (sx < -8) { px[0] = px[1] = px[2] = .055f; continue; }
        float M = coefAt(C.ma, cw, chh, sx, sy) * L + coefAt(C.mb, cw, chh, sx, sy), Bs = coefAt(C.ba, cw, chh, sx, sy) * L + coefAt(C.bb, cw, chh, sx, sy), dh = P[eDH][x], dl = 0;
        if (dh != 0) { float t = clampf(coefAt(C.ta, cw, chh, sx, sy) * L + coefAt(C.tb, cw, chh, sx, sy), .06f, 1.f); float y0 = LR * r + LG * gg + LB * b; if (dh > 0) { float q = 1 / std::max(.36f, fexp2(flog2(t) * dh * .72f)); r = (r - C.air[0]) * q + C.air[0]; gg = (gg - C.air[1]) * q + C.air[1]; b = (b - C.air[2]) * q + C.air[2]; } else { float q = 1 + dh * (.25f + .5f * (1 - t)); r = (r - C.air[0]) * q + C.air[0]; gg = (gg - C.air[1]) * q + C.air[1]; b = (b - C.air[2]) * q + C.air[2]; } r = std::max(r, y0 * .02f); gg = std::max(gg, y0 * .02f); b = std::max(b, y0 * .02f); float y1 = LR * r + LG * gg + LB * b; Bs += (flog2(y1 + .0004f) - L) * .8f; if (dh > 0) dl += dh * .10f; }
        float ev = P[eEV][x], e = Bs + ev, hl = P[eHL][x], sd = P[eSH][x];
        if (hl != 0) dl += hl * (hl < 0 ? 1.15f : .9f) * smooth(-3.3f, raw ? .8f : .1f, e);
        if (sd != 0) dl += sd * (sd > 0 ? 1.9f : 1.5f) * (1 - smooth(-5.4f, -1.3f, e)) * smooth(-11.5f, -6.8f, e);
        float mid = T - M, fine = L - T, cla = P[eCL][x], tx = P[eTX][x], ns = P[eNS][x];
        if (cla != 0) { float wm = .35f + .65f * smooth(-8, -4.5f, e) * (1 - smooth(-1.6f, .2f, e)); dl += cla * (cla > 0 ? 1.7f : .85f) * mid * wm + cla * .18f * fine; }
        if (tx != 0) { float f = fine + .35f * mid; dl += tx * (tx > 0 ? 1.25f : .8f) * f / (1 + .5f * std::fabs(f)); }
        if (ns > 0) dl -= ns * fine * .85f;
        float sp = P[eSP][x] * 1.45f + outSharp;
        if (sp != 0 && anySharp) { float hp = v.hp[i], q = 1 + std::fabs(hp) * (6.f - 5.2f * g[SHARP_DETAIL] / 100), em = g[SHARP_MASK] > 0 ? smooth(g[SHARP_MASK] / 100 * .10f, g[SHARP_MASK] / 100 * .55f + .02f, v.edge[i]) : 1; dl += (sp > 0 ? sp : sp * .6f) * hp / q * 1.6f * em; }
        if (va != 0) { float nx = ((rect[0] + (rect[2] - rect[0]) * (x + .5f) / W) - .5f) * 2, ax = std::fabs(nx), ay = std::fabs(ny); float rd; { float ex = nx, ey = ny; if (vr > 0) { float k = 1 + (std::sqrt(asp) - 1) * vr, kk = 1 + (1 / std::sqrt(asp) - 1) * vr; ex *= k; ey *= kk; } rd = std::sqrt(ex * ex + ey * ey) / 1.41421f; if (vr < 0) { float a4 = ax * ax * ax * ax, b4 = ay * ay * ay * ay; rd = mixf(rd, std::sqrt(std::sqrt(a4 * a4 + b4 * b4)) * .86f + .0f, -vr); } } float st = .12f + vmid * .78f, q = smooth(st - vf * .5f, st + vf * .75f, rd), a = va * q; if (a < 0) { float lit = smooth(-1.6f, .1f, L + ev); a *= 1 - vhl * lit * .85f; dl += a * 2.6f; } else dl += a * 1.7f; }
        float wh = P[eWH][x]; if (wh != 0) { float q = smooth(-3.f, .2f, L + ev + dl); dl += wh * .85f * q * q; }
        float t = ev + dl; r *= fexp2(t + P[eGR][x]); gg *= fexp2(t + P[eGG][x]); b *= fexp2(t + P[eGB][x]);
        float top = (raw ? gain : 1.f) * fexp2(std::max(0.f, ev) * .7f + std::max(0.f, wh) * .2f); if (top < 1) top = 1;
        if (top > 1.001f) { float s = (top - knee) / (1 - knee); auto sh = [&](float q) { if (q <= knee) return q; float z = (q - knee) / (top - knee); return z >= 1 ? 1.f : knee + (1 - knee) * z * s / (1 + z * (s - 1)); }; r = sh(r); gg = sh(gg); b = sh(b); }
        float V[3] = {encode(r), encode(gg), encode(b)}, bl = P[eBL][x], cn = P[eCON][x];
        for (int k = 0; k < 3; k++) {
          float q = V[k]; if (bl != 0) { float u = clampf(1 - q, 0, 1), u2 = u * u, u4 = u2 * u2; q += bl > 0 ? bl * .085f * u4 * u2 : bl * .11f * u4 * u * smooth(-.02f, .1f, q); } if (cn != 0) q = contrast(q, cn); if (raw) q = contrast(q, .22f);
          if (curveOn) q = lk(cv[0].data(), q); if (chOn) q = lk(cv[k + 1].data(), q); px[k] = q < 0 ? 0 : q;
        }
      }
      for (int i : act) if (R.masks[i].curve.size() >= 2) { const uint16_t* q = &v.mw[i][o]; float am = R.masks[i].amount / 65535.f; for (int x = 0; x < W; x++) if (q[x]) { float s = clampf(q[x] * am, 0, 1); for (int k = 0; k < 3; k++) vv[x * 3 + k] = mixf(vv[x * 3 + k], lk(&mc[i * CN], vv[x * 3 + k]), s); } }
      if (!identity) for (int x = 0; x < W; x++) cubeLookup(cube, vv[x * 3], vv[x * 3 + 1], vv[x * 3 + 2]);
      for (int i : act) { const Mask& m = R.masks[i]; const uint16_t* q = &v.mw[i][o]; float am = m.amount / 65535.f;
        if (m.hasColor && maskCube[i].n && !m.color.isDefault()) for (int x = 0; x < W; x++) if (q[x]) { float* p = &vv[x * 3]; float a = p[0], b = p[1], c = p[2], s = clampf(q[x] * am, 0, 1); cubeLookup(maskCube[i], a, b, c); p[0] = mixf(p[0], a, s); p[1] = mixf(p[1], b, s); p[2] = mixf(p[2], c, s); }
        float sat = m.v[L_SATURATION] / 100, hue = m.v[L_HUE] / 57.29578f, ts = m.v[L_TINT_SAT] / 100, tc[3] = {1, 1, 1}; if (!sat && !hue && !ts) continue;
        if (ts) { float lab[3] = {.72f, .16f * std::cos(m.v[L_TINT_HUE] / 57.29578f), .16f * std::sin(m.v[L_TINT_HUE] / 57.29578f)}; labToLin(lab, 0, tc); for (float& z : tc) z = encode(clampf(z, 0, 1)); float yy = .2126f * tc[0] + .7152f * tc[1] + .0722f * tc[2]; for (float& z : tc) z /= yy; }
        float ch = std::cos(hue), sh2 = std::sin(hue); (void)ch;
        for (int x = 0; x < W; x++) if (q[x]) { float s = q[x] * am; float* p = &vv[x * 3]; float yy = .2126f * p[0] + .7152f * p[1] + .0722f * p[2]; if (hue) { float I = .596f * p[0] - .274f * p[1] - .322f * p[2], Q = .211f * p[0] - .523f * p[1] + .312f * p[2], Y2 = .299f * p[0] + .587f * p[1] + .114f * p[2], a = hue * s, c = std::cos(a), z = std::sin(a), I2 = I * c + Q * z, Q2 = Q * c - I * z; p[0] = Y2 + .956f * I2 + .621f * Q2; p[1] = Y2 - .272f * I2 - .647f * Q2; p[2] = Y2 - 1.106f * I2 + 1.703f * Q2; } (void)sh2; float k = std::max(0.f, 1 + sat * s); for (int c = 0; c < 3; c++) { float z = yy + (p[c] - yy) * k; if (ts) z = mixf(z, z * .35f + yy * tc[c] * .65f, clampf(ts * s, 0, 1)); p[c] = z; } } }
      // overlays, grain, output
      const uint16_t* ov = (flags & 2) && mi >= 0 && mi < nm && v.mw[mi].size() == N ? &v.mw[mi][o] : nullptr; const Bitmap8* dep = nullptr; if (flags & 16) { auto it = bitmaps.find((int)g[BLUR_DEPTH_ID]); if (it != bitmaps.end()) dep = &it->second; }
      uint8_t* O8 = (uint8_t*)out + (size_t)y * stride; uint16_t* O16 = (uint16_t*)O8;
      for (int x = 0; x < W; x++) {
        float* p = &vv[x * 3];
        if (anyGrain && wg[x] > 0) { float gx = ((rect[0] * W / (rect[2] - rect[0])) + x) * gstep, gy = ((rect[1] * H / (rect[3] - rect[1])) + y) * gstep; int a = (int)std::floor(gx), b = (int)std::floor(gy); float fx = gx - a, fy = gy - b; auto G = [&](int u, int t) { return grain[(size_t)(t & (GT - 1)) * GT + (u & (GT - 1))]; }; float n = (G(a, b) * (1 - fx) + G(a + 1, b) * fx) * (1 - fy) + (G(a, b + 1) * (1 - fx) + G(a + 1, b + 1) * fx) * fy; float yy = .2126f * p[0] + .7152f * p[1] + .0722f * p[2], q = n * wg[x] * .085f * gatt * (.35f + 2.6f * yy * std::max(0.f, 1 - yy)); p[0] += q; p[1] += q; p[2] += q; }
        if (hist) { int a = (int)clampf(p[0] * 255.f + .5f, 0, 255), b = (int)clampf(p[1] * 255.f + .5f, 0, 255), c = (int)clampf(p[2] * 255.f + .5f, 0, 255); if (v.sx[o + x] > -8) { hh[a]++; hh[256 + b]++; hh[512 + c]++; hh[768 + (int)(.2126f * a + .7152f * b + .0722f * c)]++; } }
        if (flags & 1) { float mx = std::max(p[0], std::max(p[1], p[2])), mn = std::min(p[0], std::min(p[1], p[2])); if (mx >= .998f) { p[0] = .93f; p[1] = .2f; p[2] = .16f; } else if (mn <= .002f) { p[0] = .16f; p[1] = .36f; p[2] = .95f; } }
        if ((flags & 8) && anySharp) { float e = g[SHARP_MASK] > 0 ? smooth(g[SHARP_MASK] / 100 * .10f, g[SHARP_MASK] / 100 * .55f + .02f, v.edge[o + x]) : 1; p[0] = p[1] = p[2] = e; }
        if (dep) { float d = v.sx[o + x] > -8 ? sampF(*dep, v.sx[o + x], v.sy[o + x]) : 0; bool in = d >= g[BLUR_NEAR] && d <= g[BLUR_FAR]; p[0] = in ? .95f * (.45f + .55f * d) : .16f + d * .5f; p[1] = in ? .72f * (.45f + .55f * d) : .18f + d * .52f; p[2] = in ? .28f * (.45f + .55f * d) : .22f + d * .55f; }
        if (ov) { float a = ov[x] / 65535.f * .58f; p[0] = mixf(p[0], ovl[0], a); p[1] = mixf(p[1], ovl[1], a); p[2] = mixf(p[2], ovl[2], a); }
        uint32_t s = (uint32_t)(x * 374761393u + y * 668265263u); s = (s ^ (s >> 13)) * 1274126177u; float dt = bits == 16 ? .5f : .5f + ((s >> 16 & 255) / 255.f - .5f) * .7f;
        if (bits == 16) for (int k = 0; k < 3; k++) O16[x * 3 + k] = (uint16_t)clampf(p[k] * 65535.f + .5f, 0, 65535);
        else { for (int k = 0; k < 3; k++) O8[x * 4 + k] = (uint8_t)clampf(p[k] * 255.f + dt, 0, 255); O8[x * 4 + 3] = 255; }
      }
    }
    if (hist) { std::lock_guard<std::mutex> l(hm); for (int i = 0; i < 1024; i++) hist[i] += hh[i]; }
  }, 4);
  return 0;
}
}  // namespace uj
