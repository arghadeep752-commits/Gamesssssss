// Built-in presets (original to this app), plus reading and writing preset files and LUTs, and lens matching.
import 'dart:convert';
import 'dart:math' as math;
import 'dart:typed_data';
import 'package:flutter/services.dart' show rootBundle;
import 'recipe.dart';

class Look {
  final String name, group; final Map<P, double> g; final Map<int, double> mix, grade; final List<Pt> curve; final String? ai; final Map<L, double> local, outside;
  const Look(this.group, this.name, {this.g = const {}, this.mix = const {}, this.grade = const {}, this.curve = const [], this.ai, this.local = const {}, this.outside = const {}});
  Recipe get recipe { final r = Recipe(); g.forEach((k, v) => r[k] = v); mix.forEach((k, v) => r.colour.mix[k] = v); grade.forEach((k, v) => r.colour.grade[k] = v); if (curve.isNotEmpty) r.curves[0] = [...curve]; return r; }
}
// Mixer index = band + 8 * (0 hue, 1 saturation, 2 luminance); bands: red orange yellow green aqua blue purple magenta.
// Grade index = zone * 3 + (0 hue, 1 strength, 2 lightness); zones: shadows midtones highlights global.
const _matte = [Pt(0, .07), Pt(.25, .24), Pt(.75, .77), Pt(1, .95)];
const kLooks = <Look>[
  Look('Everyday', 'Clean light', g: {P.exposure: .15, P.contrast: 8, P.highlights: -28, P.shadows: 24, P.whites: 10, P.blacks: -6, P.vibrance: 14, P.clarity: 6}),
  Look('Everyday', 'Crisp', g: {P.contrast: 18, P.highlights: -20, P.shadows: 12, P.blacks: -14, P.texture: 18, P.clarity: 14, P.vibrance: 12, P.sharp: 45}),
  Look('Everyday', 'Soft morning', g: {P.exposure: .3, P.contrast: -14, P.highlights: -35, P.shadows: 30, P.clarity: -14, P.temp: 9, P.vibrance: 8}, curve: _matte),
  Look('Everyday', 'Rich', g: {P.contrast: 22, P.highlights: -30, P.shadows: 10, P.blacks: -20, P.vibrance: 28, P.clarity: 8}, mix: {21: -12, 13: 10}),
  Look('Portrait', 'Even skin', g: {P.exposure: .2, P.contrast: -6, P.highlights: -26, P.shadows: 20, P.texture: -16, P.clarity: -6}, mix: {9: -8, 17: 10, 8: -8}),
  Look('Portrait', 'Studio', g: {P.contrast: 14, P.highlights: -18, P.whites: 12, P.blacks: -16, P.vibrance: 6, P.vigAmount: -14}, mix: {17: 8}),
  Look('Portrait', 'Golden hour', g: {P.temp: 18, P.tint: 4, P.contrast: 6, P.highlights: -30, P.shadows: 22, P.vibrance: 10}, mix: {17: 6, 3: -14, 11: -18}, grade: {0: 40, 1: 10, 6: 66, 7: 22}),
  Look('Portrait', 'Editorial', g: {P.contrast: 24, P.highlights: -36, P.shadows: -8, P.saturation: -14, P.clarity: 10, P.grain: 14}, grade: {0: 230, 1: 14, 6: 60, 7: 8}),
  Look('Outdoors', 'Clear sky', g: {P.highlights: -46, P.shadows: 26, P.whites: 14, P.dehaze: 14, P.vibrance: 20}, mix: {13: 18, 21: -22, 5: -6, 12: 8}),
  Look('Outdoors', 'Deep forest', g: {P.temp: -6, P.contrast: 16, P.highlights: -40, P.shadows: 14, P.blacks: -12, P.clarity: 14, P.dehaze: 8}, mix: {3: 12, 11: -14, 19: -18, 2: 22, 10: -24}),
  Look('Outdoors', 'Monsoon', g: {P.temp: -12, P.contrast: 8, P.highlights: -38, P.shadows: 18, P.saturation: -12, P.clarity: 18, P.texture: 10}, mix: {11: 10, 19: -8}, grade: {0: 215, 1: 20, 6: 200, 7: 6}),
  Look('Outdoors', 'Desert', g: {P.temp: 14, P.contrast: 12, P.highlights: -30, P.shadows: 16, P.dehaze: 10}, mix: {1: -6, 9: 14, 5: -14, 13: -10}, grade: {0: 30, 1: 10, 6: 72, 7: 16}),
  Look('City', 'Blue hour', g: {P.temp: -16, P.contrast: 18, P.highlights: -34, P.shadows: 20, P.clarity: 12, P.vibrance: 14}, mix: {1: 6, 9: 20}, grade: {0: 250, 1: 22, 6: 62, 7: 14}),
  Look('City', 'Street', g: {P.contrast: 28, P.highlights: -24, P.shadows: 8, P.blacks: -18, P.saturation: -22, P.clarity: 22, P.grain: 18}),
  Look('City', 'Neon', g: {P.contrast: 20, P.highlights: -20, P.shadows: 12, P.vibrance: 30, P.dehaze: 10}, mix: {5: 10, 6: 14, 14: 16, 15: 16}, grade: {0: 285, 1: 20, 6: 195, 7: 12}),
  Look('Film', 'Matte', g: {P.contrast: -4, P.highlights: -22, P.saturation: -10, P.grain: 16}, curve: _matte),
  Look('Film', 'Warm negative', g: {P.profile: 13, P.temp: 6, P.grain: 20, P.grainSize: 30}),
  Look('Film', 'Night cinema', g: {P.profile: 16, P.contrast: 12, P.grain: 22, P.vigAmount: -16}),
  Look('Film', 'Slide', g: {P.profile: 14, P.vibrance: 8, P.grain: 8}),
  Look('Film', 'Old print', g: {P.profile: 17, P.grain: 26, P.grainSize: 40, P.vigAmount: -18}),
  Look('Black and white', 'Silver', g: {P.profile: 21, P.contrast: 12, P.clarity: 10}),
  Look('Black and white', 'High contrast', g: {P.profile: 22, P.contrast: 20, P.blacks: -20, P.clarity: 18, P.grain: 16}),
  Look('Black and white', 'Dark sky', g: {P.profile: 23, P.highlights: -20, P.clarity: 14}),
  Look('Black and white', 'Quiet', g: {P.profile: 25, P.contrast: -8, P.grain: 14}),
  Look('Food', 'Fresh', g: {P.exposure: .25, P.contrast: 10, P.highlights: -20, P.shadows: 22, P.temp: 4, P.vibrance: 22, P.texture: 12}, mix: {11: 10, 9: 8, 8: 8}),
  // Adaptive: these find the subject, sky or face first, then adjust only that part.
  Look('Finds the subject', 'Subject forward', ai: 'subject', local: {L.exposure: .35, L.shadows: 18, L.clarity: 10, L.texture: 8}, outside: {L.exposure: -.35, L.saturation: -14}),
  Look('Finds the subject', 'Subject in colour', ai: 'subject', outside: {L.saturation: -100}),
  Look('Finds the subject', 'Spotlight', ai: 'subject', local: {L.exposure: .3}, outside: {L.exposure: -1.5, L.highlights: -30}),
  Look('Finds the sky', 'Dramatic sky', ai: 'sky', local: {L.exposure: -.55, L.highlights: -45, L.contrast: 22, L.clarity: 30, L.dehaze: 24}),
  Look('Finds the sky', 'Bluer sky', ai: 'sky', local: {L.exposure: -.3, L.temp: -26, L.saturation: 26, L.dehaze: 12}),
  Look('Finds the sky', 'Sunset sky', ai: 'sky', local: {L.exposure: -.35, L.temp: 46, L.tint: 18, L.saturation: 18, L.highlights: -30}),
  Look('Finds the face', 'Brighter eyes', ai: 'eyes', local: {L.exposure: .4, L.clarity: 18, L.saturation: 12}),
  Look('Finds the face', 'Whiter teeth', ai: 'teeth', local: {L.exposure: .3, L.saturation: -48, L.temp: -10}),
  Look('Finds the face', 'Smooth skin', ai: 'faceskin', local: {L.texture: -46, L.clarity: -16, L.exposure: .08}),
];

/// Reads a .xmp preset. Values use the common Camera Raw names, so presets people already own can be brought in.
Recipe parseXmp(String x) {
  final r = Recipe(); String? s(String k) { final m = RegExp('crs:$k\\s*=\\s*"([^"]*)"').firstMatch(x) ?? RegExp('<crs:$k>([^<]*)</crs:$k>').firstMatch(x); return m?.group(1); } double? n(String k) { final v = s(k); return v == null ? null : double.tryParse(v.replaceAll('+', '')); }
  void put(P p, String k, [double Function(double)? f]) { final v = n(k); if (v != null) r[p] = f == null ? v : f(v); }
  const m = {P.exposure: 'Exposure2012', P.contrast: 'Contrast2012', P.highlights: 'Highlights2012', P.shadows: 'Shadows2012', P.whites: 'Whites2012', P.blacks: 'Blacks2012', P.texture: 'Texture', P.clarity: 'Clarity2012', P.dehaze: 'Dehaze', P.vibrance: 'Vibrance', P.saturation: 'Saturation', P.vigAmount: 'PostCropVignetteAmount', P.vigMid: 'PostCropVignetteMidpoint', P.vigFeather: 'PostCropVignetteFeather', P.vigRound: 'PostCropVignetteRoundness', P.vigHighlights: 'PostCropVignetteHighlightContrast', P.grain: 'GrainAmount', P.grainSize: 'GrainSize', P.grainRough: 'GrainFrequency', P.sharp: 'Sharpness', P.sharpRadius: 'SharpenRadius', P.sharpDetail: 'SharpenDetail', P.sharpMask: 'SharpenEdgeMasking', P.nrLum: 'LuminanceSmoothing', P.nrLumDetail: 'LuminanceNoiseReductionDetail', P.nrLumContrast: 'LuminanceNoiseReductionContrast', P.nrCol: 'ColorNoiseReduction', P.nrColDetail: 'ColorNoiseReductionDetail', P.nrColSmooth: 'ColorNoiseReductionSmoothness', P.curveShadows: 'ParametricShadows', P.curveDarks: 'ParametricDarks', P.curveLights: 'ParametricLights', P.curveHighlights: 'ParametricHighlights', P.curveS1: 'ParametricShadowSplit', P.curveS2: 'ParametricMidtoneSplit', P.curveS3: 'ParametricHighlightSplit'};
  m.forEach(put); put(P.temp, 'IncrementalTemperature'); put(P.tint, 'IncrementalTint'); final k = n('Temperature'); if (k != null && k > 1500) { r[P.temp] = ((1e6 / 5500 - 1e6 / k) / 1.15).clamp(-100, 100).toDouble(); r[P.tint] = ((n('Tint') ?? 0) * .7).clamp(-100, 100).toDouble(); }
  if (s('ConvertToGrayscale')?.toLowerCase() == 'true') r[P.bw] = 1;
  const b = ['Red', 'Orange', 'Yellow', 'Green', 'Aqua', 'Blue', 'Purple', 'Magenta']; for (var i = 0; i < 8; i++) { r.colour.mix[i] = n('HueAdjustment${b[i]}') ?? 0; r.colour.mix[8 + i] = n('SaturationAdjustment${b[i]}') ?? 0; r.colour.mix[16 + i] = n('LuminanceAdjustment${b[i]}') ?? 0; r.colour.bw[i] = n('GrayMixer${b[i]}') ?? 0; }
  double hue(double h) => const [27.0, 56, 110, 142, 195, 258, 299, 342, 387].let((t) { final q = (h % 360) / 45, i = q.floor().clamp(0, 7); return (t[i] + (t[i + 1] - t[i]) * (q - i)) % 360; });
  final g = r.colour.grade; void z(int i, String h, String c, String l) { g[i * 3] = hue(n(h) ?? 0); g[i * 3 + 1] = n(c) ?? 0; g[i * 3 + 2] = n(l) ?? 0; }
  z(0, 'SplitToningShadowHue', 'SplitToningShadowSaturation', 'ColorGradeShadowLum'); z(1, 'ColorGradeMidtoneHue', 'ColorGradeMidtoneSat', 'ColorGradeMidtoneLum'); z(2, 'SplitToningHighlightHue', 'SplitToningHighlightSaturation', 'ColorGradeHighlightLum'); z(3, 'ColorGradeGlobalHue', 'ColorGradeGlobalSat', 'ColorGradeGlobalLum'); g[12] = n('ColorGradeBlending') ?? 50; g[13] = n('SplitToningBalance') ?? 0;
  final c = r.colour.cal; c[0] = n('ShadowTint') ?? 0; const pr = ['Red', 'Green', 'Blue']; for (var i = 0; i < 3; i++) { c[1 + i * 2] = n('${pr[i]}Hue') ?? 0; c[2 + i * 2] = n('${pr[i]}Saturation') ?? 0; }
  const cn = ['ToneCurvePV2012', 'ToneCurvePV2012Red', 'ToneCurvePV2012Green', 'ToneCurvePV2012Blue']; for (var i = 0; i < 4; i++) { final t = RegExp('<crs:${cn[i]}>(.*?)</crs:${cn[i]}>', dotAll: true).firstMatch(x); if (t == null) continue; final p = [for (final q in RegExp(r'<rdf:li>\s*([\d.]+)\s*,\s*([\d.]+)\s*</rdf:li>').allMatches(t.group(1)!)) Pt(double.parse(q.group(1)!) / 255, double.parse(q.group(2)!) / 255)]; if (p.length >= 2 && p.any((q) => (q.x - q.y).abs() > .002)) r.curves[i] = p; }
  return r;
}
String? xmpName(String x) => RegExp(r'<crs:Name>\s*<rdf:Alt>\s*<rdf:li[^>]*>([^<]+)</rdf:li>').firstMatch(x)?.group(1);
extension Let<T> on T { R let<R>(R Function(T) f) => f(this); }

/// Reads a .cube LUT (3D, any size up to 65).
(int, Float32List) parseCube(String t) {
  var n = 0; final v = <double>[]; for (var l in const LineSplitter().convert(t)) { l = l.trim(); if (l.isEmpty || l.startsWith('#')) continue; if (l.startsWith('LUT_3D_SIZE')) { n = int.parse(l.split(RegExp(r'\s+'))[1]); continue; } if (l.startsWith('LUT_1D')) throw const FormatException('Only 3D LUTs are supported'); final p = l.split(RegExp(r'\s+')); if (p.length == 3) { final a = double.tryParse(p[0]), b = double.tryParse(p[1]), c = double.tryParse(p[2]); if (a != null && b != null && c != null) v.addAll([a, b, c]); } }
  if (n < 2 || n > 65 || v.length != n * n * n * 3) throw const FormatException('This LUT file is incomplete'); return (n, Float32List.fromList(v));
}

class LensProfile {
  final String maker, model; final double crop; final List d, v; LensProfile(this.maker, this.model, this.crop, this.d, this.v); String get name => model.toLowerCase().contains(maker.toLowerCase()) ? model : '$maker $model';
  static List<LensProfile>? _all; static List _cams = [];
  static Future<List<LensProfile>> all() async { if (_all != null) return _all!; final m = jsonDecode(await rootBundle.loadString('assets/lenses.json')); _cams = m['cameras']; return _all = [for (final l in m['lenses']) LensProfile(l['k'], l['m'], (l['c'] as num).toDouble(), l['d'], l['v'])]..sort((a, b) => a.name.compareTo(b.name)); }
  static Set<String> _words(String s) => s.toLowerCase().replaceAll(RegExp(r'[^a-z0-9.]+'), ' ').split(' ').where((w) => w.isNotEmpty && w != 'lens').toSet();
  static Future<LensProfile?> match(Map<String, dynamic> x) async {
    final l = await all(); final lens = x['lens'] as String?, cam = x['model'] as String?; final want = _words('${lens ?? ''}'); LensProfile? best; var bs = 0.0;
    for (final p in l) { final w = _words(p.model); if (want.isNotEmpty) { final i = w.intersection(want).length, s = i / math.max(w.length, want.length); if (i >= 2 && s > bs) { bs = s; best = p; } } } if (bs >= .6) return best;
    if (cam != null) { final c = _words(cam); for (final p in l) { final w = _words(p.model); if (w.length >= 2 && w.difference({'fixed', 'standard', 'camera', '&', 'compatibles'}).every(c.contains)) return p; } } return null;
  }
  static double cropOf(String? model) { for (final c in _cams) { if (c[1] == model) return (c[3] as num).toDouble(); } return 0; }
  /// Interpolates the profile at a focal length and aperture.
  void apply(Recipe r, double focal, double ap) {
    List<double> at(List rows, int from, double f) { final s = [for (final q in rows) [for (final z in q) (z as num).toDouble()]]..sort((a, b) => a[0].compareTo(b[0])); if (s.isEmpty) return [0, 0, 0]; if (f <= s.first[0] || s.length == 1) return s.first.sublist(from); if (f >= s.last[0]) return s.last.sublist(from); for (var i = 0; i + 1 < s.length; i++) { if (f <= s[i + 1][0]) { final t = (f - s[i][0]) / math.max(1e-6, s[i + 1][0] - s[i][0]); return [for (var k = from; k < s[i].length; k++) s[i][k] + (s[i + 1][k] - s[i][k]) * t]; } } return s.last.sublist(from); }
    final a = at(d, 1, focal); r[P.lensA] = a[0]; r[P.lensB] = a[1]; r[P.lensC] = a[2]; var near = <dynamic>[]; if (v.isNotEmpty) { final aps = {for (final q in v) (q[1] as num).toDouble()}.toList()..sort((x, y) => (x - ap).abs().compareTo((y - ap).abs())); near = [for (final q in v) if ((q[1] as num).toDouble() == aps.first) q]; } final k = at(near, 2, focal); r[P.lensK1] = k[0]; r[P.lensK2] = k[1]; r[P.lensK3] = k[2]; r[P.lensOn] = 1;
  }
}
