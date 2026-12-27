// The edit itself: plain numbers that describe what to do to a photo.
import 'dart:math' as math;
import 'dart:typed_data';

/// Order matches `enum Param` in native/src/engine.h.
enum P {
  temp, tint, exposure, contrast, highlights, shadows, whites, blacks, texture, clarity, dehaze, vibrance, saturation,
  vigAmount, vigMid, vigFeather, vigRound, vigHighlights, grain, grainSize, grainRough,
  sharp, sharpRadius, sharpDetail, sharpMask, nrLum, nrLumDetail, nrLumContrast, nrCol, nrColDetail, nrColSmooth,
  caOn, defPurple, defPurpleLo, defPurpleHi, defGreen, defGreenLo, defGreenHi,
  lensOn, lensA, lensB, lensC, lensK1, lensK2, lensK3, lensDist, lensVig, distortion, manVig, manVigMid,
  geoV, geoH, geoRotate, geoAspect, geoScale, geoX, geoY, quarter, flipH, flipV, cropX, cropY, cropW, cropH, cropAngle,
  bw, profile, profileAmount, blur, blurNear, blurFar, blurShape, blurBoost, blurDepth, curveSat, reserved,
  curveShadows, curveDarks, curveLights, curveHighlights, curveS1, curveS2, curveS3,
}

/// Order matches `enum Local`.
enum L { temp, tint, exposure, contrast, highlights, shadows, whites, blacks, texture, clarity, dehaze, hue, saturation, sharp, noise, grain, tintHue, tintSat, defringe, res }

const Map<P, double> kDefaults = {
  P.cropX: .5, P.cropY: .5, P.cropW: 1, P.cropH: 1, P.sharpRadius: 1, P.sharpDetail: 25, P.vigMid: 50, P.vigFeather: 50, P.grainSize: 25, P.grainRough: 50,
  P.nrLumDetail: 50, P.nrColDetail: 50, P.nrColSmooth: 50, P.profileAmount: 100, P.curveS1: 25, P.curveS2: 50, P.curveS3: 75, P.lensDist: 100, P.lensVig: 100,
  P.blurDepth: -1, P.manVigMid: 50, P.blurFar: 1, P.defPurpleLo: 290, P.defPurpleHi: 345, P.defGreenLo: 120, P.defGreenHi: 175, P.geoScale: 100,
};
double defaultOf(P p) => kDefaults[p] ?? 0;

const kCropKeys = [P.quarter, P.flipH, P.flipV, P.cropX, P.cropY, P.cropW, P.cropH, P.cropAngle];
const kGeoKeys = [P.geoV, P.geoH, P.geoRotate, P.geoAspect, P.geoScale, P.geoX, P.geoY, P.distortion];
const kLensKeys = [P.caOn, P.defPurple, P.defPurpleLo, P.defPurpleHi, P.defGreen, P.defGreenLo, P.defGreenHi, P.lensOn, P.lensA, P.lensB, P.lensC, P.lensK1, P.lensK2, P.lensK3, P.lensDist, P.lensVig, P.manVig, P.manVigMid];
const kLightKeys = [P.exposure, P.contrast, P.highlights, P.shadows, P.whites, P.blacks];
const kCurveKeys = [P.curveShadows, P.curveDarks, P.curveLights, P.curveHighlights, P.curveS1, P.curveS2, P.curveS3];
const kColourKeys = [P.temp, P.tint, P.vibrance, P.saturation, P.bw, P.profile, P.profileAmount];
const kEffectKeys = [P.texture, P.clarity, P.dehaze, P.vigAmount, P.vigMid, P.vigFeather, P.vigRound, P.vigHighlights, P.grain, P.grainSize, P.grainRough];
const kDetailKeys = [P.sharp, P.sharpRadius, P.sharpDetail, P.sharpMask, P.nrLum, P.nrLumDetail, P.nrLumContrast, P.nrCol, P.nrColDetail, P.nrColSmooth];
const kBlurKeys = [P.blur, P.blurNear, P.blurFar, P.blurShape, P.blurBoost, P.blurDepth];

class Pt {
  final double x, y;
  const Pt(this.x, this.y);
  List<double> get j => [x, y];
  static Pt of(dynamic v) => Pt((v[0] as num).toDouble(), (v[1] as num).toDouble());
}

List<double> _nums(dynamic v, int n) { final l = List<double>.filled(n, 0); if (v is List) { for (var i = 0; i < n && i < v.length; i++) { l[i] = (v[i] as num).toDouble(); } } return l; }
bool _zero(List<double> l) => l.every((v) => v == 0);

class PointColour {
  double l, c, h, dh, ds, dl, variance, range;
  PointColour(this.l, this.c, this.h, {this.dh = 0, this.ds = 0, this.dl = 0, this.variance = 0, this.range = 50});
  List<double> get j => [l, c, h, dh, ds, dl, variance, range];
  static PointColour of(dynamic v) { final a = _nums(v, 8); return PointColour(a[0], a[1], a[2], dh: a[3], ds: a[4], dl: a[5], variance: a[6], range: a[7]); }
}

class ColourBlock {
  List<double> mix = List.filled(24, 0), bw = List.filled(8, 0), grade = List.filled(14, 0)..[12] = 50, cal = List.filled(7, 0);
  List<PointColour> points = [];
  bool get mixOn => !_zero(mix) || !_zero(bw);
  bool get gradeOn => [for (var i = 0; i < 4; i++) ...[grade[i * 3 + 1], grade[i * 3 + 2]]].any((v) => v != 0);
  bool get calOn => !_zero(cal);
  bool get isDefault => !mixOn && !gradeOn && !calOn && points.isEmpty;
  void write(List<double> o) { o..addAll(mix)..addAll(bw)..addAll(grade)..addAll(cal)..add(points.length.toDouble()); for (final p in points) { o.addAll(p.j); } }
  Map<String, dynamic> toJson() => {'mix': mix, 'bw': bw, 'grade': grade, 'cal': cal, 'points': [for (final p in points) p.j]};
  static ColourBlock fromJson(dynamic m) { final c = ColourBlock(); if (m is Map) { c.mix = _nums(m['mix'], 24); c.bw = _nums(m['bw'], 8); if (m['grade'] != null) c.grade = _nums(m['grade'], 14); c.cal = _nums(m['cal'], 7); c.points = [for (final p in (m['points'] as List? ?? [])) PointColour.of(p)]; } return c; }
  ColourBlock copy() => fromJson(toJson());
}

class Stroke {
  bool erase, auto; double size, feather, flow, density; List<Pt> pts;
  Stroke({this.erase = false, this.auto = false, required this.size, required this.feather, required this.flow, this.density = 1, List<Pt>? pts}) : pts = pts ?? [];
  Map<String, dynamic> toJson() => {'e': erase, 'a': auto, 's': size, 'f': feather, 'w': flow, 'd': density, 'p': [for (final p in pts) ...p.j]};
  static Stroke fromJson(dynamic m) { final f = (m['p'] as List).cast<num>(); return Stroke(erase: m['e'] == true, auto: m['a'] == true, size: (m['s'] as num).toDouble(), feather: (m['f'] as num).toDouble(), flow: (m['w'] as num).toDouble(), density: (m['d'] as num).toDouble(), pts: [for (var i = 0; i + 1 < f.length; i += 2) Pt(f[i].toDouble(), f[i + 1].toDouble())]); }
}

enum Shape { brush, linear, radial, bitmap, colour, luminance, depth }
enum Op { add, subtract, intersect }

class Component {
  Shape shape; Op op; bool invert; String name; List<double> p; int bitmap; List<double> samples; List<Stroke> strokes;
  Component(this.shape, this.name, {this.op = Op.add, this.invert = false, List<double>? p, this.bitmap = -1, List<double>? samples, List<Stroke>? strokes}) : p = p ?? List.filled(8, 0), samples = samples ?? [], strokes = strokes ?? [];
  void write(List<double> o) {
    o..add(shape.index.toDouble())..add(op.index.toDouble())..add(invert ? 1 : 0);
    if (shape == Shape.brush) {
      o.add(strokes.length.toDouble());
      for (final s in strokes) { o..add(s.erase ? 1 : 0)..add(s.size)..add(s.feather)..add(s.flow)..add(s.density)..add(s.auto ? 1 : 0)..add(s.pts.length.toDouble()); for (final q in s.pts) { o..add(q.x)..add(q.y); } }
    } else { o.add(bitmap.toDouble()); for (var i = 0; i < 8; i++) { o.add(i < p.length ? p[i] : 0); } o..add((samples.length ~/ 3).toDouble())..addAll(samples); }
  }
  Map<String, dynamic> toJson() => {'t': shape.name, 'o': op.name, 'i': invert, 'n': name, 'p': p, 'b': bitmap, 's': samples, 'k': [for (final s in strokes) s.toJson()]};
  static Component fromJson(dynamic m) => Component(Shape.values.byName(m['t']), m['n'] ?? 'Mask', op: Op.values.byName(m['o'] ?? 'add'), invert: m['i'] == true, p: _nums(m['p'], 8), bitmap: (m['b'] as num?)?.toInt() ?? -1, samples: [for (final v in (m['s'] as List? ?? [])) (v as num).toDouble()], strokes: [for (final s in (m['k'] as List? ?? [])) Stroke.fromJson(s)]);
}

class Mask {
  String name; bool on, invert; double amount; List<double> v; List<Pt> curve; ColourBlock colour; List<Component> parts;
  Mask(this.name, {this.on = true, this.invert = false, this.amount = 100, List<double>? v, List<Pt>? curve, ColourBlock? colour, List<Component>? parts}) : v = v ?? List.filled(L.values.length, 0), curve = curve ?? [], colour = colour ?? ColourBlock(), parts = parts ?? [];
  double get(L k) => v[k.index];
  void write(List<double> o) { o..add(on ? 1 : 0)..add(invert ? 1 : 0)..add(amount / 100)..addAll(v)..add(curve.length.toDouble()); for (final q in curve) { o..add(q.x)..add(q.y); } if (colour.isDefault) { o.add(0); } else { o.add(1); colour.write(o); } o.add(parts.length.toDouble()); for (final c in parts) { c.write(o); } }
  Map<String, dynamic> toJson() => {'n': name, 'on': on, 'i': invert, 'a': amount, 'v': v, 'c': [for (final q in curve) q.j], 'k': colour.isDefault ? null : colour.toJson(), 'p': [for (final c in parts) c.toJson()]};
  static Mask fromJson(dynamic m) => Mask(m['n'] ?? 'Mask', on: m['on'] != false, invert: m['i'] == true, amount: (m['a'] as num?)?.toDouble() ?? 100, v: _nums(m['v'], L.values.length), curve: [for (final q in (m['c'] as List? ?? [])) Pt.of(q)], colour: ColourBlock.fromJson(m['k']), parts: [for (final c in (m['p'] as List? ?? [])) Component.fromJson(c)]);
  Mask copy() => fromJson(toJson());
}

enum Retouch { heal, clone, remove, redEye }

class RetouchOp {
  Retouch type; double dx, dy, radius, feather, opacity; int patch; List<double> box; List<Pt> pts;
  RetouchOp(this.type, {this.dx = 0, this.dy = 0, required this.radius, this.feather = .4, this.opacity = 1, this.patch = -1, List<double>? box, List<Pt>? pts}) : box = box ?? [0, 0, 1, 1], pts = pts ?? [];
  Pt get centre { var x = 0.0, y = 0.0; for (final p in pts) { x += p.x; y += p.y; } final n = math.max(1, pts.length); return Pt(x / n, y / n); }
  void write(List<double> o) { o..add(type.index.toDouble())..add(dx)..add(dy)..add(radius)..add(feather)..add(opacity)..add(patch.toDouble())..addAll(box)..add(pts.length.toDouble()); for (final p in pts) { o..add(p.x)..add(p.y); } }
  Map<String, dynamic> toJson() => {'t': type.name, 'd': [dx, dy], 'r': radius, 'f': feather, 'o': opacity, 'b': patch, 'x': box, 'p': [for (final p in pts) ...p.j]};
  static RetouchOp fromJson(dynamic m) { final f = (m['p'] as List).cast<num>(); return RetouchOp(Retouch.values.byName(m['t']), dx: (m['d'][0] as num).toDouble(), dy: (m['d'][1] as num).toDouble(), radius: (m['r'] as num).toDouble(), feather: (m['f'] as num).toDouble(), opacity: (m['o'] as num).toDouble(), patch: (m['b'] as num).toInt(), box: _nums(m['x'], 4), pts: [for (var i = 0; i + 1 < f.length; i += 2) Pt(f[i].toDouble(), f[i + 1].toDouble())]); }
}

/// Parts of an edit that can be copied, reset or saved in a preset on their own.
enum Section { light, colour, curve, mixer, grade, effects, detail, blur, lens, geometry, crop, masks, retouch }
const Map<Section, List<P>> kSectionKeys = {Section.light: kLightKeys, Section.colour: kColourKeys, Section.curve: kCurveKeys, Section.effects: kEffectKeys, Section.detail: kDetailKeys, Section.blur: kBlurKeys, Section.lens: kLensKeys, Section.geometry: kGeoKeys, Section.crop: kCropKeys};
const Map<Section, String> kSectionNames = {Section.light: 'Light', Section.colour: 'Colour and profile', Section.curve: 'Curve', Section.mixer: 'Mixer and point colour', Section.grade: 'Grading and calibration', Section.effects: 'Effects', Section.detail: 'Detail', Section.blur: 'Lens blur', Section.lens: 'Lens corrections', Section.geometry: 'Geometry', Section.crop: 'Crop', Section.masks: 'Masks', Section.retouch: 'Retouch'};

class Recipe {
  final List<double> g = [for (final p in P.values) defaultOf(p)];
  List<List<Pt>> curves = [[], [], [], []]; ColourBlock colour = ColourBlock(); List<Mask> masks = []; List<RetouchOp> retouch = [];
  double operator [](P p) => g[p.index];
  void operator []=(P p, double v) => g[p.index] = v;
  bool touched(Iterable<P> keys) => keys.any((k) => this[k] != defaultOf(k));
  bool sectionOn(Section s) => switch (s) { Section.curve => touched([P.curveShadows, P.curveDarks, P.curveLights, P.curveHighlights]) || curves.any((c) => c.length >= 2), Section.mixer => colour.mixOn || colour.points.isNotEmpty, Section.grade => colour.gradeOn || colour.calOn, Section.masks => masks.isNotEmpty, Section.retouch => retouch.isNotEmpty, Section.blur => this[P.blur] != 0, Section.lens => touched([P.caOn, P.defPurple, P.defGreen, P.lensOn, P.manVig]), _ => touched(kSectionKeys[s]!) };
  bool get isDefault => Section.values.every((s) => !sectionOn(s));

  Float32List floats() { final o = <double>[...g]; for (final c in curves) { o.add(c.length.toDouble()); for (final q in c) { o..add(q.x)..add(q.y); } } colour.write(o); o.add(masks.length.toDouble()); for (final m in masks) { m.write(o); } return Float32List.fromList(o); }
  Float32List retouchFloats() { final o = <double>[retouch.length.toDouble()]; for (final r in retouch) { r.write(o); } return Float32List.fromList(o); }

  Map<String, dynamic> toJson() => {'v': 1, 'g': {for (final p in P.values) if (this[p] != defaultOf(p)) p.name: this[p]}, 'curves': [for (final c in curves) [for (final q in c) q.j]], 'colour': colour.isDefault ? null : colour.toJson(), 'masks': [for (final m in masks) m.toJson()], 'retouch': [for (final r in retouch) r.toJson()]};
  static Recipe fromJson(dynamic m) {
    final r = Recipe(); if (m is! Map) return r;
    (m['g'] as Map? ?? {}).forEach((k, v) { for (final p in P.values) { if (p.name == k) r[p] = (v as num).toDouble(); } });
    final c = m['curves'] as List? ?? []; for (var i = 0; i < 4 && i < c.length; i++) { r.curves[i] = [for (final q in c[i]) Pt.of(q)]; }
    r.colour = ColourBlock.fromJson(m['colour']); r.masks = [for (final k in (m['masks'] as List? ?? [])) Mask.fromJson(k)]; r.retouch = [for (final k in (m['retouch'] as List? ?? [])) RetouchOp.fromJson(k)]; return r;
  }
  Recipe copy() => fromJson(toJson());

  /// Takes the chosen sections from another edit.
  void take(Recipe o, Set<Section> s) {
    final c = o.copy(); for (final k in s) { for (final p in kSectionKeys[k] ?? const <P>[]) { this[p] = c[p]; } }
    if (s.contains(Section.curve)) curves = c.curves; if (s.contains(Section.mixer)) { colour.mix = c.colour.mix; colour.bw = c.colour.bw; colour.points = c.colour.points; } if (s.contains(Section.grade)) { colour.grade = c.colour.grade; colour.cal = c.colour.cal; } if (s.contains(Section.masks)) masks = c.masks; if (s.contains(Section.retouch)) retouch = c.retouch;
  }
  /// Moves this edit toward [o] by amount (0..2), used by the preset strength slider.
  void blend(Recipe base, Recipe o, Set<P> keys, double k) {
    for (final p in keys) { final a = base[p], b = o[p]; this[p] = p == P.profile || p == P.bw ? b : a + (b - a) * k; }
    List<double> lerp(List<double> a, List<double> b) => [for (var i = 0; i < a.length; i++) a[i] + (b[i] - a[i]) * k];
    if (o.colour.mixOn) { colour.mix = lerp(base.colour.mix, o.colour.mix); colour.bw = lerp(base.colour.bw, o.colour.bw); }
    if (o.colour.gradeOn) colour.grade = [for (var i = 0; i < 14; i++) i < 12 && i % 3 == 0 ? o.colour.grade[i] : base.colour.grade[i] + (o.colour.grade[i] - base.colour.grade[i]) * k];
    if (o.colour.calOn) colour.cal = lerp(base.colour.cal, o.colour.cal);
    for (var i = 0; i < 4; i++) { if (o.curves[i].length >= 2) curves[i] = [for (final q in o.curves[i]) Pt(q.x, (q.x + (q.y - q.x) * k).clamp(0.0, 1.0))]; }
  }
}
