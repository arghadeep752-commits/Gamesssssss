import 'dart:typed_data';
import 'dart:ui';
import 'package:flutter_test/flutter_test.dart';
import 'package:ujaas/core/geo.dart';
import 'package:ujaas/core/looks.dart';
import 'package:ujaas/core/native.dart';
import 'package:ujaas/core/recipe.dart';

void main() {
  test('geometry matches in both directions', () { final r = Recipe()..[P.quarter] = 1..[P.cropAngle] = 7..[P.cropW] = .6..[P.geoV] = 20..[P.distortion] = 15; final g = GeoMap(r, 4000, 3000); for (final p in const [Offset(.2, .3), Offset(.8, .6)]) { final q = g.toOutput(g.toSource(p)!)!; expect((q - p).distance, lessThan(1e-3)); } });
  test('an edit survives saving', () { final r = kLooks.first.recipe..masks.add(Mask('m', parts: [Component(Shape.brush, 'b', strokes: [Stroke(size: .1, feather: .5, flow: 1, pts: const [Pt(.1, .2)])])])); expect(Recipe.fromJson(r.toJson()).floats(), r.floats()); });
  test('the engine accepts edits and leaves a clean photo untouched', () async { TestWidgetsFlutterBinding.ensureInitialized(); final e = await PhotoEngine.create(); const w = 64, h = 48; final px = Uint8List(w * h * 4); for (var i = 0; i < w * h; i++) { px[i * 4] = i % 251; px[i * 4 + 1] = (i * 3) % 241; px[i * 4 + 2] = (i * 7) % 239; px[i * 4 + 3] = 255; } await e.run('rgba', [px, w, h]); await e.refreshSize(); final f = await e.render(w, h, recipe: Recipe().floats()); final d = (await f.image.toByteData())!.buffer.asUint8List(); expect(d, px); for (final l in kLooks.where((l) => l.ai == null)) { await e.render(w, h, recipe: l.recipe.floats()); } e.close(); });
  test('preset files are read', () { final r = parseXmp('<x crs:Exposure2012="+0.50" crs:Shadows2012="-20" crs:HueAdjustmentBlue="+12"/>'); expect(r[P.exposure], .5); expect(r[P.shadows], -20); expect(r.colour.mix[5], 12); });
}
