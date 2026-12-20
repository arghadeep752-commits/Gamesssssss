import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

/// Tiny HTTP server on 127.0.0.1 used by the editor WebView:
///  - static files (engine, editor core, player) from the extracted web folder
///  - GET/PUT /files/<path> and POST /api/fs for the projects in app storage
/// The same API is implemented by ci/dev_server.mjs for tests.
class LocalServer {
  LocalServer(this.webRoot, this.dataRoot);
  final String webRoot;
  final String dataRoot;
  HttpServer? _server;
  int get port => _server?.port ?? 0;
  String get origin => 'http://127.0.0.1:$port';

  Future<void> start() async {
    if (_server != null) return;
    final s = await HttpServer.bind(InternetAddress.loopbackIPv4, 0, shared: false);
    s.autoCompress = false;
    _server = s;
    s.listen((req) {
      _handle(req).catchError((Object e) {
        try {
          req.response.statusCode = 500;
          req.response.write('$e');
          req.response.close();
        } catch (_) {}
      });
    });
  }

  static const _mime = <String, String>{
    'html': 'text/html; charset=utf-8', 'js': 'text/javascript; charset=utf-8', 'mjs': 'text/javascript; charset=utf-8',
    'css': 'text/css; charset=utf-8', 'json': 'application/json; charset=utf-8', 'unity': 'application/json; charset=utf-8',
    'prefab': 'application/json; charset=utf-8', 'mat': 'application/json; charset=utf-8', 'controller': 'application/json; charset=utf-8',
    'png': 'image/png', 'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'webp': 'image/webp', 'gif': 'image/gif', 'bmp': 'image/bmp', 'svg': 'image/svg+xml',
    'mp3': 'audio/mpeg', 'wav': 'audio/wav', 'ogg': 'audio/ogg', 'm4a': 'audio/mp4', 'aac': 'audio/aac',
    'glb': 'model/gltf-binary', 'gltf': 'model/gltf+json', 'obj': 'text/plain', 'fbx': 'application/octet-stream',
    'ttf': 'font/ttf', 'otf': 'font/otf', 'woff': 'font/woff', 'woff2': 'font/woff2', 'txt': 'text/plain; charset=utf-8', 'cs': 'text/plain; charset=utf-8',
  };
  static String mimeOf(String path) {
    final dot = path.lastIndexOf('.');
    return dot < 0 ? 'application/octet-stream' : (_mime[path.substring(dot + 1).toLowerCase()] ?? 'application/octet-stream');
  }

  /// Joins [rel] to [root] and refuses anything that leaves the root.
  static String? safe(String root, String rel) {
    final parts = rel.split('/').where((p) => p.isNotEmpty && p != '.').toList();
    if (parts.any((p) => p == '..')) return null;
    return parts.isEmpty ? root : '$root/${parts.join('/')}';
  }

  Future<Uint8List> _body(HttpRequest req) async {
    final b = BytesBuilder(copy: false);
    await for (final chunk in req) {
      b.add(chunk);
    }
    return b.takeBytes();
  }

  Future<void> _send(HttpRequest req, int code, Object? data, {String type = 'application/json; charset=utf-8'}) async {
    final res = req.response;
    res.statusCode = code;
    res.headers.set('Content-Type', type);
    res.headers.set('Cache-Control', 'no-store');
    if (data is List<int>) {
      res.add(data);
    } else if (data is String) {
      res.write(data);
    } else {
      res.write(jsonEncode(data));
    }
    await res.close();
  }

  Future<void> _sendFile(HttpRequest req, File f) async {
    final res = req.response;
    res.statusCode = 200;
    res.headers.set('Content-Type', mimeOf(f.path));
    res.headers.set('Cache-Control', 'no-store');
    res.headers.contentLength = await f.length();
    await res.addStream(f.openRead());
    await res.close();
  }

  Future<void> _handle(HttpRequest req) async {
    final segs = req.uri.pathSegments;
    final path = segs.join('/');
    if (path == 'api/fs' && req.method == 'POST') {
      final j = jsonDecode(utf8.decode(await _body(req))) as Map<String, dynamic>;
      return _send(req, 200, await _fs(j));
    }
    if (segs.isNotEmpty && segs.first == 'files') {
      final rel = segs.skip(1).join('/');
      final full = safe(dataRoot, rel);
      if (full == null) return _send(req, 400, 'bad path', type: 'text/plain');
      if (req.method == 'PUT') {
        final bytes = await _body(req);
        final f = File(full);
        await f.parent.create(recursive: true);
        final tmp = File('$full.tmp~');
        await tmp.writeAsBytes(bytes, flush: true);
        if (await f.exists()) await f.delete();
        await tmp.rename(full);
        return _send(req, 200, true);
      }
      final f = File(full);
      if (!await f.exists()) return _send(req, 404, 'not found', type: 'text/plain');
      return _sendFile(req, f);
    }
    final rel = path.isEmpty ? 'core/viewport.html' : path;
    final full = safe(webRoot, rel);
    if (full == null) return _send(req, 400, 'bad path', type: 'text/plain');
    final f = File(full);
    if (!await f.exists()) return _send(req, 404, 'not found', type: 'text/plain');
    return _sendFile(req, f);
  }

  Future<Object?> _fs(Map<String, dynamic> j) async {
    final op = j['op'] as String? ?? '';
    final p = safe(dataRoot, (j['path'] as String?) ?? '');
    if (p == null) return false;
    switch (op) {
      case 'list':
        final d = Directory(p);
        if (!await d.exists()) return <Object>[];
        final out = <Map<String, Object>>[];
        await for (final e in d.list(followLinks: false)) {
          out.add({'name': e.path.split('/').last, 'dir': e is Directory});
        }
        return out;
      case 'tree':
        final d = Directory(p);
        if (!await d.exists()) return <Object>[];
        final out = <Map<String, Object>>[];
        await for (final e in d.list(recursive: true, followLinks: false)) {
          final rel = e.path.substring(p.length + 1);
          final item = <String, Object>{'path': rel, 'dir': e is Directory};
          if (e is File && rel.endsWith('.meta')) {
            try { item['meta'] = await e.readAsString(); } catch (_) {}
          }
          out.add(item);
        }
        return out;
      case 'delete':
        final t = FileSystemEntity.typeSync(p);
        if (t == FileSystemEntityType.directory) {
          await Directory(p).delete(recursive: true);
        } else if (t == FileSystemEntityType.file) {
          await File(p).delete();
        }
        return true;
      case 'rename':
        final to = safe(dataRoot, (j['to'] as String?) ?? '');
        if (to == null) return false;
        final t = FileSystemEntity.typeSync(p);
        if (t == FileSystemEntityType.notFound) return false;
        await Directory(to).parent.create(recursive: true);
        if (t == FileSystemEntityType.directory) {
          await Directory(p).rename(to);
        } else {
          await File(p).rename(to);
        }
        return true;
      case 'copy':
        final to = safe(dataRoot, (j['to'] as String?) ?? '');
        if (to == null) return false;
        await copyPath(p, to);
        return true;
      case 'mkdirs':
        await Directory(p).create(recursive: true);
        return true;
      case 'exists':
        return FileSystemEntity.typeSync(p) != FileSystemEntityType.notFound;
    }
    return false;
  }

  static Future<void> copyPath(String from, String to) async {
    final t = FileSystemEntity.typeSync(from);
    if (t == FileSystemEntityType.directory) {
      await Directory(to).create(recursive: true);
      await for (final e in Directory(from).list(followLinks: false)) {
        await copyPath(e.path, '$to/${e.path.split('/').last}');
      }
    } else if (t == FileSystemEntityType.file) {
      await File(to).parent.create(recursive: true);
      await File(from).copy(to);
    }
  }
}
