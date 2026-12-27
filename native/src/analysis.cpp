// Image analysis: guided filters, tone statistics, white balance, perspective, chromatic aberration.
#include "engine.h"
namespace uj {
void boxBlur(const float* s, float* d, int w, int h, int r) {
  Plane t((size_t)w * h);
  pool().run(h, [&](int a, int b) { for (int y = a; y < b; y++) { const float* p = s + (size_t)y * w; float* q = &t[(size_t)y * w]; double sum = 0; for (int x = -r; x <= r; x++) sum += p[std::min(w - 1, std::max(0, x))]; float k = 1.f / (2 * r + 1); for (int x = 0; x < w; x++) { q[x] = (float)sum * k; sum += p[std::min(w - 1, x + r + 1)] - p[std::max(0, x - r)]; } } });
  pool().run(w, [&](int a, int b) { int n = b - a; vector<double> sum(n, 0.0); float k = 1.f / (2 * r + 1);
    for (int y = -r; y <= r; y++) { const float* p = &t[(size_t)std::min(h - 1, std::max(0, y)) * w + a]; for (int i = 0; i < n; i++) sum[i] += p[i]; }
    for (int y = 0; y < h; y++) { float* q = d + (size_t)y * w + a; const float *p1 = &t[(size_t)std::min(h - 1, y + r + 1) * w + a], *p0 = &t[(size_t)std::max(0, y - r) * w + a]; for (int i = 0; i < n; i++) { q[i] = (float)sum[i] * k; sum[i] += p1[i] - p0[i]; } } }, 128);
}
void guided(const Plane& I, const Plane& p, int w, int h, int r, float eps, Plane& a, Plane& b) {
  size_t N = I.size(); Plane mi(N), mp(N), t(N), c(N), v(N); bool same = &I == &p; boxBlur(I.data(), mi.data(), w, h, r); if (same) mp = mi; else boxBlur(p.data(), mp.data(), w, h, r);
  for (size_t i = 0; i < N; i++) t[i] = I[i] * I[i]; boxBlur(t.data(), v.data(), w, h, r);
  if (same) c = v; else { for (size_t i = 0; i < N; i++) t[i] = I[i] * p[i]; boxBlur(t.data(), c.data(), w, h, r); }
  a.resize(N); b.resize(N);
  for (size_t i = 0; i < N; i++) { float var = std::max(0.f, v[i] - mi[i] * mi[i]), cov = c[i] - mi[i] * mp[i]; a[i] = cov / (var + eps); b[i] = mp[i] - a[i] * mi[i]; }
}
void gaussian(const Plane& s, Plane& d, int w, int h, float sigma) {
  int r = std::max(1, (int)std::ceil(sigma * 2.6f)); vector<float> k(r + 1); float sum = 0; for (int i = 0; i <= r; i++) { k[i] = std::exp(-i * i / (2 * sigma * sigma)); sum += i ? 2 * k[i] : k[i]; } for (float& q : k) q /= sum;
  Plane t(s.size()); d.resize(s.size());
  pool().run(h, [&](int a, int b) { for (int y = a; y < b; y++) { const float* p = &s[(size_t)y * w]; float* q = &t[(size_t)y * w]; for (int x = 0; x < w; x++) { float v = p[x] * k[0]; if (x >= r && x < w - r) for (int i = 1; i <= r; i++) v += k[i] * (p[x - i] + p[x + i]); else for (int i = 1; i <= r; i++) v += k[i] * (p[std::max(0, x - i)] + p[std::min(w - 1, x + i)]); q[x] = v; } } });
  pool().run(h, [&](int a, int b) { for (int y = a; y < b; y++) { float* q = &d[(size_t)y * w]; const float* p = &t[(size_t)y * w]; for (int x = 0; x < w; x++) q[x] = p[x] * k[0]; for (int i = 1; i <= r; i++) { const float *u = &t[(size_t)std::max(0, y - i) * w], *l = &t[(size_t)std::min(h - 1, y + i) * w]; for (int x = 0; x < w; x++) q[x] += k[i] * (u[x] + l[x]); } } });
}
static const float LR = .2289746f, LG = .6917385f, LB = .0792869f;
void Engine::analyse() {
  // Low-resolution maps used for tone, clarity and dehaze at every zoom level.
  float k = std::min(1.f, 640.f / std::max(sw, sh)); int w = std::max(8, (int)(sw * k)), h = std::max(8, (int)(sh * k)); size_t N = (size_t)w * h; Plane L(N), r(N), g(N), b(N), a, c; float s = sw / (float)w;
  pool().run(h, [&](int y0, int y1) { for (int y = y0; y < y1; y++) for (int x = 0; x < w; x++) { float q[3]; sample((x + .5f) * sw / w, (y + .5f) * sh / h, s, false, q); size_t i = (size_t)y * w + x; r[i] = q[0]; g[i] = q[1]; b[i] = q[2]; L[i] = flog2(LR * q[0] + LG * q[1] + LB * q[2] + .0004f); } });
  Coef& C = coef; C.w = w; C.h = h; int d = std::max(w, h);
  auto fit = [&](int rad, float eps, Plane& A, Plane& B) { guided(L, L, w, h, rad, eps, a, c); A.resize(N); B.resize(N); boxBlur(a.data(), A.data(), w, h, rad); boxBlur(c.data(), B.data(), w, h, rad); };
  fit(std::max(2, d / 60), .12f, C.ma, C.mb); fit(std::max(3, d / 18), .35f, C.ba, C.bb);
  // Haze: dark channel, airlight from the haziest region, refined with a guided filter.
  Plane dk(N), dm(N); for (size_t i = 0; i < N; i++) dk[i] = std::min(r[i], std::min(g[i], b[i]));
  int pr = std::max(2, d / 90); auto minf = [&](Plane& p) { Plane t(N); for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { float m = 9; for (int u = std::max(0, x - pr); u <= std::min(w - 1, x + pr); u++) m = std::min(m, p[(size_t)y * w + u]); t[(size_t)y * w + x] = m; } for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { float m = 9; for (int u = std::max(0, y - pr); u <= std::min(h - 1, y + pr); u++) m = std::min(m, t[(size_t)u * w + x]); p[(size_t)y * w + x] = m; } };
  dm = dk; minf(dm); vector<int> id(N); for (size_t i = 0; i < N; i++) id[i] = (int)i; size_t top = std::max<size_t>(8, N / 500); std::nth_element(id.begin(), id.begin() + top, id.end(), [&](int p, int q) { return dm[p] > dm[q]; });
  float A[3] = {0, 0, 0}; for (size_t i = 0; i < top; i++) { A[0] += r[id[i]]; A[1] += g[id[i]]; A[2] += b[id[i]]; } for (int i = 0; i < 3; i++) C.air[i] = clampf(A[i] / top, .25f, 1.2f * gain); float am = (C.air[0] + C.air[1] + C.air[2]) / 3; for (float& q : C.air) q = mixf(q, am, .35f);
  for (size_t i = 0; i < N; i++) dm[i] = std::min(r[i] / C.air[0], std::min(g[i] / C.air[1], b[i] / C.air[2])); minf(dm); for (float& q : dm) q = clampf(1 - .95f * q, .05f, 1);
  Plane ga, gb; guided(L, dm, w, h, std::max(4, d / 20), .08f, ga, gb); C.ta.resize(N); C.tb.resize(N); boxBlur(ga.data(), C.ta.data(), w, h, std::max(4, d / 20)); boxBlur(gb.data(), C.tb.data(), w, h, std::max(4, d / 20));
  // RGB guide for brushes, object edges and pickers.
  float q = std::min(1.f, 1536.f / std::max(sw, sh)); thumb.w = std::max(8, (int)(sw * q)); thumb.h = std::max(8, (int)(sh * q)); thumb.d.resize((size_t)thumb.w * thumb.h * 3); float ts = sw / (float)thumb.w, ge = raw ? 1.35f : 1;
  pool().run(thumb.h, [&](int y0, int y1) { for (int y = y0; y < y1; y++) for (int x = 0; x < thumb.w; x++) { float c3[3]; sample((x + .5f) * sw / thumb.w, (y + .5f) * sh / thumb.h, ts, false, c3); for (int j = 0; j < 3; j++) thumb.d[((size_t)y * thumb.w + x) * 3 + j] = (uint8_t)clampf(encode(std::min(1.f, c3[j] * ge)) * 255 + .5f, 0, 255); } });
}
// White balance in log2 channel gains, luminance held steady.
void wbGains(float t, float n, float* lg) {
  t = t / 100 * 1.25f; n = n / 100 * .9f; lg[0] = .42f * t + .16f * n; lg[1] = -.02f * t - .26f * n; lg[2] = -.72f * t + .16f * n;
  float y = LR * std::exp2(lg[0]) + LG * std::exp2(lg[1]) + LB * std::exp2(lg[2]), l = std::log2(y); for (int i = 0; i < 3; i++) lg[i] -= l;
}
void solveWB(const float* c, float& temp, float& tint) {
  float R = std::log2(std::max(c[0], 1e-5f)), G = std::log2(std::max(c[1], 1e-5f)), B = std::log2(std::max(c[2], 1e-5f)); // want R+lr = G+lg = B+lb
  float a = G - R, b = G - B; // .44t + .42n = a ; -.70t + .42n = b
  float t = (a - b) / 1.14f, n = (a - .44f * t) / .42f; temp = clampf(t / 1.25f * 100, -100, 100); tint = clampf(n / .9f * 100, -100, 100);
}
void autoWB(Engine& e, float* o) {
  // Shades-of-grey over near-neutral, well exposed pixels; only partly corrected so mood survives.
  const Bitmap8& t = e.thumb; double s[3] = {0, 0, 0}, W = 0; size_t N = (size_t)t.w * t.h;
  for (size_t i = 0; i < N; i += 5) { float c[3]; for (int k = 0; k < 3; k++) c[k] = decode(t.d[i * 3 + k] / 255.f); float mx = std::max(c[0], std::max(c[1], c[2])), mn = std::min(c[0], std::min(c[1], c[2])); if (mx > .92f || mx < .01f) continue; float sat = 1 - mn / mx, w = std::exp(-sat * sat * 9.f); for (int k = 0; k < 3; k++) s[k] += w * std::pow(c[k], 3.f); W += w; }
  if (W < 10) { o[0] = o[1] = 0; return; } float c[3]; for (int k = 0; k < 3; k++) c[k] = (float)std::cbrt(s[k] / W); solveWB(c, o[0], o[1]); o[0] *= .7f; o[1] *= .7f; o[1] = clampf(o[1], -16, 16); o[0] = clampf(o[0], -24, 24);
}
void autoTone(Engine& e, float* o) {
  // out: exposure, contrast, highlights, shadows, whites, blacks, vibrance, saturation
  const Bitmap8& t = e.thumb; uint32_t H[256] = {0}; double chroma = 0; size_t N = (size_t)t.w * t.h, n = 0;
  for (size_t i = 0; i < N; i += 3) { const uint8_t* p = &t.d[i * 3]; H[(int)(.2126f * p[0] + .7152f * p[1] + .0722f * p[2])]++; float c[3] = {decode(p[0] / 255.f), decode(p[1] / 255.f), decode(p[2] / 255.f)}, l[3]; if (n % 7 == 0) { linToLab(c, e.wide, l); chroma += std::hypot(l[1], l[2]); } n++; }
  auto pct = [&](float q) { size_t k = (size_t)(q * n), a = 0; for (int i = 0; i < 256; i++) { a += H[i]; if (a >= k) return i / 255.f; } return 1.f; };
  float p1 = pct(.005f), p10 = pct(.1f), p50 = pct(.5f), p90 = pct(.9f), p99 = pct(.995f); chroma /= std::max<size_t>(1, n / 7);
  float target = .455f, ev = std::log2(decode(target) / std::max(.004f, decode(clampf(p50 * .7f + (p10 + p90) * .15f, .01f, .99f)))) * .55f; float room = std::log2(1 / std::max(.05f, decode(p90))); ev = clampf(std::min(ev, room + .55f), -1.6f, 2.2f); if (ev < 0) ev *= .45f; if (std::fabs(ev) < .08f) ev = 0;
  float sp = p90 - p10; o[0] = std::round(ev * 20) / 20; o[1] = clampf((.68f - sp) * 45, -6, 22); float hi = clampf((p90 - .74f) * 130 + std::max(0.f, ev) * 22, 0, 55), lo = clampf((.24f - p10) * 190 + 8 - std::min(0.f, ev) * 8, 0, 62); o[2] = -hi; o[3] = lo;
  float w99 = encode(std::min(1.f, decode(p99) * std::exp2(ev))); o[4] = clampf((.965f - w99) * 170, -28, 45); o[5] = -clampf((p1 - .015f) * 240, 0, 38); o[6] = clampf((.095f - (float)chroma) * 260 + 6, 0, 28); o[7] = chroma < .07 ? 4 : 0; for (int i = 1; i < 8; i++) o[i] = std::round(o[i]);
}
// Perspective: move the sliders until building edges line up with the frame.
struct Edge { float x, y, tx, ty, w; };
static vector<Edge> edges(Engine& e, const GeoMap& gm) {
  int w = 420, h = std::max(8, (int)(420.f * gm.OH / gm.OW)); if (h > 560) { h = 560; w = std::max(8, (int)(560.f * gm.OW / gm.OH)); } Plane L((size_t)w * h), S;
  for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { float sx, sy, c[3] = {0, 0, 0}; gm.toSource((x + .5f) / w, (y + .5f) / h, sx, sy); if (sx > -8) e.sample(sx * e.sw, sy * e.sh, gm.OW / (float)w, false, c); L[(size_t)y * w + x] = encode(c[1]); }
  gaussian(L, S, w, h, 1.3f); Plane gx((size_t)w * h), gy((size_t)w * h), jx, jy, jj; Plane a(gx), b(gx), c(gx);
  for (int y = 1; y < h - 1; y++) for (int x = 1; x < w - 1; x++) { size_t i = (size_t)y * w + x; gx[i] = S[i + 1] - S[i - 1]; gy[i] = S[i + w] - S[i - w]; a[i] = gx[i] * gx[i]; b[i] = gy[i] * gy[i]; c[i] = gx[i] * gy[i]; }
  gaussian(a, jx, w, h, 2.6f); gaussian(b, jy, w, h, 2.6f); gaussian(c, jj, w, h, 2.6f); vector<Edge> out; float half = .5f * std::max(gm.OW, gm.OH);
  for (int y = 4; y < h - 4; y++) for (int x = 4; x < w - 4; x++) { size_t i = (size_t)y * w + x; float A = jx[i], B = jy[i], D = jj[i], tr = A + B, df = std::sqrt((A - B) * (A - B) + 4 * D * D); if (tr < 2e-4f) continue; float coh = df / (tr + 1e-6f); if (coh < .86f) continue; float th = .5f * std::atan2(2 * D, A - B); out.push_back({((x + .5f) / w - .5f) * gm.OW / half, ((y + .5f) / h - .5f) * gm.OH / half, -std::sin(th), std::cos(th), std::min(std::sqrt(tr), .12f) * (coh - .8f) * 5}); }
  return out;
}
void upright(Engine& e, int mode, const float* ln, int nl, float* o) {
  // mode: 1 auto, 2 level, 3 vertical, 4 full, 5 guided. out: vertical, horizontal, rotate
  Recipe r = e.rec; float* g = r.g; g[GEO_V] = g[GEO_H] = g[GEO_ROT] = g[GEO_ASPECT] = g[GEO_X] = g[GEO_Y] = 0; g[GEO_SCALE] = 100; g[CROP_X] = g[CROP_Y] = .5f; g[CROP_W] = g[CROP_H] = 1; g[CROP_ANGLE] = 0; g[MAN_DIST] = 0; GeoMap gm; gm.build(r, e.sw, e.sh); vector<Edge> E; float half = .5f * std::max(gm.OW, gm.OH); o[0] = o[1] = o[2] = 0;
  if (mode == 5) for (int i = 0; i < nl; i++) { float x0 = (ln[i * 4] - .5f) * gm.OW / half, y0 = (ln[i * 4 + 1] - .5f) * gm.OH / half, x1 = (ln[i * 4 + 2] - .5f) * gm.OW / half, y1 = (ln[i * 4 + 3] - .5f) * gm.OH / half, L = std::hypot(x1 - x0, y1 - y0); if (L > .02f) for (int k = 0; k < 9; k++) { float t = k / 8.f; E.push_back({mixf(x0, x1, t), mixf(y0, y1, t), (x1 - x0) / L, (y1 - y0) / L, 1}); } } else E = edges(e, gm);
  if (E.size() < 9) return; size_t st = std::max<size_t>(1, E.size() / 5000);
  int nv = 0, nh = 0; if (mode == 5) for (size_t i = 0; i < E.size(); i += 9) (std::fabs(E[i].ty) > std::fabs(E[i].tx) ? nv : nh)++;
  auto score = [&](float v, float h, float rot, float tol) {
    float a = rot / 57.29578f, ca = std::cos(a), sa = std::sin(a), vv = v / 100 * .42f, hh = h / 100 * .42f; double S = 0;
    for (size_t i = 0; i < E.size(); i += st) { const Edge& q = E[i]; float w = hh * q.x + vv * q.y + 1; if (w < .1f) continue; float dw = hh * q.tx + vv * q.ty, X = (q.tx * w - q.x * dw), Y = (q.ty * w - q.y * dw), tx = ca * X - sa * Y, ty = sa * X + ca * Y; float an = std::fabs(tx) > std::fabs(ty) ? ty / tx : tx / ty; bool vert = std::fabs(ty) > std::fabs(tx); if (mode == 3 && !vert) continue; S += q.w * std::exp(-an * an / (2 * tol * tol)) * (vert ? 1.15 : 1); }
    double reg = mode == 5 ? 0 : (v * v + h * h * 1.6) * 6e-6 + rot * rot * 4e-4; return S * (1 - reg); };
  bool uV = mode == 1 || mode == 3 || mode == 4 || (mode == 5 && nv >= 2), uH = mode == 4 || mode == 1 || (mode == 5 && nh >= 2); float lim = mode == 4 ? 90 : mode == 5 ? 100 : mode == 1 ? 45 : 70, rl = mode == 5 ? 20 : 9; float b[3] = {0, 0, 0}; double bs = score(0, 0, 0, .05f), base = bs; if (mode == 5) { bs = score(0, 0, 0, .12f); }
  float tol = mode == 5 ? .12f : .05f, sv = uV ? lim / 6 : 0, shh = uH ? lim / 6 * (mode == 1 ? .5f : 1) : 0, sr = rl / 9; int rv = uV ? 6 : 0, rh = uH ? 5 : 0, rr = 9;
  for (int it = 0; it < 5; it++) { float c[3] = {b[0], b[1], b[2]}; bs = score(c[0], c[1], c[2], tol); for (int i = -rv; i <= rv; i++) for (int j = -rh; j <= rh; j++) for (int k = -rr; k <= rr; k++) { float v = c[0] + i * sv, h = c[1] + j * shh, q = c[2] + k * sr; if (std::fabs(v) > lim || std::fabs(h) > lim || std::fabs(q) > rl) continue; double s = score(v, h, q, tol); if (s > bs) { bs = s; b[0] = v; b[1] = h; b[2] = q; } } sv /= 3.2f; shh /= 3.2f; sr /= 3.2f; rv = std::min(rv, 3); rh = std::min(rh, 3); rr = 3; tol = std::max(mode == 5 ? .004f : .02f, tol * .6f); }
  if (mode != 5 && score(b[0], b[1], b[2], .03f) < score(0, 0, 0, .03f) * 1.04) return; (void)base; float k = mode == 1 ? .85f : 1; o[0] = b[0] * k; o[1] = b[1] * k; o[2] = b[2];
}
void measureCA(Engine& e) {
  // Finds the small size difference between colour channels from edges away from the centre.
  int w = e.sw, h = e.sh; if (std::min(w, h) < 400) return; struct P { float x, y, nx, ny; }; vector<P> pts; int step = std::max(6, std::max(w, h) / 500);
  for (int y = step; y < h - step; y += step) for (int x = step; x < w - step; x += step) { float dx = x - .5f * w, dy = y - .5f * h, R = std::hypot(dx, dy) / (.5f * std::hypot((float)w, (float)h)); if (R < .45f) continue; float a[3], b[3]; float ux = dx / std::hypot(dx, dy), uy = dy / std::hypot(dx, dy); e.sample(x + ux * 3, y + uy * 3, 1, false, a); e.sample(x - ux * 3, y - uy * 3, 1, false, b); if (std::fabs(encode(a[1]) - encode(b[1])) > .18f && a[1] < .9f && b[1] < .9f) pts.push_back({(float)x, (float)y, ux, uy}); }
  if (pts.size() < 60) return; size_t st = std::max<size_t>(1, pts.size() / 2500);
  for (int ch = 0; ch < 3; ch += 2) { double best = 1e30, zero = 0; float bs = 1; for (int i = -12; i <= 12; i++) { float s = 1 + i * .0002f; double E = 0; for (size_t k = 0; k < pts.size(); k += st) { const P& p = pts[k]; float prev[3], pg[3]; for (int j = -3; j <= 3; j++) { float x = p.x + p.nx * j, y = p.y + p.ny * j, c[3], g[3]; e.sample(x, y, 1, false, g); e.sample(.5f * w + (x - .5f * w) * s, .5f * h + (y - .5f * h) * s, 1, false, c); if (j > -3) { double d = (std::sqrt(c[ch]) - std::sqrt(prev[ch])) - (std::sqrt(g[1]) - std::sqrt(pg[1])); E += d * d; } std::memcpy(prev, c, 12); std::memcpy(pg, g, 12); } } if (i == 0) zero = E; if (E < best) { best = E; bs = s; } } if (best < zero * .97) (ch ? e.caB : e.caR) = bs; }
}
void fitCrop(Engine& e, const Recipe& rc, float aspect, float* o) {
  // Largest centred crop (width/height ratio, 0 = keep the current one) that has no empty corners.
  Recipe r = rc; GeoMap gm; gm.build(r, e.sw, e.sh); float asp = aspect > 0 ? aspect : gm.outW / gm.outH; float bw = std::min((float)gm.OW, gm.OH * asp); float best = 0, bx = .5f, by = .5f;
  auto ok = [&](float cx, float cy, float k) { r.g[CROP_X] = cx; r.g[CROP_Y] = cy; r.g[CROP_W] = bw * k / gm.OW; r.g[CROP_H] = bw * k / asp / gm.OH; GeoMap m; m.build(r, e.sw, e.sh); for (int i = 0; i <= 24; i++) { float t = i / 24.f, c[4][2] = {{t, 0}, {t, 1}, {0, t}, {1, t}}; for (auto& q : c) { float sx, sy; m.toSource(q[0], q[1], sx, sy); if (sx < -1e-4f || sy < -1e-4f || sx > 1.0001f || sy > 1.0001f) return false; } } return true; };
  for (int it = 0; it < 3; it++) { float sp = it == 0 ? .12f : it == 1 ? .04f : .013f, cx = bx, cy = by; for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { float x = cx + i * sp, y = cy + j * sp; if (!ok(x, y, std::max(best, .05f))) continue; float lo = std::max(best, .05f), hi = 1.0f; if (ok(x, y, hi)) lo = hi; else for (int q = 0; q < 12; q++) { float m = (lo + hi) / 2; (ok(x, y, m) ? lo : hi) = m; } if (lo > best + 1e-4f) { best = lo; bx = x; by = y; } } }
  o[0] = bx; o[1] = by; o[2] = bw * best / gm.OW; o[3] = bw * best / asp / gm.OH;
}
}  // namespace uj
