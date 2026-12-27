// The photo library on this phone: photos, albums, ratings, versions and presets, saved as plain JSON.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'package:flutter/foundation.dart';
import 'native.dart';
import 'recipe.dart';

enum Flag { none, pick, reject }

class Photo {
  final String id; String path, name; bool raw; int w, h, bytes; DateTime added; DateTime? taken; int rating; Flag flag; bool edited; int thumb;
  String title, caption; List<String> keywords; Map<String, dynamic> exif;
  Photo(this.id, this.path, this.name, {this.raw = false, this.w = 0, this.h = 0, this.bytes = 0, required this.added, this.taken, this.rating = 0, this.flag = Flag.none, this.edited = false, this.thumb = 0, this.title = '', this.caption = '', List<String>? keywords, Map<String, dynamic>? exif}) : keywords = keywords ?? [], exif = exif ?? {};
  DateTime get date => taken ?? added; double get aspect => w > 0 && h > 0 ? w / h : 1.5;
  Map<String, dynamic> toJson() => {'id': id, 'path': path, 'name': name, 'raw': raw, 'w': w, 'h': h, 'bytes': bytes, 'added': added.millisecondsSinceEpoch, 'taken': taken?.millisecondsSinceEpoch, 'rating': rating, 'flag': flag.name, 'edited': edited, 'thumb': thumb, 'title': title, 'caption': caption, 'keywords': keywords, 'exif': exif};
  static Photo fromJson(Map m) => Photo(m['id'], m['path'], m['name'], raw: m['raw'] == true, w: m['w'] ?? 0, h: m['h'] ?? 0, bytes: m['bytes'] ?? 0, added: DateTime.fromMillisecondsSinceEpoch(m['added']), taken: m['taken'] == null ? null : DateTime.fromMillisecondsSinceEpoch(m['taken']), rating: m['rating'] ?? 0, flag: Flag.values.byName(m['flag'] ?? 'none'), edited: m['edited'] == true, thumb: m['thumb'] ?? 0, title: m['title'] ?? '', caption: m['caption'] ?? '', keywords: [...(m['keywords'] as List? ?? []).cast<String>()], exif: Map<String, dynamic>.from(m['exif'] ?? {}));
}
class Album { final String id; String name; List<String> photos; Album(this.id, this.name, this.photos); Map<String, dynamic> toJson() => {'id': id, 'name': name, 'photos': photos}; static Album fromJson(Map m) => Album(m['id'], m['name'], [...(m['photos'] as List).cast<String>()]); }
class Version { String name; DateTime at; Recipe recipe; Version(this.name, this.at, this.recipe); Map<String, dynamic> toJson() => {'n': name, 'at': at.millisecondsSinceEpoch, 'r': recipe.toJson()}; static Version fromJson(Map m) => Version(m['n'], DateTime.fromMillisecondsSinceEpoch(m['at']), Recipe.fromJson(m['r'])); }
class UserPreset { final String id; String name, group; Set<Section> sections; Recipe recipe; UserPreset(this.id, this.name, this.group, this.sections, this.recipe); Map<String, dynamic> toJson() => {'id': id, 'n': name, 'g': group, 's': [for (final s in sections) s.name], 'r': recipe.toJson()}; static UserPreset fromJson(Map m) => UserPreset(m['id'], m['n'], m['g'] ?? 'My presets', {for (final s in m['s']) Section.values.byName(s)}, Recipe.fromJson(m['r'])); }

enum SortBy { newest, oldest, name, rating, recentlyAdded }
class Filter { int rating = 0; Flag? flag; bool? edited, raw; String text = ''; String? camera; bool get on => rating > 0 || flag != null || edited != null || raw != null || text.isNotEmpty || camera != null; }

class Catalog extends ChangeNotifier {
  Catalog._(); static final Catalog i = Catalog._();
  late String root, cache; int ram = 0; String version = ''; final photos = <Photo>[]; final albums = <Album>[]; final presets = <UserPreset>[]; final luts = <Map<String, dynamic>>[]; Map<String, dynamic> settings = {}; bool ready = false;
  final filter = Filter(); SortBy sort = SortBy.newest; Timer? _save; Recipe? clipboard;
  String get photosDir => '$root/photos'; String dirOf(String id) => '$root/edits/$id'; String thumbOf(Photo p) => '$root/thumbs/${p.id}_${p.thumb}.webp';

  Future<void> open([Map? env]) async {
    final e = env ?? await Native.call<Map>('env') ?? {}; root = e['files']; cache = e['cache']; ram = e['ram'] ?? 0; version = e['version'] ?? '';
    for (final d in ['photos', 'edits', 'thumbs', 'luts']) { Directory('$root/$d').createSync(recursive: true); }
    for (final f in ['library.json', 'library.bak']) { final file = File('$root/$f'); if (!file.existsSync()) continue; try { final m = jsonDecode(file.readAsStringSync()); photos..clear()..addAll([for (final p in m['photos']) Photo.fromJson(p)]); albums..clear()..addAll([for (final a in m['albums']) Album.fromJson(a)]); presets..clear()..addAll([for (final p in m['presets']) UserPreset.fromJson(p)]); luts..clear()..addAll([for (final l in m['luts'] ?? []) Map<String, dynamic>.from(l)]); settings = Map<String, dynamic>.from(m['settings'] ?? {}); break; } catch (_) {} }
    ready = true; notifyListeners();
  }
  void changed() { notifyListeners(); _save?.cancel(); _save = Timer(const Duration(milliseconds: 400), flush); }
  void flush() {
    _save?.cancel(); final t = File('$root/library.tmp')..writeAsStringSync(jsonEncode({'photos': photos, 'albums': albums, 'presets': presets, 'luts': luts, 'settings': settings}), flush: true), f = File('$root/library.json'); if (f.existsSync()) f.copySync('$root/library.bak'); t.renameSync(f.path);
  }
  static final _r = math.Random(); static String newId() => DateTime.now().microsecondsSinceEpoch.toRadixString(36) + _r.nextInt(1296).toRadixString(36).padLeft(2, '0');

  Future<List<Photo>> importAll(List<String> uris, {String? album, void Function(int done, int total)? onStep}) async {
    final out = <Photo>[]; for (var k = 0; k < uris.length; k++) { onStep?.call(k, uris.length); final id = newId(); final m = await Native.call<Map>('import', {'uri': uris[k], 'dir': photosDir, 'id': id}); if (m != null) out.add(await _add(id, m)); }
    if (album != null) albums.firstWhere((a) => a.id == album).photos.addAll([for (final p in out) p.id]); changed(); return out;
  }
  Future<Photo> _add(String id, Map m) async {
    DateTime? taken; final d = m['date'] as String?; if (d != null && d.length >= 19) taken = DateTime.tryParse('${d.substring(0, 10).replaceAll(':', '-')}T${d.substring(11, 19)}');
    final p = Photo(id, m['path'], m['name'], raw: m['raw'] == true, w: m['w'] ?? 0, h: m['h'] ?? 0, bytes: m['size'] ?? 0, added: DateTime.now(), taken: taken, exif: {for (final k in ['make', 'model', 'lens', 'focal', 'focal35', 'aperture', 'shutter', 'iso', 'bias', 'lat', 'lon', 'artist', 'copyright']) if (m[k] != null && m[k] != 0) k: m[k]});
    final ok = await Native.call<bool>('quickThumb', {'src': p.path, 'path': thumbOf(p), 'dim': 640}) ?? false; if (!ok || p.w <= 0) { final e = await PhotoEngine.create(); try { await e.load(p.path, raw: p.raw, maxPixels: 4000000); if (p.w <= 0) { p.w = e.w; p.h = e.h; } await writeThumb(p, e); } catch (_) {} finally { e.close(); } } photos.add(p); return p;
  }
  Future<Photo> addFile(String path, String name) async { final id = newId(); final m = await Native.call<Map>('describe', {'path': path, 'name': name}); if (m == null) throw StateError('The new photo could not be read'); final p = await _add(id, m); changed(); return p; }
  Future<void> writeThumb(Photo p, PhotoEngine e, {double aspect = 0}) async { final a = aspect > 0 ? aspect : e.w / e.h, w = a >= 1 ? 640 : (640 * a).round(), h = a >= 1 ? (640 / a).round() : 640; final old = thumbOf(p); p.thumb++; await Native.call('thumb', {'ptr': e.ptr, 'w': math.max(1, w), 'h': math.max(1, h), 'path': thumbOf(p)}); final f = File(old); if (f.existsSync()) f.deleteSync(); }

  Recipe recipeOf(Photo p) { final f = File('${dirOf(p.id)}/edit.json'); if (!f.existsSync()) return Recipe(); try { return Recipe.fromJson(jsonDecode(f.readAsStringSync())); } catch (_) { return Recipe(); } }
  void saveRecipe(Photo p, Recipe r) { final d = Directory(dirOf(p.id))..createSync(recursive: true); final t = File('${d.path}/edit.tmp')..writeAsStringSync(jsonEncode(r.toJson()), flush: true); t.renameSync('${d.path}/edit.json'); p.edited = !r.isDefault; changed(); }
  List<Version> versionsOf(Photo p) { final f = File('${dirOf(p.id)}/versions.json'); try { return f.existsSync() ? [for (final v in jsonDecode(f.readAsStringSync())) Version.fromJson(v)] : []; } catch (_) { return []; } }
  void saveVersions(Photo p, List<Version> v) { Directory(dirOf(p.id)).createSync(recursive: true); File('${dirOf(p.id)}/versions.json').writeAsStringSync(jsonEncode(v)); }

  /// AI masks, depth maps and removal patches are kept next to the edit, compressed.
  void saveBlob(Photo p, String kind, int id, int w, int h, Uint8List d) { Directory(dirOf(p.id)).createSync(recursive: true); final head = ByteData(8)..setInt32(0, w)..setInt32(4, h); File('${dirOf(p.id)}/$kind$id.z').writeAsBytesSync([...head.buffer.asUint8List(), ...zlib.encode(d)]); }
  (int, int, Uint8List)? loadBlob(Photo p, String kind, int id) { final f = File('${dirOf(p.id)}/$kind$id.z'); if (!f.existsSync()) return null; final b = f.readAsBytesSync(), h = ByteData.sublistView(b, 0, 8); return (h.getInt32(0), h.getInt32(4), Uint8List.fromList(zlib.decode(Uint8List.sublistView(b, 8)))); }

  void remove(List<Photo> l) { for (final p in l) { for (final f in [File(p.path), File(thumbOf(p))]) { if (f.existsSync()) f.deleteSync(); } final d = Directory(dirOf(p.id)); if (d.existsSync()) d.deleteSync(recursive: true); photos.remove(p); for (final a in albums) { a.photos.remove(p.id); } } changed(); }
  List<Photo> visible({String? album}) {
    final f = filter, q = f.text.toLowerCase(), a = album == null ? null : albums.firstWhere((x) => x.id == album).photos.toSet();
    final l = [for (final p in photos) if ((a == null || a.contains(p.id)) && p.rating >= f.rating && (f.flag == null || p.flag == f.flag) && (f.edited == null || p.edited == f.edited) && (f.raw == null || p.raw == f.raw) && (f.camera == null || p.exif['model'] == f.camera) && (q.isEmpty || '${p.name} ${p.title} ${p.caption} ${p.keywords.join(' ')} ${p.exif['model'] ?? ''} ${p.exif['lens'] ?? ''}'.toLowerCase().contains(q))) p];
    l.sort((x, y) => switch (sort) { SortBy.newest => y.date.compareTo(x.date), SortBy.oldest => x.date.compareTo(y.date), SortBy.name => x.name.toLowerCase().compareTo(y.name.toLowerCase()), SortBy.rating => y.rating != x.rating ? y.rating - x.rating : y.date.compareTo(x.date), SortBy.recentlyAdded => y.added.compareTo(x.added) }); return l;
  }
}
