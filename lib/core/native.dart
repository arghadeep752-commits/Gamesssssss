// Talks to the C++ engine from a background isolate, and to Android for files, AI and export.
import 'dart:async';
import 'dart:ffi';
import 'dart:io';
import 'dart:isolate';
import 'dart:typed_data';
import 'dart:ui' as ui;
import 'package:ffi/ffi.dart';
import 'package:flutter/services.dart';

typedef _V = Pointer<Void>;
typedef _F = Pointer<Float>;

DynamicLibrary openEngine() => Platform.isAndroid ? DynamicLibrary.open('libujaas.so') : DynamicLibrary.open(Platform.environment['UJAAS_LIB'] ?? 'libujaas.so');

class _Lib {
  final DynamicLibrary d; _Lib(this.d);
  late final create = d.lookupFunction<_V Function(), _V Function()>('uj_create');
  late final destroy = d.lookupFunction<Void Function(_V), void Function(_V)>('uj_destroy');
  late final loadRgba = d.lookupFunction<Int32 Function(_V, Pointer<Uint8>, Int32, Int32, Int32, Int32), int Function(_V, Pointer<Uint8>, int, int, int, int)>('uj_load_rgba');
  late final loadRaw = d.lookupFunction<Int32 Function(_V, Pointer<Utf8>, Int32), int Function(_V, Pointer<Utf8>, int)>('uj_load_raw');
  late final load16 = d.lookupFunction<Int32 Function(_V, Pointer<Utf8>), int Function(_V, Pointer<Utf8>)>('uj_load_uj16');
  late final size = d.lookupFunction<Void Function(_V, Pointer<Int32>, Pointer<Int32>), void Function(_V, Pointer<Int32>, Pointer<Int32>)>('uj_size');
  late final setRecipe = d.lookupFunction<Int32 Function(_V, _F, Int32), int Function(_V, _F, int)>('uj_set_recipe');
  late final setRetouch = d.lookupFunction<Int32 Function(_V, _F, Int32), int Function(_V, _F, int)>('uj_set_retouch');
  late final setOverlay = d.lookupFunction<Int32 Function(_V, Float, Float, Float), int Function(_V, double, double, double)>('uj_set_overlay');
  late final render = d.lookupFunction<Int32 Function(_V, Int32, Int32, Float, Float, Float, Float, Int32, Int32, Int32, Int32, Float, _V, Int32, Pointer<Uint32>), int Function(_V, int, int, double, double, double, double, int, int, int, int, double, _V, int, Pointer<Uint32>)>('uj_render');
  late final setBitmap = d.lookupFunction<Int32 Function(_V, Int32, Pointer<Uint8>, Int32, Int32, Int32), int Function(_V, int, Pointer<Uint8>, int, int, int)>('uj_set_bitmap');
  late final getBitmap = d.lookupFunction<Int32 Function(_V, Int32, Pointer<Uint8>, Int32, Pointer<Int32>, Pointer<Int32>), int Function(_V, int, Pointer<Uint8>, int, Pointer<Int32>, Pointer<Int32>)>('uj_get_bitmap');
  late final setLut = d.lookupFunction<Int32 Function(_V, Int32, _F, Int32), int Function(_V, int, _F, int)>('uj_set_lut');
  late final setPatch = d.lookupFunction<Int32 Function(_V, Int32, Pointer<Uint8>, Int32, Int32), int Function(_V, int, Pointer<Uint8>, int, int)>('uj_set_patch');
  late final findSource = d.lookupFunction<Int32 Function(_V, Float, _F, Int32, _F), int Function(_V, double, _F, int, _F)>('uj_find_source');
  late final autoTone = d.lookupFunction<Void Function(_V, _F), void Function(_V, _F)>('uj_auto_tone');
  late final autoWb = d.lookupFunction<Void Function(_V, _F), void Function(_V, _F)>('uj_auto_wb');
  late final pick = d.lookupFunction<Void Function(_V, Float, Float, _F), void Function(_V, double, double, _F)>('uj_pick');
  late final upright = d.lookupFunction<Void Function(_V, Int32, _F, Int32, _F), void Function(_V, int, _F, int, _F)>('uj_upright');
  late final fitCrop = d.lookupFunction<Void Function(_V, Float, _F), void Function(_V, double, _F)>('uj_fit_crop');
  late final tiff = d.lookupFunction<Int32 Function(_V, Pointer<Utf8>, Int32, Int32, Float), int Function(_V, Pointer<Utf8>, int, int, double)>('uj_export_tiff');
  late final profileCount = d.lookupFunction<Int32 Function(), int Function()>('uj_profile_count');
  late final profileName = d.lookupFunction<Pointer<Utf8> Function(Int32), Pointer<Utf8> Function(int)>('uj_profile_name');
  late final profileGroup = d.lookupFunction<Pointer<Utf8> Function(Int32), Pointer<Utf8> Function(int)>('uj_profile_group');
  late final hdr = d.lookupFunction<Int32 Function(Pointer<Pointer<Uint8>>, Int32, Int32, Int32, _F, Pointer<Utf8>), int Function(Pointer<Pointer<Uint8>>, int, int, int, _F, Pointer<Utf8>)>('uj_merge_hdr');
  late final pano = d.lookupFunction<Int32 Function(Pointer<Pointer<Uint8>>, Int32, Pointer<Int32>, Pointer<Int32>, Pointer<Int32>, Pointer<Int32>), int Function(Pointer<Pointer<Uint8>>, int, Pointer<Int32>, Pointer<Int32>, Pointer<Int32>, Pointer<Int32>)>('uj_panorama');
  late final panoTake = d.lookupFunction<Void Function(Pointer<Uint8>), void Function(Pointer<Uint8>)>('uj_panorama_take');
}

class Frame { final ui.Image image; final Uint32List hist; final int ms; Frame(this.image, this.hist, this.ms); }

/// One background isolate runs every engine call in order.
class Worker {
  Worker._(); static final Worker i = Worker._();
  SendPort? _to; Future<void>? _start; int _n = 0; final _wait = <int, Completer<dynamic>>{};
  Future<void> start() => _start ??= () async {
    final rp = ReceivePort(), ready = Completer<void>(); await Isolate.spawn(_run, rp.sendPort, debugName: 'engine');
    rp.listen((m) { if (m is SendPort) { _to = m; ready.complete(); return; } final c = _wait.remove(m[0]); if (m[1] == null) { c?.complete(m[2]); } else { c?.completeError(StateError(m[1])); } }); await ready.future;
  }();
  Future<T> call<T>(String cmd, List<dynamic> a) async { await start(); final id = _n++, c = Completer<dynamic>(); _wait[id] = c; _to!.send([id, cmd, a]); return await c.future as T; }

  static final _bufs = <String, (Pointer<Uint8>, int)>{};
  static void _run(SendPort out) {
    final l = _Lib(openEngine()), rp = ReceivePort(); out.send(rp.sendPort);
    rp.listen((m) { final id = m[0]; try { out.send([id, null, _do(l, m[1], m[2])]); } catch (e) { out.send([id, '$e', null]); } });
  }
  static T _floats<T>(List<double> v, T Function(_F, int) f) { final p = malloc<Float>(v.length + 1); p.asTypedList(v.length).setAll(0, v); try { return f(p, v.length); } finally { malloc.free(p); } }
  static List<double> _out(int n, void Function(_F) f) { final p = calloc<Float>(n); try { f(p); return [...p.asTypedList(n)]; } finally { calloc.free(p); } }
  static dynamic _do(_Lib l, String cmd, List<dynamic> a) {
    _V e(int i) => _V.fromAddress(a[i] as int);
    void check(int r, String what) { if (r != 0) throw '$what ($r)'; }
    switch (cmd) {
      case 'create': return l.create().address;
      case 'destroy': l.destroy(e(0)); return null;
      case 'size': return using((r) { final w = r<Int32>(), h = r<Int32>(); l.size(e(0), w, h); return [w.value, h.value]; });
      case 'raw': return using((r) { final f = (a[1] as String).toNativeUtf8(allocator: r); check((a[1] as String).endsWith('.uj16') ? l.load16(e(0), f) : l.loadRaw(e(0), f, a[2]), 'This RAW file could not be read'); return null; });
      case 'rgba': final b = a[1] as Uint8List, p = malloc<Uint8>(b.length); p.asTypedList(b.length).setAll(0, b); try { check(l.loadRgba(e(0), p, a[2], a[3], a[2] * 4, 0), 'load'); } finally { malloc.free(p); } return null;
      case 'recipe': check(_floats(a[1], (p, n) => l.setRecipe(e(0), p, n)), 'recipe'); return null;
      case 'retouch': check(_floats(a[1], (p, n) => l.setRetouch(e(0), p, n)), 'retouch'); return null;
      case 'overlay': l.setOverlay(e(0), a[1], a[2], a[3]); return null;
      case 'render': // engine, recipe?, w, h, rect, flags, mask, slot
        if (a[1] != null) check(_floats(a[1], (p, n) => l.setRecipe(e(0), p, n)), 'recipe');
        final int w = a[2], h = a[3], n = w * h * 4; final List<double> r = a[4]; final slot = a[7] as String; var b = _bufs[slot];
        if (b == null || b.$2 < n) { if (b != null) malloc.free(b.$1); b = (malloc<Uint8>(n), n); _bufs[slot] = b; }
        final hp = calloc<Uint32>(1024), sw = Stopwatch()..start();
        try { check(l.render(e(0), w, h, r[0], r[1], r[2], r[3], a[5], a[6], 8, 0, 0, b.$1.cast(), w * 4, hp), 'render'); return [b.$1.address, Uint32List.fromList(hp.asTypedList(1024)), sw.elapsedMilliseconds]; } finally { calloc.free(hp); }
      case 'setBitmap': final d = a[2] as Uint8List, p = malloc<Uint8>(d.length + 1); p.asTypedList(d.length).setAll(0, d); try { l.setBitmap(e(0), a[1], p, a[3], a[4], a[5]); } finally { malloc.free(p); } return null;
      case 'getBitmap': return using((r) { final w = r<Int32>(), h = r<Int32>(), n = l.getBitmap(e(0), a[1], nullptr, 0, w, h); if (n < 0) return null; final p = r<Uint8>(n); l.getBitmap(e(0), a[1], p, n, w, h); return [w.value, h.value, Uint8List.fromList(p.asTypedList(n))]; });
      case 'setPatch': final d = a[2] as Uint8List, p = malloc<Uint8>(d.length); p.asTypedList(d.length).setAll(0, d); try { l.setPatch(e(0), a[1], p, a[3], a[4]); } finally { malloc.free(p); } return null;
      case 'lut': check(_floats(a[2], (p, _) => l.setLut(e(0), a[1], p, a[3])), 'LUT'); return null;
      case 'source': return _floats(a[2], (p, n) => _out(2, (o) => l.findSource(e(0), a[1], p, n ~/ 2, o)));
      case 'autoTone': return _out(8, (o) => l.autoTone(e(0), o));
      case 'autoWb': return _out(2, (o) => l.autoWb(e(0), o));
      case 'pick': return _out(8, (o) => l.pick(e(0), a[1], a[2], o));
      case 'upright': return _floats(a[2], (p, n) => _out(3, (o) => l.upright(e(0), a[1], p, n ~/ 4, o)));
      case 'fitCrop': return _out(4, (o) => l.fitCrop(e(0), a[1], o));
      case 'tiff': return using((r) { check(l.tiff(e(0), (a[1] as String).toNativeUtf8(allocator: r), a[2], a[3], a[4]), 'TIFF'); return null; });
      case 'profiles': return [for (var i = 0; i < l.profileCount(); i++) [l.profileName(i).toDartString(), l.profileGroup(i).toDartString()]];
      case 'hdr': return using((r) { final n = (a[0] as List).length, im = r<Pointer<Uint8>>(n), ev = r<Float>(n); for (var i = 0; i < n; i++) { final b = File(a[0][i]).readAsBytesSync(); im[i] = r<Uint8>(b.length); im[i].asTypedList(b.length).setAll(0, b); ev[i] = a[3][i]; } check(l.hdr(im, n, a[1], a[2], ev, (a[4] as String).toNativeUtf8(allocator: r)), 'These photos could not be merged'); return null; });
      case 'pano': return using((r) { final n = (a[0] as List).length, im = r<Pointer<Uint8>>(n), w = r<Int32>(n), h = r<Int32>(n), ow = r<Int32>(), oh = r<Int32>(); for (var i = 0; i < n; i++) { final b = File(a[0][i]).readAsBytesSync(); im[i] = r<Uint8>(b.length); im[i].asTypedList(b.length).setAll(0, b); w[i] = a[1][i]; h[i] = a[2][i]; } final z = l.pano(im, n, w, h, ow, oh); if (z <= 0) throw 'no overlap'; final p = r<Uint8>(z); l.panoTake(p); File(a[3]).writeAsBytesSync(p.asTypedList(z)); return [ow.value, oh.value]; });
    }
    throw 'unknown $cmd';
  }
}

/// A loaded photo.
class PhotoEngine {
  final int ptr; int w = 0, h = 0; bool _open = true; PhotoEngine._(this.ptr);
  static Future<PhotoEngine> create() async => PhotoEngine._(await Worker.i.call<int>('create', const []));
  Future<void> load(String path, {required bool raw, int maxPixels = 50000000}) async {
    if (raw || path.endsWith('.uj16')) { await Worker.i.call('raw', [ptr, path, 0]); } else { await Native.call('load', {'ptr': ptr, 'path': path, 'max': maxPixels}); }
    await refreshSize();
  }
  Future<void> refreshSize() async { final s = await Worker.i.call<List>('size', [ptr]); w = s[0]; h = s[1]; }
  Future<Frame> render(int w, int h, {Float32List? recipe, List<double> rect = const [0, 0, 1, 1], int flags = 0, int mask = -1, String slot = 'main'}) async {
    final r = await Worker.i.call<List>('render', [ptr, recipe, w, h, rect, flags, mask, slot]); final bytes = Pointer<Uint8>.fromAddress(r[0]).asTypedList(w * h * 4);
    final buf = await ui.ImmutableBuffer.fromUint8List(bytes), d = ui.ImageDescriptor.raw(buf, width: w, height: h, pixelFormat: ui.PixelFormat.rgba8888), c = await d.instantiateCodec(), f = await c.getNextFrame(); c.dispose(); d.dispose(); buf.dispose(); return Frame(f.image, r[1], r[2]);
  }
  Future<T> run<T>(String cmd, [List<dynamic> a = const []]) => Worker.i.call<T>(cmd, [ptr, ...a]);
  void close() { if (_open) { _open = false; Worker.i.call('destroy', [ptr]); } }
}

class Native {
  static const _ch = MethodChannel('ujaas/native'); static final _progress = <String, void Function(double)>{}; static void Function()? onIncoming;
  static void init() => _ch.setMethodCallHandler((c) async { if (c.method == 'progress') _progress[c.arguments['tag']]?.call((c.arguments['value'] as num).toDouble()); if (c.method == 'incoming') onIncoming?.call(); });
  static Future<T?> call<T>(String m, [Map<String, dynamic>? a]) => _ch.invokeMethod<T>(m, a);
  static Future<T?> tracked<T>(String tag, String m, Map<String, dynamic> a, void Function(double) f) async { _progress[tag] = f; try { return await call<T>(m, a); } finally { _progress.remove(tag); } }
}
String nativeMessage(Object e) => e is PlatformException ? (e.message ?? 'Something went wrong') : e is StateError ? e.message : '$e';
