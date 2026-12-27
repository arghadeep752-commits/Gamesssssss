// Where a point on screen lands in the original photo, and back. Mirrors GeoMap in the engine.
import 'dart:math' as math;
import 'dart:ui';
import 'recipe.dart';

class GeoMap {
  late final int q; late final double ow, oh, half, cw, ch, cx, cy, ca, sa, man, la, lb, lc, ln; late final List<double> inv; late final bool fh, fv;
  final double sw, sh;
  GeoMap(Recipe r, this.sw, this.sh) {
    q = ((r[P.quarter].toInt() % 4) + 4) % 4; fh = r[P.flipH] != 0; fv = r[P.flipV] != 0; ow = q.isOdd ? sh : sw; oh = q.isOdd ? sw : sh; half = .5 * math.max(ow, oh);
    cx = r[P.cropX]; cy = r[P.cropY]; cw = math.max(.01, r[P.cropW]); ch = math.max(.01, r[P.cropH]); final a = r[P.cropAngle] * math.pi / 180; ca = math.cos(a); sa = math.sin(a);
    final v = r[P.geoV] / 100 * .42, h = r[P.geoH] / 100 * .42, ro = r[P.geoRotate] * math.pi / 180, asp = math.pow(2, r[P.geoAspect] / 100 * .5).toDouble(), sc = r[P.geoScale] == 0 ? 1.0 : r[P.geoScale] / 100;
    final m = _mul([sc * math.sqrt(asp), 0, r[P.geoX] / 100, 0, sc / math.sqrt(asp), -r[P.geoY] / 100, 0, 0, 1], _mul([math.cos(ro), -math.sin(ro), 0, math.sin(ro), math.cos(ro), 0, 0, 0, 1], [1, 0, 0, 0, 1, 0, h, v, 1]));
    inv = _inv(m); final k = r[P.lensOn] != 0 ? r[P.lensDist] / 100 : 0.0; la = r[P.lensA] * k; lb = r[P.lensB] * k; lc = r[P.lensC] * k; ln = math.max(ow, oh) / math.max(1, math.min(ow, oh)); man = r[P.distortion] / 100 * .28;
  }
  Size get output => Size(cw * ow, ch * oh);
  static List<double> _mul(List<double> a, List<double> b) => [for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++) a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]];
  static List<double> _inv(List<double> m) { final a = m[0], b = m[1], c = m[2], d = m[3], e = m[4], f = m[5], g = m[6], h = m[7], i = m[8]; var det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g); if (det.abs() < 1e-12) det = 1e-12; return [for (final v in [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d]) v / det]; }

  /// Before lens distortion: the frame that upright guides are drawn in.
  Offset? toFrame(Offset o) {
    final dx = (o.dx - .5) * cw * ow, dy = (o.dy - .5) * ch * oh, x = (cx * ow + dx * ca - dy * sa - .5 * ow) / half, y = (cy * oh + dx * sa + dy * ca - .5 * oh) / half, w = inv[6] * x + inv[7] * y + inv[8];
    if (w < .02) return null; return Offset((inv[0] * x + inv[1] * y + inv[2]) / w * half / ow + .5, (inv[3] * x + inv[4] * y + inv[5]) / w * half / oh + .5);
  }
  Offset? toSource(Offset o) {
    final f = toFrame(o); if (f == null) return null; var x = (f.dx - .5) * ow / half, y = (f.dy - .5) * oh / half; final r2 = x * x + y * y; var k = 1 + man * r2 * .7;
    if (la != 0 || lb != 0 || lc != 0) { final r = math.sqrt(r2) * ln; k *= r * (r * (r * la + lb) + lc) + 1 - la - lb - lc; }
    x = x * k * half / ow + .5; y = y * k * half / oh + .5; if (fh) x = 1 - x; if (fv) y = 1 - y;
    return switch (q) { 1 => Offset(y, 1 - x), 2 => Offset(1 - x, 1 - y), 3 => Offset(1 - y, x), _ => Offset(x, y) };
  }
  Offset? toOutput(Offset t) {
    var u = .5, v = .5; const e = 1e-4;
    for (var i = 0; i < 24; i++) {
      final a = toSource(Offset(u, v)), bx = toSource(Offset(u + e, v)), by = toSource(Offset(u, v + e)); if (a == null || bx == null || by == null) return null;
      final j00 = (bx.dx - a.dx) / e, j10 = (bx.dy - a.dy) / e, j01 = (by.dx - a.dx) / e, j11 = (by.dy - a.dy) / e, d = j00 * j11 - j01 * j10; if (d.abs() < 1e-9) return null;
      final rx = t.dx - a.dx, ry = t.dy - a.dy; var du = (rx * j11 - ry * j01) / d, dv = (ry * j00 - rx * j10) / d; final m = math.max(du.abs(), dv.abs()); if (m > .5) { du *= .5 / m; dv *= .5 / m; } u += du; v += dv; if (m < 1e-6) return Offset(u, v);
    }
    return u.abs() < 6 && v.abs() < 6 ? Offset(u, v) : null;
  }
}
