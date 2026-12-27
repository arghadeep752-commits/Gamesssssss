// Ujaas photo engine: shared types. All editing is non-destructive; the
// original pixels are only read, and a "recipe" of numbers describes the edit.
#pragma once
#include <algorithm>
#include <atomic>
#include <cmath>
#include <condition_variable>
#include <cstdint>
#include <cstring>
#include <functional>
#include <map>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

namespace uj {
using std::vector;
typedef vector<float> Plane;

inline float clampf(float x, float a, float b) { return x < a ? a : (x > b ? b : x); }
inline float mixf(float a, float b, float t) { return a + (b - a) * t; }
inline float smooth(float a, float b, float x) {
  float t = clampf((x - a) / (b - a), 0.f, 1.f);
  return t * t * (3.f - 2.f * t);
}
// Fast log2/exp2 (max error about 1e-4), written so the compiler can vectorise.
inline float flog2(float x) {
  union { float f; uint32_t i; } u = {x}, m;
  float e = (float)(int32_t)((u.i >> 23) & 255) - 127.f;
  m.i = (u.i & 0x7fffff) | 0x3f800000;
  float f = m.f;
  return e + ((((( -0.0344359f * f + 0.3182337f) * f - 1.2315303f) * f + 2.5988452f) * f - 3.3241990f) * f + 3.1157899f) * (f - 1.f);
}
inline float fexp2(float x) {
  x = x < -126.f ? -126.f : (x > 126.f ? 126.f : x);
  float fl = std::floor(x), f = x - fl;
  union { uint32_t i; float f; } u;
  u.i = (uint32_t)((int32_t)fl + 127) << 23;
  return u.f * (1.f + f * (0.6931472f + f * (0.2402265f + f * (0.0558011f + f * (0.0089893f + f * 0.0018775f)))));
}
inline float encode(float x) {  // linear -> sRGB transfer curve
  return x <= 0.0031308f ? 12.92f * (x < 0 ? 0.f : x) : 1.055f * fexp2(flog2(x) * (1.f / 2.4f)) - 0.055f;
}
inline float decode(float v) { return v <= 0.04045f ? v / 12.92f : std::pow((v + 0.055f) / 1.055f, 2.4f); }

class Pool {
 public:
  Pool();
  ~Pool();
  void run(int n, const std::function<void(int, int)>& fn, int grain = 8);
 private:
  vector<std::thread> th_;
  std::mutex m_, outer_;
  std::condition_variable cv_, done_;
  const std::function<void(int, int)>* fn_ = nullptr;
  std::atomic<int> next_{0};
  int n_ = 0, grain_ = 8, gen_ = 0, busy_ = 0;
  bool quit_ = false;
  void work();
};
Pool& pool();

enum Param {
  TEMP, TINT, EXPOSURE, CONTRAST, HIGHLIGHTS, SHADOWS, WHITES, BLACKS, TEXTURE, CLARITY, DEHAZE, VIBRANCE, SATURATION,
  VIG_AMT, VIG_MID, VIG_FEATHER, VIG_ROUND, VIG_HIGHLIGHTS, GRAIN_AMT, GRAIN_SIZE, GRAIN_ROUGH,
  SHARP_AMT, SHARP_RADIUS, SHARP_DETAIL, SHARP_MASK, NR_LUM, NR_LUM_DETAIL, NR_LUM_CONTRAST, NR_COL, NR_COL_DETAIL, NR_COL_SMOOTH,
  CA_ON, DEF_P, DEF_P_LO, DEF_P_HI, DEF_G, DEF_G_LO, DEF_G_HI,
  LENS_ON, LENS_A, LENS_B, LENS_C, LENS_K1, LENS_K2, LENS_K3, LENS_DIST_AMT, LENS_VIG_AMT, MAN_DIST, MAN_VIG, MAN_VIG_MID,
  GEO_V, GEO_H, GEO_ROT, GEO_ASPECT, GEO_SCALE, GEO_X, GEO_Y, QUARTER, FLIP_H, FLIP_V, CROP_X, CROP_Y, CROP_W, CROP_H, CROP_ANGLE,
  BW, PROFILE, PROFILE_AMT, BLUR_AMT, BLUR_NEAR, BLUR_FAR, BLUR_SHAPE, BLUR_BOOST, BLUR_DEPTH_ID, CURVE_SAT, RESERVED,
  PC_SHADOWS, PC_DARKS, PC_LIGHTS, PC_HIGHLIGHTS, PC_S1, PC_S2, PC_S3, N_GLOBAL
};
enum Local {
  L_TEMP, L_TINT, L_EXPOSURE, L_CONTRAST, L_HIGHLIGHTS, L_SHADOWS, L_WHITES, L_BLACKS, L_TEXTURE, L_CLARITY, L_DEHAZE,
  L_HUE, L_SATURATION, L_SHARP, L_NOISE, L_GRAIN, L_TINT_HUE, L_TINT_SAT, L_DEFRINGE, L_RES, N_LOCAL
};
struct Pt { float x, y; };
struct PointColor { float L, C, h, dh, ds, dl, var, range; };
struct ColorBlock {  // everything that bakes into a colour cube
  float mix[24] = {0};   // hue[8], saturation[8], luminance[8]
  float bw[8] = {0};
  float grade[14] = {0}; // shadows, midtones, highlights, global: h s l; blending, balance
  float cal[7] = {0};    // shadow tint; red, green, blue: hue, saturation
  vector<PointColor> points;
  bool isDefault() const;
};
struct Stroke { float erase, size, feather, flow, density, autoMask; vector<Pt> pts; };
struct Component {
  int type = 0, op = 0; bool invert = false;
  vector<Stroke> strokes; float p[8] = {0}; int bitmap = -1;
  vector<float> samples; uint64_t hash = 0;
};
struct Mask {
  bool on = true, invert = false; float amount = 1; float v[N_LOCAL] = {0};
  vector<Pt> curve; bool hasColor = false; ColorBlock color; vector<Component> comps; uint64_t hash = 0;
};
struct Recipe {
  float g[N_GLOBAL];
  vector<Pt> curve[4]; ColorBlock color; vector<Mask> masks;
  Recipe();
  bool parse(const float* p, int n);
};
struct Img16 { int w = 0, h = 0; vector<uint16_t> d; };          // sqrt-encoded linear RGB
struct Bitmap8 { int w = 0, h = 0; vector<uint8_t> d; };
struct Coef { int w = 0, h = 0; Plane ma, mb, ba, bb, ta, tb; float air[3] = {1, 1, 1}; };
struct Cube { int n = 0; vector<float> d; };

struct GeoMap {
  int SW, SH, OW, OH, q; bool fh, fv; float half, cx, cy, cw, ch, ca, sa; float inv[9];
  float la, lb, lc, lensNorm, man; float outW, outH;
  void build(const Recipe& r, int sw, int sh);
  void toSource(float u, float v, float& sx, float& sy) const;  // cropped output 0..1 -> source 0..1
  bool toOutput(float sx, float sy, float& u, float& v) const;
};
struct View {
  uint64_t key = 0; int W = 0, H = 0, pad = 0, w = 0, h = 0; float s = 1;
  Plane r, g, b, sx, sy, L, T, hp, edge; uint64_t hpKey = 0;
  vector<vector<uint16_t>> mw; vector<uint64_t> mk;
};
struct Raster { uint64_t head = 0; int strokes = 0, pts = 0; Bitmap8 img; uint64_t full = 0; };

struct Patch { int x, y, w, h; vector<uint8_t> save; };
struct RetouchOp {
  int type = 0;  // 0 heal, 1 clone, 2 patch (AI remove), 3 red eye
  float dx = 0, dy = 0, radius = 0.02f, feather = 0.5f, opacity = 1; int patchId = -1; float box[4] = {0, 0, 0, 0};
  vector<Pt> pts; uint64_t hash = 0;
};

struct Engine {
  std::mutex m;
  int sw = 0, sh = 0; bool raw = false, wide = false; float gain = 1;  // gain: headroom of raw data
  vector<uint8_t> px8; vector<uint16_t> px16; vector<Img16> mips;
  Coef coef; Bitmap8 thumb;                    // thumb: RGB guide at mask resolution
  float caR = 1, caB = 1; bool caDone = false;
  Recipe rec; std::map<int, Bitmap8> bitmaps; std::map<int, Cube> luts; std::map<int, Bitmap8> patches;
  View view[2]; std::map<uint64_t, Raster> rasters;
  uint64_t srcVersion = 1; vector<RetouchOp> ops; vector<Patch> saved;
  Cube cube; uint64_t cubeKey = 0; vector<Cube> maskCube; vector<uint64_t> maskCubeKey;
  struct { uint64_t key = 0; int w = 0, h = 0; Plane r, g, b, coc; } blur;
  Plane grain; float grainKey = -1; float viewRect[4] = {0, 0, 1, 1}; float ovl[3] = {.93f, .22f, .16f};

  int bpp() const { return px16.empty() ? 1 : 2; }
  void getLin(int x, int y, float* c) const;           // level-0 pixel, linear working space
  void setLin(int x, int y, const float* c);
  void finishLoad();
  void buildMips(int x0, int y0, int x1, int y1);
  void analyse();
  void sample(float x, float y, float s, bool cubic, float* c) const;
  const Bitmap8& brush(const Component& c);
  void buildView(View& v, int W, int H, const float* rect, bool draft);
  void maskWeights(View& v, const Mask& m, vector<uint16_t>& out);
  void lensBlur(View& v, const GeoMap& gm);
  int render(int W, int H, const float* rect, int flags, int maskIndex, int bits, int space, float outSharp, void* out, int stride, uint32_t* hist);
};

// colour.cpp
struct ColorCtx { const ColorBlock* c; float vib, sat; bool bw; int profile; float profAmt; const Cube* lut; bool wideIn; int outSpace; };
void bakeCube(const ColorCtx& c, Cube& out, int n);
void cubeLookup(const Cube& c, float& r, float& g, float& b);
void linToLab(const float* rgb, bool p3, float* lab);
void labToLin(const float* lab, int space, float* rgb);
int profileCount();
const char* profileName(int i);
const char* profileGroup(int i);
bool profileIsMono(int i);
void buildCurve(const vector<Pt>& p, float* lut, int n);
// analysis.cpp
void boxBlur(const float* s, float* d, int w, int h, int r);
void guided(const Plane& I, const Plane& p, int w, int h, int r, float eps, Plane& a, Plane& b);
void gaussian(const Plane& s, Plane& d, int w, int h, float sigma);
void autoTone(Engine& e, float* out);
void autoWB(Engine& e, float* out);
void solveWB(const float* lin, float& temp, float& tint);
void wbGains(float temp, float tint, float* lg);
void upright(Engine& e, int mode, const float* lines, int nLines, float* out);
void measureCA(Engine& e);
void fitCrop(Engine& e, const Recipe& r, float aspect, float* out);
// retouch.cpp
void applyRetouch(Engine& e, vector<RetouchOp>& ops);
void findSource(Engine& e, const RetouchOp& op, float& dx, float& dy);
// merge.cpp
bool mergeHDR(const vector<const uint8_t*>& im, int w, int h, const vector<float>& ev, vector<uint16_t>& out);
bool panorama(const vector<const uint8_t*>& im, const vector<int>& w, const vector<int>& h, vector<uint8_t>& out, int& W, int& H);

inline uint64_t hashBytes(const void* p, size_t n, uint64_t h = 1469598103934665603ull) {
  const uint8_t* b = (const uint8_t*)p;
  for (size_t i = 0; i < n; i++) { h ^= b[i]; h *= 1099511628211ull; }
  return h;
}
}  // namespace uj
