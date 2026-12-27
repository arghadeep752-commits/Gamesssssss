// Colour science: Oklab based mixing, grading, point colour, creative profiles.
#include "engine.h"
namespace uj {
static const float P3toS[9] = {1.2249402f, -0.2249402f, 0.f, -0.0420570f, 1.0420570f, 0.f, -0.0196376f, -0.0786361f, 1.0982736f};
static const float StoP3[9] = {0.8224620f, 0.1775380f, 0.f, 0.0331942f, 0.9668058f, 0.f, 0.0170826f, 0.0723974f, 0.9105199f};
static const float StoA[9] = {0.7151627f, 0.2848373f, 0.f, 0.f, 1.f, 0.f, 0.f, 0.0411620f, 0.9588380f};
static void mul(const float* m, const float* a, float* o) {
  float x = m[0] * a[0] + m[1] * a[1] + m[2] * a[2], y = m[3] * a[0] + m[4] * a[1] + m[5] * a[2], z = m[6] * a[0] + m[7] * a[1] + m[8] * a[2];
  o[0] = x; o[1] = y; o[2] = z;
}
void linToLab(const float* rgb, bool p3, float* lab) {
  float c[3] = {rgb[0], rgb[1], rgb[2]};
  if (p3) mul(P3toS, c, c);
  float l = std::cbrt(0.4122214708f * c[0] + 0.5363325363f * c[1] + 0.0514459929f * c[2]);
  float m = std::cbrt(0.2119034982f * c[0] + 0.6806995451f * c[1] + 0.1073969566f * c[2]);
  float s = std::cbrt(0.0883024619f * c[0] + 0.2817188376f * c[1] + 0.6299787005f * c[2]);
  lab[0] = 0.2104542553f * l + 0.7936177850f * m - 0.0040720468f * s;
  lab[1] = 1.9779984951f * l - 2.4285922050f * m + 0.4505937099f * s;
  lab[2] = 0.0259040371f * l + 0.7827717662f * m - 0.8086757660f * s;
}
void labToLin(const float* lab, int space, float* rgb) {
  float l = lab[0] + 0.3963377774f * lab[1] + 0.2158037573f * lab[2];
  float m = lab[0] - 0.1055613458f * lab[1] - 0.0638541728f * lab[2];
  float s = lab[0] - 0.0894841775f * lab[1] - 1.2914855480f * lab[2];
  l = l * l * l; m = m * m * m; s = s * s * s;
  rgb[0] = 4.0767416621f * l - 3.3077115913f * m + 0.2309699292f * s;
  rgb[1] = -1.2684380046f * l + 2.6097574011f * m - 0.3413193965f * s;
  rgb[2] = -0.0041960863f * l - 0.7034186147f * m + 1.7076147010f * s;
  if (space == 1) mul(StoP3, rgb, rgb);
  if (space == 2) mul(StoA, rgb, rgb);
}
bool ColorBlock::isDefault() const {
  for (float v : mix) if (v) return false;
  for (float v : bw) if (v) return false;
  for (float v : cal) if (v) return false;
  for (int i = 0; i < 4; i++) if (grade[i * 3 + 1] || grade[i * 3 + 2]) return false;
  return points.empty();
}
// Creative profiles: original looks of this app.
struct Prof {
  const char *name, *group; bool mono;
  float con, toe, roll, sat;          // contrast, lifted blacks, softened whites, chroma
  float hue[8], hs[8], hl[8];         // per-hue shift (deg), chroma, lightness: red orange yellow green aqua blue purple magenta
  float sh[2], hi[2];                 // split tone: hue, strength for shadows and highlights
};
#define Z8 {0,0,0,0,0,0,0,0}
static const Prof kProf[] = {
  {"Natural", "Base", false, 0, 0, 0, 0, Z8, Z8, Z8, {0,0}, {0,0}},
  {"Vivid", "Base", false, .22f, 0, 0, .22f, Z8, {0,-.05f,.05f,.08f,.1f,.12f,0,0}, {0,.01f,0,-.02f,-.02f,-.04f,0,0}, {0,0}, {0,0}},
  {"Portrait", "Base", false, .08f, .01f, .03f, -.04f, {6,3,0,0,0,0,0,-4}, {-.08f,-.04f,-.1f,-.12f,-.05f,-.05f,0,-.06f}, {.02f,.035f,.01f,0,0,0,0,.01f}, {0,0}, {60,.006f}},
  {"Landscape", "Base", false, .15f, 0, .02f, .1f, {0,0,4,-6,4,-4,0,0}, {.02f,.02f,.05f,.14f,.12f,.16f,0,0}, {0,0,0,-.03f,-.02f,-.05f,0,0}, {0,0}, {0,0}},
  {"Neutral", "Base", false, -.2f, 0, .04f, -.1f, Z8, Z8, Z8, {0,0}, {0,0}},
  {"Flat", "Base", false, -.45f, .03f, .08f, -.18f, Z8, Z8, Z8, {0,0}, {0,0}},
  {"Mitti", "Colour", false, .1f, .03f, .06f, -.12f, {4,2,-8,-24,-10,-6,0,4}, {.05f,.06f,-.1f,-.4f,-.3f,-.25f,-.2f,-.1f}, {0,.01f,0,-.03f,0,-.03f,0,0}, {60,.008f}, {75,.014f}},
  {"Sandhya", "Colour", false, .16f, .02f, .04f, .02f, {6,4,-6,-10,8,10,0,-6}, {.1f,.12f,.04f,-.25f,-.05f,.05f,.05f,.05f}, {0,.02f,.02f,-.02f,-.03f,-.05f,0,0}, {265,.016f}, {62,.02f}},
  {"Barkha", "Colour", false, .06f, .03f, .05f, -.16f, {0,0,8,20,6,-8,0,0}, {-.05f,-.04f,-.25f,-.2f,0,-.02f,-.1f,-.1f}, {0,0,-.01f,-.04f,-.01f,-.02f,0,0}, {215,.018f}, {200,.006f}},
  {"Teal dusk", "Colour", false, .2f, .015f, .03f, -.04f, {8,2,-10,28,0,-24,-10,8}, {.04f,.1f,-.15f,-.3f,.05f,.02f,-.3f,-.2f}, {0,.02f,0,-.04f,-.02f,-.05f,0,0}, {205,.024f}, {58,.016f}},
  {"Hill mist", "Colour", false, -.12f, .06f, .08f, -.22f, {0,0,4,14,6,-6,0,0}, {0,0,-.2f,-.25f,-.1f,-.1f,0,0}, {0,.01f,.01f,.02f,.02f,.02f,0,0}, {230,.012f}, {90,.006f}},
  {"Bazaar", "Colour", false, .24f, .01f, .01f, .16f, {-3,-2,-4,-8,6,4,0,4}, {.1f,.08f,.12f,.02f,.1f,.08f,.1f,.14f}, {-.02f,0,.01f,-.03f,-.02f,-.05f,-.02f,-.01f}, {0,0}, {70,.008f}},
  {"Negative 160", "Film", false, .02f, .045f, .05f, -.1f, {5,2,-4,12,4,-8,0,-4}, {-.05f,.02f,-.12f,-.22f,-.05f,-.1f,-.1f,-.1f}, {.01f,.025f,.01f,0,.01f,.01f,0,0}, {190,.01f}, {70,.01f}},
  {"Negative 400", "Film", false, .1f, .04f, .04f, 0, {4,0,-8,16,8,-10,0,0}, {.04f,.06f,-.06f,-.18f,0,-.04f,0,0}, {0,.02f,.01f,-.02f,0,-.02f,0,0}, {170,.012f}, {78,.014f}},
  {"Slide 50", "Film", false, .32f, 0, 0, .2f, {-4,0,2,-6,0,6,0,0}, {.08f,.04f,.04f,.12f,.06f,.14f,.06f,.04f}, {-.03f,-.01f,0,-.04f,-.03f,-.07f,-.03f,-.02f}, {290,.006f}, {0,0}},
  {"Slide 100", "Film", false, .24f, 0, .01f, .08f, {0,0,0,0,0,2,0,0}, {.03f,.02f,0,.05f,.08f,.12f,0,0}, {0,0,0,-.03f,-.03f,-.06f,0,0}, {262,.01f}, {0,0}},
  {"Cine 500", "Film", false, .04f, .05f, .07f, -.14f, {6,4,-6,18,2,-14,0,0}, {.02f,.05f,-.2f,-.28f,-.02f,-.06f,-.1f,-.1f}, {0,.02f,0,-.02f,0,-.02f,0,0}, {225,.022f}, {55,.012f}},
  {"Old print", "Vintage", false, -.08f, .09f, .1f, -.26f, {4,2,-6,-14,-8,-10,0,6}, {0,.04f,-.05f,-.2f,-.2f,-.2f,-.1f,0}, {0,.02f,.02f,0,0,.02f,0,0}, {30,.016f}, {85,.026f}},
  {"Faded album", "Vintage", false, -.2f, .13f, .12f, -.34f, {0,4,0,-10,0,-16,0,0}, Z8, {0,.02f,.02f,.01f,.01f,.02f,0,0}, {300,.018f}, {90,.02f}},
  {"Chrome red", "Vintage", false, .22f, .03f, .04f, .02f, {-4,0,-6,-12,0,-12,0,0}, {.14f,.1f,.06f,-.2f,-.12f,-.02f,0,0}, {-.02f,.01f,.02f,-.04f,-.02f,-.05f,0,0}, {240,.01f}, {80,.012f}},
  {"Cross lab", "Vintage", false, .3f, .02f, .02f, .06f, {0,0,-12,-16,-10,14,0,0}, Z8, Z8, {250,.034f}, {110,.03f}},
  {"Mono", "Black & white", true, .06f, 0, 0, 0, Z8, Z8, {.02f,.02f,.02f,0,-.01f,-.03f,0,0}, {0,0}, {0,0}},
  {"Mono contrast", "Black & white", true, .4f, 0, 0, 0, Z8, Z8, {.05f,.05f,.03f,-.03f,-.05f,-.1f,-.03f,0}, {0,0}, {0,0}},
  {"Mono red filter", "Black & white", true, .28f, 0, 0, 0, Z8, Z8, {.14f,.1f,.04f,-.08f,-.12f,-.2f,-.04f,.08f}, {0,0}, {0,0}},
  {"Mono green filter", "Black & white", true, .16f, 0, 0, 0, Z8, Z8, {-.1f,-.03f,.04f,.1f,.04f,-.06f,-.08f,-.1f}, {0,0}, {0,0}},
  {"Mono matte", "Black & white", true, -.04f, .1f, .08f, 0, Z8, Z8, Z8, {0,0}, {0,0}},
  {"Selenium", "Black & white", true, .2f, .01f, .01f, 0, Z8, Z8, Z8, {320,.016f}, {40,.004f}},
  {"Sepia", "Black & white", true, .06f, .03f, .04f, 0, Z8, Z8, Z8, {60,.034f}, {78,.03f}},
};
int profileCount() { return sizeof(kProf) / sizeof(kProf[0]); }
const char* profileName(int i) { return i >= 0 && i < profileCount() ? kProf[i].name : ""; }
const char* profileGroup(int i) { return i >= 0 && i < profileCount() ? kProf[i].group : ""; }
bool profileIsMono(int i) { return i >= 0 && i < profileCount() && kProf[i].mono; }

static const float kHue[8] = {27, 56, 102, 142, 195, 256, 299, 342};
static void hueWeights(float h, float* w) {
  for (int i = 0; i < 8; i++) w[i] = 0;
  h = std::fmod(h + 720.f, 360.f);
  for (int i = 0; i < 8; i++) {
    float a = kHue[i], b = i < 7 ? kHue[i + 1] : kHue[0] + 360, x = h < kHue[0] ? h + 360 : h;
    if (x >= a && x < b) {
      float t = (x - a) / (b - a); t = t * t * (3 - 2 * t);
      w[i] = 1 - t; w[(i + 1) & 7] = t; return;
    }
  }
}
static float hdist(float a, float b) { float d = std::fmod(a - b + 540.f + 720.f, 360.f) - 180.f; return d; }
static float sCurve(float v, float c) {  // tone contrast on perceptual lightness
  float p = 0.52f; return v + c * 1.9f * v * (1 - v) * (v - p);
}
static void applyProfile(const Prof& p, float* lab, float amt) {
  float L = lab[0], C = std::hypot(lab[1], lab[2]), h = std::atan2(lab[2], lab[1]) * 57.29578f, w[8];
  hueWeights(h, w);
  float cw = clampf(C / 0.09f, 0, 1), dh = 0, ds = 0, dl = 0;
  for (int i = 0; i < 8; i++) { dh += w[i] * p.hue[i]; ds += w[i] * p.hs[i]; dl += w[i] * p.hl[i]; }
  float nL = clampf(L, 0, 1.2f);
  nL = sCurve(nL, p.con);
  nL = p.toe + nL * (1 - p.toe - p.roll);
  nL += dl * cw;
  float nC = p.mono ? 0 : C * (1 + p.sat) * (1 + ds * cw) * (1 - 0.5f * p.toe), nh = (h + dh * cw) / 57.29578f;
  float a = nC * std::cos(nh), b = nC * std::sin(nh);
  float ws = (1 - smooth(0.1f, 0.65f, nL)) * smooth(0.f, 0.12f, nL), wh = smooth(0.4f, 0.95f, nL) * (1 - 0.8f * smooth(0.95f, 1.02f, nL));
  a += ws * p.sh[1] * std::cos(p.sh[0] / 57.29578f) + wh * p.hi[1] * std::cos(p.hi[0] / 57.29578f);
  b += ws * p.sh[1] * std::sin(p.sh[0] / 57.29578f) + wh * p.hi[1] * std::sin(p.hi[0] / 57.29578f);
  lab[0] = L + (nL - L) * amt; 
  if (p.mono) { float k = clampf(amt, 0, 1); lab[1] = mixf(lab[1], a, k); lab[2] = mixf(lab[2], b, k); }
  else { lab[1] += (a - lab[1]) * amt; lab[2] += (b - lab[2]) * amt; }
}
static void calibration(const float* cal, float* m) {
  // Moves each primary toward its neighbours, then keeps neutral greys neutral.
  float col[3][3] = {{1, 0, 0}, {0, 1, 0}, {0, 0, 1}};
  for (int i = 0; i < 3; i++) {
    float hu = cal[1 + i * 2] * 0.0022f, sa = cal[2 + i * 2] * 0.005f;
    int up = (i + 1) % 3, dn = (i + 2) % 3;
    if (hu > 0) col[i][up] += hu; else col[i][dn] -= hu;
    col[i][up] -= sa * 0.4f; col[i][dn] -= sa * 0.4f; col[i][i] += sa * 0.4f;
  }
  for (int r = 0; r < 3; r++) {
    float s = col[0][r] + col[1][r] + col[2][r];
    for (int c = 0; c < 3; c++) m[r * 3 + c] = col[c][r] / s;
  }
}
void bakeCube(const ColorCtx& c, Cube& out, int n) {
  out.n = n; out.d.resize((size_t)n * n * n * 3);
  const ColorBlock& B = *c.c;
  float cm[9]; calibration(B.cal, cm);
  bool cal = false; for (int i = 1; i < 7; i++) cal |= B.cal[i] != 0;
  const float *gr = B.grade; float blend = gr[12] / 100.f, bal = gr[13] / 100.f;
  float ga[4], gb[4];
  for (int i = 0; i < 4; i++) { float h = gr[i * 3] / 57.29578f, s = gr[i * 3 + 1] / 100.f * 0.11f; ga[i] = s * std::cos(h); gb[i] = s * std::sin(h); }
  bool mono = c.bw || (c.profile >= 0 && profileIsMono(c.profile));
  vector<float> dec(n); for (int i = 0; i < n; i++) dec[i] = decode(i / (float)(n - 1));
  pool().run(n, [&](int z0, int z1) {
    for (int z = z0; z < z1; z++) for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) {
      float rgb[3] = {dec[x], dec[y], dec[z]}, lab[3], w[8];
      if (cal) { mul(cm, rgb, rgb); for (float& v : rgb) v = v < 0 ? 0 : v; }
      if (c.lut && c.lut->n) {
        float e[3]; if (c.wideIn) mul(P3toS, rgb, e); else { e[0] = rgb[0]; e[1] = rgb[1]; e[2] = rgb[2]; }
        for (float& v : e) v = clampf(encode(clampf(v, 0, 1)), 0, 1);
        float q[3] = {e[0], e[1], e[2]}; cubeLookup(*c.lut, q[0], q[1], q[2]);
        for (int i = 0; i < 3; i++) e[i] = decode(clampf(mixf(e[i], q[i], c.profAmt), 0, 1));
        linToLab(e, false, lab);
      } else {
        linToLab(rgb, c.wideIn, lab);
        if (c.profile > 0 && c.profile < profileCount() && c.profAmt > 0) applyProfile(kProf[c.profile], lab, c.profAmt);
      }
      if (B.cal[0]) lab[1] += B.cal[0] / 100.f * 0.03f * (1 - smooth(0.05f, 0.55f, lab[0])) * smooth(0, 0.08f, lab[0]);
      float L = lab[0], C = std::hypot(lab[1], lab[2]), h = std::atan2(lab[2], lab[1]) * 57.29578f;
      if (h < 0) h += 360;
      for (const PointColor& p : B.points) {
        float rg = 0.35f + p.range / 100.f * 1.3f, dhu = hdist(h, p.h), dc = C - p.C, dL = L - p.L;
        float wt = std::exp(-0.5f * (dhu * dhu / (18 * 18 * rg * rg) + dc * dc / (0.055f * 0.055f * rg * rg) + dL * dL / (0.22f * 0.22f * rg * rg)));
        if (C < 0.02f) wt *= C / 0.02f;
        h += wt * (p.dh * 0.6f + p.var / 100.f * dhu * 0.8f);
        C = std::max(0.f, C * (1 + wt * p.ds / 100.f) + wt * p.var / 100.f * dc * 0.7f);
        L += wt * (p.dl / 100.f * 0.22f + p.var / 100.f * dL * 0.5f);
      }
      hueWeights(h, w);
      float cw = smooth(0.f, 0.07f, C), dh = 0, ds = 0, dl = 0, bw = 0;
      for (int i = 0; i < 8; i++) { dh += w[i] * B.mix[i]; ds += w[i] * B.mix[8 + i]; dl += w[i] * B.mix[16 + i]; bw += w[i] * B.bw[i]; }
      if (mono) { L += bw / 100.f * 0.32f * smooth(0.f, 0.12f, C) * (0.3f + L * 0.7f); if (c.bw) C = 0; }
      if (!c.bw) {
        h += dh * 0.32f * cw;
        C *= 1 + ds / 100.f * (ds > 0 ? 0.9f : 1.f) * cw;
        L += dl / 100.f * 0.20f * cw * (0.35f + 0.65f * L);
        float skin = std::exp(-0.5f * std::pow(hdist(h, 58) / 22.f, 2.f));
        float v = c.vib / 100.f; 
        C *= v > 0 ? 1 + v * 0.95f * (1 - smooth(0.02f, 0.24f, C)) * (1 - 0.45f * skin) : 1 + v * (0.65f + 0.2f * (1 - skin));
        C *= 1 + c.sat / 100.f;
        C = std::max(C, 0.f);
      }
      float hr = h / 57.29578f, a = C * std::cos(hr), b = C * std::sin(hr);
      float mid = 0.55f - bal * 0.25f, wd = 0.12f + 0.38f * blend;
      float sW = 1 - smooth(mid - wd - 0.12f, mid + wd - 0.12f, L), hW = smooth(mid - wd + 0.12f, mid + wd + 0.12f, L), mW = std::max(0.f, 1 - sW - hW) + 0.5f * blend * std::min(1.f, sW + hW) * std::exp(-8 * (L - mid) * (L - mid));
      float lift = smooth(0.f, 0.15f, L) * (1 - 0.7f * smooth(0.93f, 1.f, L));
      float W[4] = {sW, mW, hW, 1};
      for (int i = 0; i < 4; i++) { a += W[i] * ga[i] * lift; b += W[i] * gb[i] * lift; L += W[i] * gr[i * 3 + 2] / 100.f * 0.14f * (i == 0 ? 1 - L * 0.5f : 1); }
      L = clampf(L, 0, 1.f);
      // Bring colours that fall outside the output gamut back in by reducing chroma only.
      float q[3] = {L, a, b}, o[3]; labToLin(q, c.outSpace, o);
      auto bad = [](const float* v) { return v[0] < -0.0005f || v[1] < -0.0005f || v[2] < -0.0005f || v[0] > 1.0005f || v[1] > 1.0005f || v[2] > 1.0005f; };
      if (bad(o)) {
        float lo = 0, hi = 1;
        for (int i = 0; i < 9; i++) { float m = (lo + hi) / 2; float t[3] = {L, a * m, b * m}; labToLin(t, c.outSpace, o); if (bad(o)) hi = m; else lo = m; }
        float t[3] = {L, a * lo, b * lo}; labToLin(t, c.outSpace, o);
      }
      float* d = &out.d[((size_t)z * n * n + y * n + x) * 3];
      for (int i = 0; i < 3; i++) { float v = clampf(o[i], 0, 1); d[i] = c.outSpace == 2 ? std::pow(v, 256.f / 563.f) : v <= 0.0031308f ? 12.92f * v : 1.055f * std::pow(v, 1 / 2.4f) - 0.055f; }
    }
  }, 1);
}
void cubeLookup(const Cube& c, float& r, float& g, float& b) {
  int n = c.n; float s = (float)(n - 1);
  float x = clampf(r, 0, 1) * s, y = clampf(g, 0, 1) * s, z = clampf(b, 0, 1) * s;
  int xi = std::min((int)x, n - 2), yi = std::min((int)y, n - 2), zi = std::min((int)z, n - 2);
  float fx = x - xi, fy = y - yi, fz = z - zi;
  const float* p = &c.d[((size_t)zi * n * n + yi * n + xi) * 3];
  int X = 3, Y = 3 * n, Z = 3 * n * n; const float *p1, *p2, *p3 = p + X + Y + Z; float a0, a1, a2, a3;
  if (fx >= fy) {
    if (fy >= fz) { p1 = p + X; p2 = p + X + Y; a0 = 1 - fx; a1 = fx - fy; a2 = fy - fz; a3 = fz; }
    else if (fx >= fz) { p1 = p + X; p2 = p + X + Z; a0 = 1 - fx; a1 = fx - fz; a2 = fz - fy; a3 = fy; }
    else { p1 = p + Z; p2 = p + X + Z; a0 = 1 - fz; a1 = fz - fx; a2 = fx - fy; a3 = fy; }
  } else {
    if (fz >= fy) { p1 = p + Z; p2 = p + Y + Z; a0 = 1 - fz; a1 = fz - fy; a2 = fy - fx; a3 = fx; }
    else if (fz >= fx) { p1 = p + Y; p2 = p + Y + Z; a0 = 1 - fy; a1 = fy - fz; a2 = fz - fx; a3 = fx; }
    else { p1 = p + Y; p2 = p + X + Y; a0 = 1 - fy; a1 = fy - fx; a2 = fx - fz; a3 = fz; }
  }
  r = p[0] * a0 + p1[0] * a1 + p2[0] * a2 + p3[0] * a3;
  g = p[1] * a0 + p1[1] * a1 + p2[1] * a2 + p3[1] * a3;
  b = p[2] * a0 + p1[2] * a1 + p2[2] * a2 + p3[2] * a3;
}
void buildCurve(const vector<Pt>& p, float* lut, int n) {  // monotone cubic through the points
  int k = (int)p.size();
  if (k < 2) { for (int i = 0; i < n; i++) lut[i] = i / (float)(n - 1); return; }
  vector<float> d(k - 1), m(k);
  for (int i = 0; i < k - 1; i++) d[i] = (p[i + 1].y - p[i].y) / std::max(1e-4f, p[i + 1].x - p[i].x);
  m[0] = d[0]; m[k - 1] = d[k - 2];
  for (int i = 1; i < k - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
  for (int i = 0, s = 0; i < n; i++) {
    float x = i / (float)(n - 1);
    if (x <= p[0].x) { lut[i] = p[0].y; continue; }
    if (x >= p[k - 1].x) { lut[i] = p[k - 1].y; continue; }
    while (s < k - 2 && x > p[s + 1].x) s++;
    float h = std::max(1e-4f, p[s + 1].x - p[s].x), t = (x - p[s].x) / h, t2 = t * t, t3 = t2 * t;
    lut[i] = clampf((2 * t3 - 3 * t2 + 1) * p[s].y + (t3 - 2 * t2 + t) * h * m[s] + (-2 * t3 + 3 * t2) * p[s + 1].y + (t3 - t2) * h * m[s + 1], 0, 1);
  }
}
}  // namespace uj
