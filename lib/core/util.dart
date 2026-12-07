/// Small numeric helpers with exact double/int types.
double clamp01(double v) => v < 0.0 ? 0.0 : (v > 1.0 ? 1.0 : v);

double clampD(double v, double lo, double hi) => v < lo ? lo : (v > hi ? hi : v);

int clampI(int v, int lo, int hi) => v < lo ? lo : (v > hi ? hi : v);

double lerpD(double a, double b, double t) => a + (b - a) * t;

/// 0 at or below [a], 1 at or above [b], smooth in between.
double smooth(double a, double b, double x) {
  final t = clamp01((x - a) / (b - a));
  return t * t * (3.0 - 2.0 * t);
}

/// Where [v] sits between [a] and [b], clamped to 0..1.
double progress(double a, double b, double v) => clamp01((v - a) / (b - a));
