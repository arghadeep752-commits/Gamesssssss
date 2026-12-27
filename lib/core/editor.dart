// Everything the edit screen does, without any widgets: edits, undo, rendering, AI tools.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;
import 'package:flutter/foundation.dart';
import 'geo.dart';
import 'library.dart';
import 'looks.dart';
import 'native.dart';
import 'recipe.dart';

class Step { final String name, json; const Step(this.name, this.json); }

class Editor extends ChangeNotifier {
  final Photo photo; Editor(this.photo);
  late PhotoEngine engine; Recipe r = Recipe(); final steps = <Step>[]; int at = 0; bool ready = false, _closed = false; String? error, busy; double? busyValue;
  Frame? frame; ui.Image? detail; ui.Rect? detailRect; ui.Image? before; int mask = -1, part = 0; bool overlay = false, clipping = false, depthView = false, sharpView = false; Recipe? view; int viewDim = 1440, _fast = 1080;

  Future<void> open() async {
    try {
      final cat = Catalog.i; engine = await PhotoEngine.create(); final maxPx = cat.ram > 7000000000 ? 64000000 : cat.ram > 3500000000 ? 50000000 : 26000000; await engine.load(photo.path, raw: photo.raw, maxPixels: maxPx);
      r = cat.recipeOf(photo); if (photo.raw && r.isDefault && !photo.edited) { r[P.nrCol] = 25; r[P.sharp] = 40; }
      await _restore(); steps.add(Step('Opened', jsonEncode(r.toJson()))); ready = true; await _applyRetouch(); touch();
    } catch (e) { error = nativeMessage(e); notifyListeners(); }
  }
  Future<void> _restore() async {
    Future<void> bm(int id) async { if (id < 0 || id >= 1000) return; final b = Catalog.i.loadBlob(photo, 'mask', id); if (b != null) await engine.run('setBitmap', [id, b.$3, b.$1, b.$2, 0]); }
    final ids = <int>{for (final m in r.masks) for (final c in m.parts) c.bitmap, r[P.blurDepth].toInt()}; for (final i in ids) { await bm(i); }
    for (final o in r.retouch) { if (o.patch >= 0) { final b = Catalog.i.loadBlob(photo, 'patch', o.patch); if (b != null) await engine.run('setPatch', [o.patch, b.$3, b.$1, b.$2]); } }
    await loadLut(r[P.profile].toInt());
  }
  final _luts = <int>{}; Future<void> loadLut(int id) async { if (id < 1000 || !_luts.add(id)) return; for (final l in Catalog.i.luts) { if (l['id'] == id) { try { final c = parseCube(File(l['path']).readAsStringSync()); await engine.run('lut', [id, c.$2, c.$1]); } catch (_) {} } } }

  GeoMap get geo => GeoMap(view ?? r, engine.w.toDouble(), engine.h.toDouble()); double get aspect { final s = geo.output; return s.width / s.height; } Mask? get current => mask >= 0 && mask < r.masks.length ? r.masks[mask] : null;
  int newId() { var n = 0; final used = <int>{r[P.blurDepth].toInt(), for (final m in r.masks) for (final c in m.parts) c.bitmap, for (final o in r.retouch) o.patch, for (final s in steps) ...RegExp(r'"b":(\d+)').allMatches(s.json).map((m) => int.parse(m.group(1)!))}; while (used.contains(n) || File('${Catalog.i.dirOf(photo.id)}/mask$n.z').existsSync() || File('${Catalog.i.dirOf(photo.id)}/patch$n.z').existsSync()) { n++; } return n; }

  // ---- rendering: always the newest state, never a queue
  bool _dirty = false, _draft = false, _busy = false, _fullAfter = false;
  void touch({bool draft = false}) { _dirty = true; _draft = draft; detail = null; detailRect = null; notifyListeners(); _pump(); }
  ui.Size sizeFor(int dim) { final a = aspect; return a >= 1 ? ui.Size(dim.toDouble(), math.max(1, (dim / a).roundToDouble())) : ui.Size(math.max(1, (dim * a).roundToDouble()), dim.toDouble()); }
  int get _flags => (clipping ? 1 : 0) | (overlay && mask >= 0 ? 2 : 0) | (sharpView ? 8 : 0) | (depthView ? 16 : 0);
  Future<void> _pump() async {
    if (_busy || !ready || _closed) return; _busy = true;
    try { while (_dirty && !_closed) { _dirty = false; final d = _draft, full = math.min(viewDim, math.max(engine.w, engine.h)), s = sizeFor(d ? math.min(_fast, full) : full); final f = await engine.render(s.width.round(), s.height.round(), recipe: (view ?? r).floats(), flags: _flags | (d && view != null ? 4 : 0), mask: mask); if (_closed) { f.image.dispose(); return; } final old = frame; frame = f; if (d) { _fast = (f.ms > 55 ? _fast * .85 : f.ms < 26 ? _fast * 1.12 : _fast).round().clamp(560, 1440); _fullAfter = true; } else { _fullAfter = false; } notifyListeners(); WidgetsBindingDispose.later(old?.image); } } catch (e) { error = nativeMessage(e); notifyListeners(); } finally { _busy = false; }
  }
  void notify() => notifyListeners();
  void settle() { if (_fullAfter || _draft) { _draft = false; touch(); } }
  Future<void> zoomTo(ui.Rect vis, int w, int h) async { if (_busy || !ready || w < 8 || h < 8) return; _busy = true; final key = steps.isEmpty ? '' : steps[at].json; try { final f = await engine.render(w, h, recipe: (view ?? r).floats(), rect: [vis.left, vis.top, vis.right, vis.bottom], flags: _flags, mask: mask, slot: 'zoom'); if (_closed || _dirty || key != steps[at].json) { f.image.dispose(); } else { final o = detail; detail = f.image; detailRect = vis; notifyListeners(); WidgetsBindingDispose.later(o); } } finally { _busy = false; if (_dirty) _pump(); } }
  Future<void> makeBefore() async { final b = Recipe(); for (final k in [...kCropKeys, ...kGeoKeys, ...kLensKeys]) { b[k] = r[k]; } final s = sizeFor(math.min(viewDim, 1440)); final f = await engine.render(s.width.round(), s.height.round(), recipe: b.floats(), slot: 'before'); final o = before; before = f.image; notifyListeners(); WidgetsBindingDispose.later(o); touch(); }

  // ---- history
  Timer? _autosave;
  void commit(String name) { final j = jsonEncode(r.toJson()); if (steps.isNotEmpty && steps[at].json == j) { settle(); return; } steps.removeRange(at + 1, steps.length); steps.add(Step(name, j)); if (steps.length > 120) steps.removeAt(1); at = steps.length - 1; _draft = false; touch(); _autosave?.cancel(); _autosave = Timer(const Duration(seconds: 2), () { if (!_closed) Catalog.i.saveRecipe(photo, r); }); }
  bool get canUndo => at > 0; bool get canRedo => at < steps.length - 1;
  Future<void> jump(int i) async { if (i < 0 || i >= steps.length) return; at = i; await _load(Recipe.fromJson(jsonDecode(steps[i].json))); }
  void undo() => jump(at - 1); void redo() => jump(at + 1);
  Future<void> _load(Recipe n) async { r = n; if (mask >= r.masks.length) mask = r.masks.length - 1; part = 0; await _restore(); await _applyRetouch(); touch(); Catalog.i.saveRecipe(photo, r); }
  Future<void> replace(Recipe n, String name) async { r = n; mask = -1; await _restore(); await _applyRetouch(); commit(name); }
  Future<void> _applyRetouch() => engine.run('retouch', [r.retouchFloats()]);
  Future<void> retouched(String name) async { await _applyRetouch(); before = null; commit(name); }

  // ---- long jobs
  Future<T?> job<T>(String text, Future<T> Function() f) async { if (busy != null) return null; busy = text; busyValue = null; notifyListeners(); try { return await f(); } finally { busy = null; busyValue = null; notifyListeners(); } }
  void progress(double v) { busyValue = v; notifyListeners(); }
  Future<void> _keep(int id) async { final b = await engine.run<List?>('getBitmap', [id]); if (b != null) Catalog.i.saveBlob(photo, 'mask', id, b[0], b[1], b[2]); }

  Future<void> auto() async { final a = await engine.run<List>('autoTone'), w = await engine.run<List>('autoWb'); final k = [P.exposure, P.contrast, P.highlights, P.shadows, P.whites, P.blacks, P.vibrance, P.saturation]; for (var i = 0; i < 8; i++) { r[k[i]] = (a[i] as double); } if (!photo.raw) { r[P.temp] = (w[0] as double).roundToDouble(); r[P.tint] = (w[1] as double).roundToDouble(); } commit('Auto'); }
  Future<void> autoWhite() async { final w = await engine.run<List>('autoWb'); r[P.temp] = (w[0] as double).roundToDouble(); r[P.tint] = (w[1] as double).roundToDouble(); commit('Auto white balance'); }
  Future<List<double>> pick(ui.Offset out) async { final s = geo.toSource(out) ?? const ui.Offset(.5, .5); return (await engine.run<List>('pick', [s.dx.clamp(0.0, 1.0), s.dy.clamp(0.0, 1.0)])).cast<double>(); }
  Future<void> upright(int mode, [List<double> lines = const []]) async { if (mode > 0) { final o = await engine.run<List>('upright', [mode, lines]); r[P.geoV] = (o[0] as double); r[P.geoH] = (o[1] as double); r[P.geoRotate] = (o[2] as double); if (mode != 5 && o.every((v) => v == 0)) throw StateError('No clear straight lines were found in this photo'); } else { r[P.geoV] = r[P.geoH] = r[P.geoRotate] = 0; } await engine.run('recipe', [r.floats()]); await fit(0); commit('Straighten perspective'); }
  Future<void> fit(double aspect) async { await engine.run('recipe', [r.floats()]); final c = await engine.run<List>('fitCrop', [aspect]); r[P.cropX] = c[0]; r[P.cropY] = c[1]; r[P.cropW] = c[2]; r[P.cropH] = c[3]; }

  static const names = {'subject': 'Subject', 'sky': 'Sky', 'background': 'Background', 'vegetation': 'Greenery', 'water': 'Water', 'architecture': 'Buildings', 'mountain': 'Mountains', 'ground': 'Ground', 'person': 'People', 'faceskin': 'Face', 'bodyskin': 'Body', 'skin': 'All skin', 'hair': 'Hair', 'clothes': 'Clothes', 'eyes': 'Eyes', 'brows': 'Eyebrows', 'lips': 'Lips', 'teeth': 'Teeth', 'object': 'Object'};
  /// Finds something in the photo and returns it as a mask part.
  Future<Component> find(String kind, {List<double>? pts}) async {
    final id = newId(), n = names[kind]!; double cover;
    switch (kind) { case 'subject' || 'background': cover = (await Native.call<double>('ai.subject', {'ptr': engine.ptr, 'id': id}))!; case 'object': cover = (await Native.call<double>('ai.object', {'ptr': engine.ptr, 'id': id, 'pts': Float64List.fromList(pts!)}))!; case 'sky' || 'vegetation' || 'water' || 'architecture' || 'mountain' || 'ground': cover = ((await Native.call<List>('ai.scene', {'ptr': engine.ptr, 'kinds': [kind], 'ids': [id]}))!).first as double; default: cover = ((await Native.call<List>('ai.people', {'ptr': engine.ptr, 'kinds': [kind == 'person' ? 'person' : kind], 'ids': [id]}))!).first as double; }
    if (cover < .0004) throw StateError('No ${n.toLowerCase()} found in this photo'); await _keep(id); return Component(Shape.bitmap, n, bitmap: id, invert: kind == 'background');
  }
  Future<int> depth() async { final d = r[P.blurDepth].toInt(); if (d >= 0) return d; for (final m in r.masks) { for (final c in m.parts) { if (c.shape == Shape.depth) return c.bitmap; } } final id = newId(); await Native.call('ai.depth', {'ptr': engine.ptr, 'id': id}); await _keep(id); return id; }
  Future<void> lensBlur(bool on) async { if (!on) { r[P.blur] = 0; commit('Lens blur off'); return; } r[P.blurDepth] = (await depth()).toDouble(); if (r[P.blurNear] == 0 && r[P.blurFar] == 1) { r[P.blurNear] = .55; r[P.blurFar] = 1; } r[P.blur] = 50; commit('Lens blur'); }
  Future<void> focusAt(ui.Offset out) async { final s = geo.toSource(out), b = Catalog.i.loadBlob(photo, 'mask', r[P.blurDepth].toInt()); if (s == null || b == null) return; final x = (s.dx.clamp(0, 1) * (b.$1 - 1)).round(), y = (s.dy.clamp(0, 1) * (b.$2 - 1)).round(), d = b.$3[y * b.$1 + x] / 255; r[P.blurNear] = math.max(0, d - .1); r[P.blurFar] = math.min(1, d + .1); commit('Focus point'); }

  Future<void> applyLook(Look k, double amount, Recipe base) async {
    if (k.ai != null) { final c = await find(k.ai!); r = base.copy(); Mask m(Map<L, double> v, bool inv) { final q = Mask(k.name, invert: inv, amount: amount * 100, parts: [Component(c.shape, c.name, bitmap: c.bitmap)]); v.forEach((a, b) => q.v[a.index] = b); return q; } if (k.local.isNotEmpty) r.masks.add(m(k.local, false)); if (k.outside.isNotEmpty) r.masks.add(m(k.outside, true)); }
    else { r = base.copy(); final o = k.recipe; r.blend(base, o, k.g.keys.toSet(), amount); }
  }
  /// Removes what was brushed over: AI fill when available, or healing from nearby.
  Future<void> addRetouch(RetouchOp o) async {
    if (o.type == Retouch.remove) {
      final w = engine.w.toDouble(), h = engine.h.toDouble(), dim = math.max(w, h), rad = o.radius * dim; var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (final p in o.pts) { x0 = math.min(x0, p.x * w - rad); y0 = math.min(y0, p.y * h - rad); x1 = math.max(x1, p.x * w + rad); y1 = math.max(y1, p.y * h + rad); }
      final side = math.max(math.max(x1 - x0, y1 - y0) * 2.0, math.min(512.0, math.min(w, h))), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; final bw = math.min(side, w), bh = math.min(side, h), bx = (cx - bw / 2).clamp(0.0, w - bw), by = (cy - bh / 2).clamp(0.0, h - bh); final k = math.min(1.0, 768 / math.max(bw, bh)); int m8(double v) => math.max(64, (v / 8).round() * 8); final tw = m8(bw * k), th = m8(bh * k), m = Uint8List(tw * th), rr = rad / bw * tw * 1.06;
      for (var i = 0; i < o.pts.length; i++) { final ax = (o.pts[i].x * w - bx) / bw * tw, ay = (o.pts[i].y * h - by) / bh * th, px = i == 0 ? ax : (o.pts[i - 1].x * w - bx) / bw * tw, py = i == 0 ? ay : (o.pts[i - 1].y * h - by) / bh * th, n = math.max(1, (math.sqrt((ax - px) * (ax - px) + (ay - py) * (ay - py)) / math.max(1, rr * .3)).ceil()); for (var j = 0; j <= n; j++) { final qx = px + (ax - px) * j / n, qy = py + (ay - py) * j / n; for (var y = math.max(0, (qy - rr).floor()); y <= math.min(th - 1, (qy + rr).ceil()); y++) { for (var x = math.max(0, (qx - rr).floor()); x <= math.min(tw - 1, (qx + rr).ceil()); x++) { if ((x - qx) * (x - qx) + (y - qy) * (y - qy) <= rr * rr) m[y * tw + x] = 255; } } } }
      final id = newId(), box = [bx / w, by / h, (bx + bw) / w, (by + bh) / h]; final rgb = await Native.call<Uint8List>('ai.remove', {'ptr': engine.ptr, 'id': id, 'box': Float64List.fromList(box), 'mask': m, 'w': tw, 'h': th}); Catalog.i.saveBlob(photo, 'patch', id, tw, th, rgb!); o.patch = id; o.box = box; o.feather = .18;
    } else if (o.type == Retouch.heal || o.type == Retouch.clone) { final s = await engine.run<List>('source', [o.radius, [for (final p in o.pts) ...[p.x, p.y]]]); o.dx = s[0]; o.dy = s[1]; }
    r.retouch.add(o); await retouched(const {Retouch.heal: 'Heal', Retouch.clone: 'Clone', Retouch.remove: 'Remove', Retouch.redEye: 'Red eye'}[o.type]!);
  }
  Future<void> close() async { _autosave?.cancel(); if (ready) { Catalog.i.saveRecipe(photo, r); try { await engine.run('recipe', [r.floats()]); await Catalog.i.writeThumb(photo, engine, aspect: GeoMap(r, engine.w.toDouble(), engine.h.toDouble()).output.aspectRatio); Catalog.i.changed(); } catch (_) {} } _closed = true; engine.close(); }
}
class WidgetsBindingDispose { static void later(ui.Image? i) { if (i != null) Timer(const Duration(milliseconds: 250), i.dispose); } }
