import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

import 'native.dart';
import 'server.dart';

/// Editor state pushed by the core ("state" message).
class EditorState {
  EditorState([Map<String, dynamic>? j]) : j = j ?? const {};
  final Map<String, dynamic> j;
  bool get playing => j['playing'] == true;
  bool get paused => j['paused'] == true;
  bool get dirty => j['dirty'] == true;
  bool get is2D => j['is2D'] == true;
  String get mode => (j['mode'] as String?) ?? 'scene';
  String get tool => (j['tool'] as String?) ?? 'move';
  String get space => (j['space'] as String?) ?? 'local';
  String get scene => (j['scene'] as String?) ?? '';
  String? get scenePath => j['scenePath'] as String?;
  String? get prefab => j['prefab'] as String?;
  String? get undo => j['undo'] as String?;
  String? get redo => j['redo'] as String?;
  String get project => (j['project'] as String?) ?? '';
  int get errors => (j['errors'] as num?)?.toInt() ?? 0;
  bool get hasClipboard => j['hasClipboard'] == true;
  String? get selected => j['selected'] as String?;
  int get selCount => (j['selCount'] as num?)?.toInt() ?? 0;
  bool get multi => j['multi'] == true;
  int get layerMask => (j['layerMask'] as num?)?.toInt() ?? -1;
  int get hiddenCount => (j['hidden'] as num?)?.toInt() ?? 0;
  /// named layers as (index, name)
  List<(int, String)> get layers => ((j['layers'] as List?) ?? const []).map((x) {
        final l = x as List;
        return ((l[0] as num).toInt(), '${l[1]}');
      }).toList();
  String prefStr(String k, String def) => prefs[k] is String ? prefs[k] as String : def;
  double prefNum(String k, double def) => prefs[k] is num ? (prefs[k] as num).toDouble() : def;
  Map<String, dynamic> get snapInc => Map<String, dynamic>.from((prefs['snapInc'] as Map?) ?? const {'move': 0.25, 'rotate': 15, 'scale': 0.1});
  Map<String, dynamic> get prefs => Map<String, dynamic>.from((j['prefs'] as Map?) ?? const {});
  Map<String, dynamic> get settings => Map<String, dynamic>.from((j['settings'] as Map?) ?? const {});
  bool pref(String k, [bool def = false]) => prefs[k] is bool ? prefs[k] as bool : def;
}

class HNode {
  HNode(this.id, this.name, this.active, this.activeSelf, this.prefab, this.children, {this.hidden = false, this.unpickable = false, this.part = false, this.model = false});
  final String id;
  final String name;
  final bool active;
  final bool activeSelf;
  final bool prefab;
  final bool hidden; // scene visibility (eye)
  final bool unpickable; // scene picking (hand)
  final bool part; // a node (bone/mesh) inside an imported model
  final bool model; // an imported model (its nodes are children)
  final List<HNode> children;
  static HNode from(Map<String, dynamic> j) => HNode('${j['i']}', '${j['n']}', j['a'] == true, j['s'] == true, j['p'] == true,
      ((j['c'] as List?) ?? const []).map((c) => HNode.from(Map<String, dynamic>.from(c as Map))).toList(), hidden: j['h'] == true, unpickable: j['u'] == true, part: j['g'] == true, model: j['m'] == true);
}

/// Something dragged between panels: an asset from the Project window or GameObjects from the Hierarchy.
class DragPayload {
  DragPayload.asset(this.path, this.type, this.name) : kind = 'asset', sid = null, sids = const [];
  DragPayload.go(String id, this.name, {this.sids = const []}) : kind = 'go', sid = id, path = null, type = 'GameObject';
  DragPayload.kit(String id, this.name) : kind = 'kit', sid = null, sids = const [], path = null, type = 'Kit', kitId = id;
  final String kind;
  String? kitId;
  final String? path;
  final String? sid;
  final List<String> sids;
  final String type;
  final String name;
  bool get isAsset => kind == 'asset';
  Map<String, dynamic> toJson() => {'kind': kind, if (path != null) 'path': path, if (sid != null) 'sid': sid, if (sids.isNotEmpty) 'sids': sids, 'type': type, if (kitId != null) 'id': kitId};
}

class HierData {
  HierData(this.title, this.prefab, this.dirty, this.nodes);
  final String title;
  final bool prefab;
  final bool dirty;
  final List<HNode> nodes;
}

class FileEntry {
  FileEntry(this.path, this.type, this.guid, this.dir, this.icon);
  final String path;
  final String type;
  final String guid;
  final bool dir;
  final String icon;
  String get name => path.split('/').last;
  String get parent => path.contains('/') ? path.substring(0, path.lastIndexOf('/')) : '';
  String get baseName {
    if (dir) return name;
    final d = name.lastIndexOf('.');
    return d > 0 ? name.substring(0, d) : name;
  }
}

class LogEntry {
  LogEntry(this.type, this.msg, this.stack, this.file, this.line, this.compile, this.time);
  final String type;
  final String msg;
  final String stack;
  final String? file;
  final int line;
  final bool compile;
  final int time;
  static LogEntry from(Map<String, dynamic> j) => LogEntry('${j['type'] ?? 'log'}', '${j['msg'] ?? ''}', '${j['stack'] ?? ''}', j['file'] as String?,
      (j['line'] as num?)?.toInt() ?? 0, j['compile'] == true, (j['time'] as num?)?.toInt() ?? DateTime.now().millisecondsSinceEpoch);
}

class ConsoleModel extends ChangeNotifier {
  final List<LogEntry> entries = [];
  int get errors => entries.where((e) => e.type == 'error').length;
  int get warnings => entries.where((e) => e.type == 'warning').length;
  int get logs => entries.where((e) => e.type != 'error' && e.type != 'warning').length;
  LogEntry? get last => entries.isEmpty ? null : entries.last;
  void add(Iterable<LogEntry> list) {
    entries.addAll(list);
    if (entries.length > 2000) entries.removeRange(0, entries.length - 1600);
    notifyListeners();
  }
  void clear({bool keepCompile = true}) {
    entries.removeWhere((e) => !keepCompile || !e.compile);
    notifyListeners();
  }
  void setCompile(List<LogEntry> list) {
    entries.removeWhere((e) => e.compile);
    entries.insertAll(0, list);
    notifyListeners();
  }
}

/// Owns the WebView with the editor core and the local server, and turns the core's messages into
/// listenable models for the panels.
class Core {
  Core._();
  static final Core I = Core._();

  late String filesDir;
  late LocalServer server;
  WebViewController? web;
  bool started = false;
  final ready = Completer<void>();

  final state = ValueNotifier<EditorState>(EditorState());
  final hier = ValueNotifier<HierData>(HierData('', false, false, const []));
  final selSid = ValueNotifier<String?>(null);
  final selSids = ValueNotifier<List<String>>(const []);
  final anim = ValueNotifier<Map<String, dynamic>?>(null); // Animation window state
  final animTime = ValueNotifier<double>(0);
  List<Map<String, dynamic>> componentMenu = const []; // Component menu categories (refreshed after compiles)
  final selPath = ValueNotifier<String?>(null);
  final files = ValueNotifier<List<FileEntry>>(const []);
  final console = ConsoleModel();
  final forms = <String, ValueNotifier<List<dynamic>>>{
    'inspector': ValueNotifier<List<dynamic>>(const []),
    'settings': ValueNotifier<List<dynamic>>(const []),
    'lighting': ValueNotifier<List<dynamic>>(const []),
  };
  final events = StreamController<Map<String, dynamic>>.broadcast();
  final busy = ValueNotifier<String?>(null);

  /// Shows a dialog the core asked for (prompt/confirm/choose/pick/anchors) and returns the answer.
  Future<dynamic> Function(Map<String, dynamic> ask)? onAsk;
  void Function(String msg, String kind)? onToast;

  int _seq = 1;
  final _pending = <int, Completer<dynamic>>{};

  Future<void> start() async {
    if (started) return;
    started = true;
    filesDir = await Native.filesDir();
    final version = await Native.appVersion();
    final webRoot = '$filesDir/web';
    await Native.extractWeb(webRoot, version);
    await Directory('$filesDir/projects').create(recursive: true);
    server = LocalServer(webRoot, filesDir);
    await server.start();
    final c = WebViewController();
    web = c;
    await c.setJavaScriptMode(JavaScriptMode.unrestricted);
    await c.setBackgroundColor(const Color(0xFF303030));
    await c.addJavaScriptChannel('GravityHost', onMessageReceived: (JavaScriptMessage m) => _onMessage(m.message));
    try {
      await c.setOnConsoleMessage((JavaScriptConsoleMessage m) {
        if (m.level == JavaScriptLogLevel.error) debugPrint('[web] ${m.message}');
      });
    } catch (_) {}
    final p = c.platform;
    if (p is AndroidWebViewController) {
      await AndroidWebViewController.enableDebugging(true);
      await p.setMediaPlaybackRequiresUserGesture(false);
    }
    await c.loadRequest(Uri.parse('${server.origin}/core/viewport.html'));
  }

  /// Sends a command to the editor core and returns its result.
  Future<dynamic> call(String cmd, [Map<String, dynamic>? args]) async {
    await ready.future;
    final id = _seq++;
    final done = Completer<dynamic>();
    _pending[id] = done;
    await web!.runJavaScript('window.gravity.call($id, ${jsonEncode(cmd)}, ${jsonEncode(args ?? const {})})');
    return done.future;
  }

  /// Fire-and-forget command.
  void send(String cmd, [Map<String, dynamic>? args]) {
    call(cmd, args).catchError((Object e) {
      onToast?.call('$e', 'err');
      return null;
    });
  }

  Future<void> formAction(String form, String id, String op, [Object? value]) async {
    await call('formAction', {'form': form, 'id': id, 'op': op, 'value': value});
  }

  void _answer(int id, Object? value) {
    web?.runJavaScript('window.gravity.answer($id, ${jsonEncode(value)})');
  }

  void _onMessage(String raw) {
    Map<String, dynamic> m;
    try {
      m = Map<String, dynamic>.from(jsonDecode(raw) as Map);
    } catch (_) {
      return;
    }
    switch (m['t']) {
      case 'ready':
        if (!ready.isCompleted) ready.complete();
        break;
      case 'reply':
        final c = _pending.remove((m['id'] as num).toInt());
        if (c == null) break;
        if (m['ok'] == true) {
          c.complete(m['value']);
        } else {
          c.completeError(m['error'] ?? 'error');
        }
        break;
      case 'state':
        state.value = EditorState(m);
        break;
      case 'hier':
        hier.value = HierData('${m['title'] ?? ''}', m['prefab'] == true, m['dirty'] == true,
            ((m['nodes'] as List?) ?? const []).map((n) => HNode.from(Map<String, dynamic>.from(n as Map))).toList());
        break;
      case 'sel':
        selSid.value = m['sid'] as String?;
        selSids.value = ((m['sids'] as List?) ?? const []).map((x) => '$x').toList();
        selPath.value = m['path'] as String?;
        break;
      case 'anim':
        anim.value = m;
        animTime.value = (m['time'] as num?)?.toDouble() ?? 0;
        break;
      case 'animTime':
        animTime.value = (m['time'] as num?)?.toDouble() ?? 0;
        break;
      case 'form':
        final f = forms[m['name']];
        if (f != null) f.value = (m['items'] as List?) ?? const [];
        break;
      case 'files':
        files.value = ((m['files'] as List?) ?? const []).map((x) {
          final j = Map<String, dynamic>.from(x as Map);
          return FileEntry('${j['p']}', '${j['t']}', '${j['g']}', j['d'] == true, '${j['i']}');
        }).toList();
        break;
      case 'log':
        console.add(((m['entries'] as List?) ?? const []).map((e) => LogEntry.from(Map<String, dynamic>.from(e as Map))));
        break;
      case 'logClear':
        console.clear(keepCompile: m['keepCompile'] == true);
        break;
      case 'compiled':
        console.setCompile(((m['entries'] as List?) ?? const []).map((e) => LogEntry.from(Map<String, dynamic>.from(e as Map))).toList());
        refreshComponentMenu();
        break;
      case 'busy':
        busy.value = m['msg'] == null ? null : '${m['msg']}';
        break;
      case 'toast':
        onToast?.call('${m['msg']}', '${m['kind'] ?? ''}');
        break;
      case 'ask':
        final id = (m['id'] as num).toInt();
        final handler = onAsk;
        if (handler == null) {
          _answer(id, null);
        } else {
          handler(m).then((v) => _answer(id, v)).catchError((Object _) => _answer(id, null));
        }
        break;
      case 'native':
        if (m['op'] == 'openUrl') Native.openUrl('${m['url']}');
        if (m['op'] == 'vibrate') Native.vibrate((m['ms'] as num?)?.toInt() ?? 200);
        break;
      default:
        events.add(m);
    }
  }

  Future<void> refreshComponentMenu() async {
    try {
      final r = await call('addComponentList');
      if (r is List) componentMenu = r.map((x) => Map<String, dynamic>.from(x as Map)).toList();
    } catch (_) {}
  }

  // Projects live in <files>/projects/<name>; the hub reads them directly.
  String projectDir(String name) => '$filesDir/projects/$name';
}
