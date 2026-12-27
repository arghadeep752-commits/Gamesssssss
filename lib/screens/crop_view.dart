import 'dart:math' as math;
import 'package:flutter/widgets.dart';
import '../core/editor.dart';
import '../core/recipe.dart';
import '../ui/icons.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';
import 'editor_screen.dart';

const kAspects = <(String, double)>[('Original', -1), ('Free', 0), ('1:1', 1), ('4:5', .8), ('3:4', .75), ('2:3', 2 / 3), ('9:16', .5625), ('4:3', 4 / 3), ('3:2', 1.5), ('16:9', 16 / 9), ('2:1', 2), ('21:9', 21 / 9), ('A4', 1 / 1.4142)];

/// The frame stays put and level; the photo turns and slides beneath it.
class CropView extends StatefulWidget {
  final Editor e; final EditorState s; const CropView(this.e, this.s, {super.key}); @override State<CropView> createState() => _CropState();
  static Recipe fullFrame(Recipe r) { final v = r.copy(); v[P.cropX] = v[P.cropY] = .5; v[P.cropW] = v[P.cropH] = 1; v[P.cropAngle] = 0; v[P.vigAmount] = 0; return v; }
  static int aspect = 1;
  static Size frame(Editor e) => e.r[P.quarter].toInt().isOdd ? Size(e.engine.h.toDouble(), e.engine.w.toDouble()) : Size(e.engine.w.toDouble(), e.engine.h.toDouble());
  /// Keeps every corner of the crop on the photo.
  static void contain(Editor e) {
    final r = e.r, f = frame(e), a = r[P.cropAngle] * math.pi / 180, ca = math.cos(a).abs(), sa = math.sin(a).abs(); var w = r[P.cropW] * f.width, h = r[P.cropH] * f.height; final k = math.min(1.0, math.min(f.width / (w * ca + h * sa), f.height / (w * sa + h * ca))); w *= k; h *= k; final bx = (w * ca + h * sa) / 2, by = (w * sa + h * ca) / 2;
    r[P.cropW] = w / f.width; r[P.cropH] = h / f.height; r[P.cropX] = (r[P.cropX] * f.width).clamp(bx, math.max(bx, f.width - bx)) / f.width; r[P.cropY] = (r[P.cropY] * f.height).clamp(by, math.max(by, f.height - by)) / f.height;
  }
  static void setAspect(Editor e, double q) { if (q == 0) return; final r = e.r, f = frame(e), t = q < 0 ? f.width / f.height : q; var w = r[P.cropW] * f.width, h = r[P.cropH] * f.height; final area = w * h; w = math.sqrt(area * t); h = w / t; final k = math.min(1.0, math.min(f.width / w, f.height / h)); r[P.cropW] = w * k / f.width; r[P.cropH] = h * k / f.height; contain(e); }
}
class _CropState extends State<CropView> {
  Editor get e => widget.e; Size box = Size.zero; int _h = -1; double _k0 = 1; Rect? _live;
  Rect _rect(double w, double h) { final m = Size(box.width - 44, box.height - 44), k = math.min(m.width / w, m.height / h); return Rect.fromCenter(center: box.center(Offset.zero), width: w * k, height: h * k); }
  int _hit(Offset p, Rect r) { const t = 30.0; final l = (p.dx - r.left).abs() < t, rr = (p.dx - r.right).abs() < t, u = (p.dy - r.top).abs() < t, d = (p.dy - r.bottom).abs() < t, ix = p.dx > r.left - t && p.dx < r.right + t, iy = p.dy > r.top - t && p.dy < r.bottom + t; if (!ix || !iy) return -1; return (l ? 1 : 0) | (rr ? 2 : 0) | (u ? 4 : 0) | (d ? 8 : 0); }
  @override Widget build(BuildContext c) => LayoutBuilder(builder: (c, b) {
    box = b.biggest; final f = CropView.frame(e), r = e.r, w = r[P.cropW] * f.width, h = r[P.cropH] * f.height, rect = _rect(w, h), k = rect.width / w, a = r[P.cropAngle] * math.pi / 180, img = e.frame?.image; if (img == null || e.view == null) return const Center(child: SizedBox(width: 120, child: Bar(null))); final show = _live ?? rect;
    Offset turn(Offset d) => Offset(d.dx * math.cos(a) - d.dy * math.sin(a), d.dx * math.sin(a) + d.dy * math.cos(a)); void slide(Offset d) { final v = turn(d) / k; r[P.cropX] -= v.dx / f.width; r[P.cropY] -= v.dy / f.height; }
    return ClipRect(child: GestureDetector(behavior: HitTestBehavior.opaque,
      onScaleStart: (d) { _h = d.pointerCount == 1 ? math.max(0, _hit(d.localFocalPoint, rect)) : 0; _k0 = 1; _live = _h > 0 ? rect : null; },
      onScaleUpdate: (d) => setState(() { if (d.pointerCount >= 2) { _live = null; final q = _k0 / d.scale; _k0 = d.scale; r[P.cropW] *= q; r[P.cropH] *= q; slide(d.focalPointDelta); CropView.contain(e); return; } if (_h == 0) { slide(d.focalPointDelta); CropView.contain(e); return; }
        var l = _live!, p = d.localFocalPoint; double L = l.left, R = l.right, T0 = l.top, B = l.bottom; if (_h & 1 != 0) L = math.min(p.dx, R - 40); if (_h & 2 != 0) R = math.max(p.dx, L + 40); if (_h & 4 != 0) T0 = math.min(p.dy, B - 40); if (_h & 8 != 0) B = math.max(p.dy, T0 + 40); final asp = kAspects[CropView.aspect].$2; if (asp != 0) { final t = l.width / l.height; if (_h & 3 != 0) { final nh = (R - L) / t; if (_h & 4 != 0) { T0 = B - nh; } else if (_h & 8 != 0) { B = T0 + nh; } else { final m = l.center.dy; T0 = m - nh / 2; B = m + nh / 2; } } else { final nw = (B - T0) * t, m = l.center.dx; L = m - nw / 2; R = m + nw / 2; } } _live = Rect.fromLTRB(L, T0, R, B); }),
      onScaleEnd: (_) { final l = _live; if (l != null) { final d = turn(l.center - rect.center) / k; r[P.cropX] += d.dx / f.width; r[P.cropY] += d.dy / f.height; r[P.cropW] = l.width / k / f.width; r[P.cropH] = l.height / k / f.height; _live = null; CropView.contain(e); } e.commit('Crop'); setState(() {}); },
      child: Stack(fit: StackFit.expand, children: [CustomPaint(painter: _CropPaint(img, f, Offset(r[P.cropX] * f.width, r[P.cropY] * f.height), k, a, rect.center, show, _h >= 0 && _live != null || _live != null))])));
  });
}
class _CropPaint extends CustomPainter { final dynamic img; final Size f; final Offset at, mid; final double k, a; final Rect r; final bool grid; _CropPaint(this.img, this.f, this.at, this.k, this.a, this.mid, this.r, this.grid);
  @override void paint(Canvas c, Size s) { c.save(); c.translate(mid.dx, mid.dy); c.rotate(-a); c.scale(k); c.translate(-at.dx, -at.dy); c.drawImageRect(img, Offset.zero & Size(img.width.toDouble(), img.height.toDouble()), Offset.zero & f, Paint()..filterQuality = FilterQuality.medium); c.restore(); c.drawPath(Path.combine(PathOperation.difference, Path()..addRect(Offset.zero & s), Path()..addRect(r)), Paint()..color = const Color(0xB31D1D1D)); final g = Paint()..color = const Color(0x66FFFFFF)..strokeWidth = .7; for (var i = 1; i < 3; i++) { c.drawLine(Offset(r.left + r.width * i / 3, r.top), Offset(r.left + r.width * i / 3, r.bottom), g); c.drawLine(Offset(r.left, r.top + r.height * i / 3), Offset(r.right, r.top + r.height * i / 3), g); } c.drawRect(r, Paint()..color = C.text..style = PaintingStyle.stroke..strokeWidth = 1); final p = Paint()..color = C.text..strokeWidth = 3.5; for (final (x, y, dx, dy) in [(r.left, r.top, 1, 1), (r.right, r.top, -1, 1), (r.left, r.bottom, 1, -1), (r.right, r.bottom, -1, -1)]) { c.drawLine(Offset(x - dx * 1.7, y), Offset(x + 20.0 * dx, y), p); c.drawLine(Offset(x, y - dy * 1.7), Offset(x, y + 20.0 * dy), p); } }
  @override bool shouldRepaint(_CropPaint o) => true; }

class CropPanel extends StatelessWidget { final Editor e; final EditorState s; final Future<void> Function(Future<void> Function()) guard; const CropPanel(this.e, this.s, this.guard, {super.key});
  void _view() { e.view = CropView.fullFrame(e.r); }
  @override Widget build(BuildContext c) { final r = e.r; void turn() { final f = CropView.frame(e), w = r[P.cropW] * f.width, h = r[P.cropH] * f.height, x = r[P.cropX], y = r[P.cropY]; r[P.quarter] = (r[P.quarter] + 1) % 4; final g = CropView.frame(e); r[P.cropX] = 1 - y; r[P.cropY] = x; r[P.cropW] = h / g.width; r[P.cropH] = w / g.height; CropView.contain(e); _view(); e.commit('Rotate'); }
    return ListView(padding: const EdgeInsets.only(bottom: 14), children: [Chips([for (final a in kAspects) a.$1], CropView.aspect, (i) { s.set(() => CropView.aspect = i); CropView.setAspect(e, kAspects[i].$2); e.commit('Crop shape'); }), Scale('Straighten', r[P.cropAngle], (v) { r[P.cropAngle] = v; CropView.contain(e); e.notify(); }, min: -45, max: 45, step: .1, onEnd: () => e.commit('Straighten')),
      Padding(padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4), child: Row(children: [IconBtn(Ic.rotate, 'Turn 90 degrees', turn), IconBtn(Ic.flipH, 'Mirror left to right', () { r[P.flipH] = r[P.flipH] == 0 ? 1 : 0; r[P.cropX] = 1 - r[P.cropX]; r[P.cropAngle] = -r[P.cropAngle]; _view(); e.commit('Mirror'); }), IconBtn(Ic.flipV, 'Mirror top to bottom', () { r[P.flipV] = r[P.flipV] == 0 ? 1 : 0; r[P.cropY] = 1 - r[P.cropY]; r[P.cropAngle] = -r[P.cropAngle]; _view(); e.commit('Mirror'); }), IconBtn(Ic.invert, 'Swap width and height', () { final f = CropView.frame(e), w = r[P.cropW] * f.width, h = r[P.cropH] * f.height; r[P.cropW] = h / f.width; r[P.cropH] = w / f.height; final q = kAspects[CropView.aspect].$2; final i = kAspects.indexWhere((a) => q > 0 && (a.$2 - 1 / q).abs() < .01); CropView.aspect = i >= 0 ? i : 1; CropView.contain(e); s.set(() {}); e.commit('Swap crop'); }), const Spacer(), Btn('Auto level', () => guard(() async { final o = await e.engine.run<List>('upright', [2, <double>[]]); if (o[2] == 0) throw StateError('This photo already looks level'); r[P.cropAngle] = -(o[2] as double); CropView.contain(e); e.commit('Auto level'); })), const SizedBox(width: 8), Btn('Reset', () { for (final k in kCropKeys) { r[k] = defaultOf(k); } s.set(() => CropView.aspect = 1); _view(); e.commit('Reset crop'); })]))]); }
}
