import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' as ui;
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import '../core/editor.dart';
import '../core/recipe.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';
import 'editor_screen.dart';
import 'panels.dart';

class Viewer extends StatefulWidget { final Editor e; final EditorState s; final Future<void> Function(Future<void> Function()) guard; const Viewer(this.e, this.s, this.guard, {super.key}); @override State<Viewer> createState() => _ViewerState(); }
class _ViewerState extends State<Viewer> {
  Editor get e => widget.e; EditorState get s => widget.s; double z = 1, _z0 = 1; Offset o = Offset.zero, _last = Offset.zero; Size box = Size.zero; Timer? _t; int _fingers = 0, _grab = -1; bool _tool = false; Stroke? _stroke; Offset? _cursor; List<Offset> _line = []; List<double>? _pick; List<double>? _mix0; List<double>? _p0; Offset _down = Offset.zero;
  @override void dispose() { _t?.cancel(); super.dispose(); }
  Rect get _img { final a = e.aspect, w = box.width - 16, h = box.height - 16; final fw = math.min(w, h * a), fh = fw / a; return Rect.fromCenter(center: box.center(Offset.zero) + o, width: fw * z, height: fh * z); }
  Offset _out(Offset p) { final r = _img; return Offset((p.dx - r.left) / r.width, (p.dy - r.top) / r.height); }
  Offset? _src(Offset p) => e.geo.toSource(_out(p)); Offset? _scr(Offset src) { final q = e.geo.toOutput(src); if (q == null) return null; final r = _img; return Offset(r.left + q.dx * r.width, r.top + q.dy * r.height); }
  double get _long { final g = e.geo.output; return math.max(e.engine.w, e.engine.h) / g.width * _img.width; } // screen length of the photo's long side
  void _clamp() { final a = _img, dx = math.max(0.0, (a.width - box.width) / 2 + 24), dy = math.max(0.0, (a.height - box.height) / 2 + 24); o = z <= 1 ? Offset.zero : Offset(o.dx.clamp(-dx, dx), o.dy.clamp(-dy, dy)); }
  void _settle() { _t?.cancel(); _t = Timer(const Duration(milliseconds: 160), () { if (!mounted || z <= 1.05 || !e.ready) return; final r = _img, v = r.intersect(Offset.zero & box); if (v.isEmpty) return; final q = Rect.fromLTRB((v.left - r.left) / r.width, (v.top - r.top) / r.height, (v.right - r.left) / r.width, (v.bottom - r.top) / r.height), d = MediaQuery.devicePixelRatioOf(context), k = math.min(1.0, 2000 / (math.max(v.width, v.height) * d)); e.zoomTo(q, (v.width * d * k).round(), (v.height * d * k).round()); }); }

  void _start(Offset p) {
    _down = p; _cursor = p; final m = e.current, src = _src(p); if (src == null) return; _tool = true;
    switch (s.touch) {
      case Touch.brush: final c = m!.parts[e.part]; _stroke = Stroke(erase: s.erase, auto: s.autoMask, size: s.brushSize * box.shortestSide / _long * 2, feather: s.brushFeather, flow: s.brushFlow, pts: [Pt(src.dx, src.dy)]); c.strokes.add(_stroke!); e.touch(draft: true);
      case Touch.handles: _grab = _nearest(p); if (_grab < 0) { _tool = false; } else { _p0 = [...m!.parts[e.part].p]; }
      case Touch.white || Touch.point || Touch.colourRange: _sample(p);
      case Touch.mixer: e.pick(_out(p)).then((v) { _pick = v; _mix0 = [...(e.r[P.bw] != 0 ? [...e.r.colour.bw] : e.r.colour.mix)]; });
      case Touch.guides || Touch.object: _line = [p];
      case Touch.retouch: final hit = _spotAt(p); if (hit >= 0) { s.set(() => s.spotSel = hit); _grab = hit; } else { _grab = -1; _line = [p]; }
      case Touch.focus: _tool = false; widget.guard(() => e.focusAt(_out(p)));
      case Touch.none: _tool = false;
    }
    setState(() {});
  }
  void _move(Offset p) {
    _cursor = p; final src = _src(p); final m = e.current;
    switch (s.touch) {
      case Touch.brush: if (src != null && _stroke != null) { _stroke!.pts.add(Pt(src.dx, src.dy)); e.touch(draft: true); }
      case Touch.handles: if (src != null && _grab >= 0) _drag(m!.parts[e.part], src, _src(_down)!);
      case Touch.white || Touch.point || Touch.colourRange: _sample(p);
      case Touch.mixer: final v = _pick, b = _mix0; if (v != null && b != null) { final h = math.atan2(v[7], v[6]) * 180 / math.pi, d = (_down.dy - p.dy) / 2.2, w = _weights(h); final bw = e.r[P.bw] != 0, l = bw ? e.r.colour.bw : e.r.colour.mix; for (var i = 0; i < 8; i++) { final k = (bw ? 0 : s.mixView * 8) + i; l[k] = (b[k] + d * w[i]).clamp(-100.0, 100.0).roundToDouble(); } e.touch(draft: true); }
      case Touch.guides: _line = [_line.first, p];
      case Touch.object: _line.add(p);
      case Touch.retouch: if (_grab >= 0 && src != null) { final r = e.r.retouch[_grab], a = _src(_down)!, c = r.centre; if ((_down - (_scr(Offset(c.x + r.dx, c.y + r.dy)) ?? Offset.zero)).distance < 40 && r.type != Retouch.remove) { r.dx += src.dx - a.dx; r.dy += src.dy - a.dy; } _down = p; } else if ((p - _line.last).distance > 3) { _line.add(p); }
      default:
    }
    setState(() {});
  }
  Future<void> _end() async {
    final p = _cursor, line = _line; _cursor = null; _line = []; if (!_tool) { setState(() {}); return; } _tool = false; List<Pt> pts() => [for (final q in line) if (_src(q) case final t?) Pt(t.dx, t.dy)];
    switch (s.touch) {
      case Touch.brush: _stroke = null; e.commit(s.erase ? 'Erase mask' : 'Brush mask');
      case Touch.handles: if (_grab >= 0) e.commit('Move mask'); _grab = -1;
      case Touch.white: final v = _pick; if (v != null) { e.r[P.temp] = v[0].roundToDouble(); e.r[P.tint] = v[1].roundToDouble(); e.commit('White balance'); } s.set(() => s.touch = Touch.none);
      case Touch.point: final v = _pick; if (v != null) { final b = (e.mask >= 0 && s.mode == Mode.masks ? e.current!.colour : e.r.colour); if (b.points.length < 8) b.points.add(PointColour(v[5], math.sqrt(v[6] * v[6] + v[7] * v[7]), (math.atan2(v[7], v[6]) * 180 / math.pi + 360) % 360)); e.commit('Pick a colour'); } s.set(() => s.touch = Touch.none);
      case Touch.colourRange: final v = _pick; if (v != null) { e.current!.parts[e.part].samples.addAll([v[5], v[6], v[7]]); e.commit('Sample colour'); }
      case Touch.mixer: _mix0 = null; e.commit('Colour mixer');
      case Touch.guides: if (line.length == 2 && (line[0] - line[1]).distance > 30) { final a = e.geo.toFrame(_out(line[0])), b = e.geo.toFrame(_out(line[1])); if (a != null && b != null) { if (s.guides.length >= 8) s.guides.removeRange(0, 2); s.guides.addAll([a, b]); if (s.guides.length >= 4) await widget.guard(() => e.upright(5, [for (final g in s.guides) ...[g.dx, g.dy]])); s.set(() {}); } }
      case Touch.object: final q = pts(); s.set(() => s.touch = Touch.none); if (q.isNotEmpty) await widget.guard(() async { final c = await e.job('Finding the object', () => e.find('object', pts: [for (final t in q) ...[t.x, t.y]])); if (c != null) addPart(e, s, c); });
      case Touch.retouch: if (_grab >= 0) { await e.retouched('Move source'); } else { final q = pts(); if (q.isNotEmpty) { final op = RetouchOp(s.tool, radius: s.spot * box.shortestSide / _long, feather: s.spotFeather, opacity: s.spotOpacity, pts: q); await widget.guard(() async { await e.job(s.tool == Retouch.remove ? 'Filling in' : 'Healing', () => e.addRetouch(op)); s.set(() => s.spotSel = e.r.retouch.length - 1); }); } } _grab = -1;
      default:
    }
    _pick = null; if (mounted && p != null) setState(() {});
  }
  void _sample(Offset p) { e.pick(_out(p)).then((v) { if (mounted) setState(() => _pick = v); }); }
  static List<double> _weights(double h) { const c = [27.0, 56, 102, 142, 195, 256, 299, 342]; h = (h + 720) % 360; final w = List<double>.filled(8, 0), x = h < c[0] ? h + 360 : h; for (var i = 0; i < 8; i++) { final a = c[i], b = i < 7 ? c[i + 1] : c[0] + 360; if (x >= a && x < b) { final t = (x - a) / (b - a); w[i] = 1 - t; w[(i + 1) % 8] = t; } } return w; }
  int _spotAt(Offset p) { var b = -1; var d = 26.0; for (var i = 0; i < e.r.retouch.length; i++) { final r = e.r.retouch[i], c = r.centre; for (final q in [Offset(c.x, c.y), if (i == s.spotSel && r.type != Retouch.remove) Offset(c.x + r.dx, c.y + r.dy)]) { final t = _scr(q); if (t != null && (t - p).distance < d) { d = (t - p).distance; b = i; } } } return b; }
  List<Offset> _handles() { final m = e.current; if (m == null || e.part >= m.parts.length) return []; final c = m.parts[e.part], p = c.p, a = e.engine.w / e.engine.h; if (c.shape == Shape.linear) return [Offset(p[0], p[1]), Offset(p[2], p[3]), Offset((p[0] + p[2]) / 2, (p[1] + p[3]) / 2)]; if (c.shape == Shape.radial) { final ca = math.cos(p[4]), sa = math.sin(p[4]); return [Offset(p[0], p[1]), Offset(p[0] + ca * p[2], p[1] + sa * p[2] * a), Offset(p[0] - sa * p[3], p[1] + ca * p[3] * a)]; } return []; }
  int _nearest(Offset p) { final h = _handles(); var b = -1; var d = 44.0; for (var i = h.length - 1; i >= 0; i--) { final t = _scr(h[i]); if (t != null && (t - p).distance < d - 4) { d = (t - p).distance; b = i; } } return b; }
  void _drag(Component c, Offset q, Offset from) { final p = c.p, b = _p0!, dx = q.dx - from.dx, dy = q.dy - from.dy, a = e.engine.w / e.engine.h; if (c.shape == Shape.linear) { if (_grab != 1) { p[0] = b[0] + dx; p[1] = b[1] + dy; } if (_grab != 0) { p[2] = b[2] + dx; p[3] = b[3] + dy; } } else if (_grab == 0) { p[0] = b[0] + dx; p[1] = b[1] + dy; } else { final vx = q.dx - p[0], vy = (q.dy - p[1]) / a, l = math.max(.01, math.sqrt(vx * vx + vy * vy)); if (_grab == 1) { p[2] = l; p[4] = math.atan2(vy, vx); } else { p[3] = l; p[4] = math.atan2(-vx, vy); } } e.touch(draft: true); }

  @override Widget build(BuildContext c) => LayoutBuilder(builder: (c, b) {
    box = b.biggest; if (!e.ready || e.frame == null) return Center(child: SizedBox(width: 120, child: e.error == null ? const Bar(null) : Text(e.error!, style: T.label)));
    final r = _img; return ClipRect(child: GestureDetector(behavior: HitTestBehavior.opaque,
      onDoubleTapDown: s.touch == Touch.none ? (d) => _down = d.localPosition : null, onDoubleTap: s.touch == Touch.none ? () { setState(() { if (z > 1.05) { z = 1; o = Offset.zero; } else { final q = _down - box.center(Offset.zero); z = 3; o = -q * 2; _clamp(); } }); _settle(); } : null,
      onScaleStart: (d) { _fingers = d.pointerCount; _z0 = z; _last = d.localFocalPoint; if (_fingers == 1 && e.busy == null) _start(d.localFocalPoint); },
      onScaleUpdate: (d) { if (d.pointerCount >= 2) { if (_tool) { if (_stroke != null) e.current!.parts[e.part].strokes.remove(_stroke); _stroke = null; _tool = false; _line = []; _cursor = null; } setState(() { final n = (_z0 * d.scale).clamp(1.0, 12.0), f = d.localFocalPoint - box.center(Offset.zero); o = f - (_last - box.center(Offset.zero) - o) * (n / z); z = n; _last = d.localFocalPoint; _clamp(); }); } else if (_tool) { _move(d.localFocalPoint); } else if (s.touch == Touch.none || z > 1) { setState(() { o += d.localFocalPoint - _last; _last = d.localFocalPoint; _clamp(); }); } },
      onScaleEnd: (_) { if (_tool) _end(); _settle(); },
      child: Stack(fit: StackFit.expand, children: [
        CustomPaint(painter: _Photo(e, s, r)), CustomPaint(painter: _Marks(this, r)),
        if (s.split && e.before != null) Positioned(left: r.left + r.width * s.splitAt - 22, top: 0, bottom: 0, width: 44, child: GestureDetector(behavior: HitTestBehavior.opaque, onHorizontalDragUpdate: (d) => s.set(() => s.splitAt = (s.splitAt + d.delta.dx / r.width).clamp(.02, .98)), child: Center(child: Container(width: 2, color: C.text)))),
        if (s.holding) Align(alignment: Alignment.topCenter, child: Container(margin: const EdgeInsets.only(top: 8), padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5), color: C.panel, child: Text('Original', style: T.label))),
        if (s.mode == Mode.adjust && s.touch == Touch.none) Positioned(left: 8, top: 4, child: Tap(label: 'Histogram: show clipped areas', onTap: () { e.clipping = !e.clipping; e.touch(); HapticFeedback.selectionClick(); }, child: Histogram(e.frame!.hist))),
      ])));
  });
}
class _Photo extends CustomPainter { final Editor e; final EditorState s; final Rect r; _Photo(this.e, this.s, this.r);
  @override void paint(Canvas c, Size z) { void img(ui.Image i, Rect d) => c.drawImageRect(i, Offset.zero & Size(i.width.toDouble(), i.height.toDouble()), d, Paint()..filterQuality = FilterQuality.medium); final b = e.before; if (s.holding && b != null) { img(b, r); return; } img(e.frame!.image, r); final d = e.detail, q = e.detailRect; if (d != null && q != null) img(d, Rect.fromLTRB(r.left + q.left * r.width, r.top + q.top * r.height, r.left + q.right * r.width, r.top + q.bottom * r.height)); if (s.split && b != null) { c.save(); c.clipRect(Rect.fromLTRB(r.left, r.top, r.left + r.width * s.splitAt, r.bottom)); img(b, r); c.restore(); } }
  @override bool shouldRepaint(_Photo o) => true; }
class _Marks extends CustomPainter { final _ViewerState v; final Rect r; _Marks(this.v, this.r);
  @override void paint(Canvas c, Size z) {
    final s = v.s, e = v.e, w = Paint()..color = C.text..style = PaintingStyle.stroke..strokeWidth = 1.5, k = Paint()..color = const Color(0x99000000)..style = PaintingStyle.stroke..strokeWidth = 3.5, f = Paint()..color = C.text; void ring(Offset p, double q) { c.drawCircle(p, q, k); c.drawCircle(p, q, w); } void line(Offset a, Offset b) { c.drawLine(a, b, k); c.drawLine(a, b, w); }
    if (s.touch == Touch.handles) { final h = [for (final q in v._handles()) v._scr(q)]; if (h.length == 3 && !h.contains(null)) { final m = e.current!.parts[e.part]; if (m.shape == Shape.linear) { final d = h[1]! - h[0]!, n = d.distance < 1 ? const Offset(1, 0) : Offset(-d.dy, d.dx) / d.distance; for (final p in h) { line(p! - n * (p == h[2] ? 22 : 900), p + n * (p == h[2] ? 22 : 900)); } } else { final p = m.p, a = e.engine.w / e.engine.h, path = Path(); for (var i = 0; i <= 60; i++) { final t = i / 60 * 2 * math.pi, x = math.cos(t) * p[2], y = math.sin(t) * p[3], q = v._scr(Offset(p[0] + x * math.cos(p[4]) - y * math.sin(p[4]), p[1] + (x * math.sin(p[4]) + y * math.cos(p[4])) * a)); if (q == null) continue; i == 0 ? path.moveTo(q.dx, q.dy) : path.lineTo(q.dx, q.dy); } c.drawPath(path, k); c.drawPath(path, w); } for (final p in h) { c.drawCircle(p!, 8, Paint()..color = const Color(0x99000000)); c.drawCircle(p, 6, f); } } }
    if (s.touch == Touch.retouch) { for (var i = 0; i < e.r.retouch.length; i++) { final o = e.r.retouch[i], p = v._scr(Offset(o.centre.x, o.centre.y)); if (p == null) continue; final on = i == s.spotSel; c.drawCircle(p, on ? 7 : 5, Paint()..color = const Color(0x99000000)); c.drawCircle(p, on ? 5 : 3, f); if (on) { final q = o.radius * v._long; ring(p, math.max(10, q)); if (o.type == Retouch.heal || o.type == Retouch.clone) { final t = v._scr(Offset(o.centre.x + o.dx, o.centre.y + o.dy)); if (t != null) { ring(t, math.max(10, q)); line(p, t); } } } } }
    if (s.touch == Touch.guides) { for (var i = 0; i + 1 < s.guides.length; i += 2) { /* guides are kept in the untouched frame and only listed in the panel once applied */ } if (v._line.length == 2) line(v._line[0], v._line[1]); }
    if ((s.touch == Touch.retouch && v._grab < 0 || s.touch == Touch.object) && v._line.isNotEmpty) { final q = s.touch == Touch.object ? 8.0 : s.spot * v.box.shortestSide, p = Path()..moveTo(v._line[0].dx, v._line[0].dy); for (final t in v._line) { p.lineTo(t.dx + .01, t.dy); } c.drawPath(p, Paint()..color = const Color(0x80F2F2F2)..style = PaintingStyle.stroke..strokeWidth = q * 2..strokeCap = StrokeCap.round..strokeJoin = StrokeJoin.round); }
    final p = v._cursor; if (p != null && s.touch == Touch.brush) { ring(p, s.brushSize * v.box.shortestSide); } final q = v._pick; if (p != null && q != null && s.touch != Touch.mixer) { final a = p - const Offset(0, 62); c.drawCircle(a, 26, Paint()..color = Color.from(alpha: 1, red: q[2].clamp(0, 1), green: q[3].clamp(0, 1), blue: q[4].clamp(0, 1))); ring(a, 26); ring(p, 5); }
  }
  @override bool shouldRepaint(_Marks o) => true; }
