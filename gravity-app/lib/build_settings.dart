import 'package:flutter/material.dart';

import 'core.dart';
import 'dialogs.dart';
import 'native.dart';
import 'theme.dart';
import 'widgets.dart';

const orientations = <(String, String, IconData)>[
  ('Portrait', 'Portrait', Icons.stay_current_portrait),
  ('Landscape', 'Landscape', Icons.stay_current_landscape),
  ('AutoRotation', 'Auto Rotate', Icons.screen_rotation),
];

String orientationGroup(String? o) {
  if (o == null) return 'Landscape';
  if (o.startsWith('Portrait')) return 'Portrait';
  if (o == 'AutoRotation') return 'AutoRotation';
  return 'Landscape';
}

/// File > Build Settings: scenes in build, platform, game orientation and APK export.
Future<void> showBuildSettings(BuildContext context, {required VoidCallback openPlayerSettings}) {
  return showWin<void>(context, _BuildSettings(openPlayerSettings: openPlayerSettings));
}

class _BuildSettings extends StatefulWidget {
  const _BuildSettings({required this.openPlayerSettings});
  final VoidCallback openPlayerSettings;
  @override
  State<_BuildSettings> createState() => _BuildSettingsState();
}

class _BuildSettingsState extends State<_BuildSettings> {
  Map<String, dynamic> s = {};
  List<String> scenes = [];
  bool loading = true;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    final r = await Core.I.call('getSettings');
    if (!mounted) return;
    setState(() {
      s = Map<String, dynamic>.from(r as Map);
      scenes = ((s['scenes'] as List?) ?? const []).map((x) => '$x').toList();
      loading = false;
    });
  }

  Future<void> set(Map<String, dynamic> patch) async {
    final r = await Core.I.call('setSettings', {'settings': patch});
    if (!mounted) return;
    setState(() {
      s = Map<String, dynamic>.from(r as Map);
      scenes = ((s['scenes'] as List?) ?? const []).map((x) => '$x').toList();
    });
  }

  @override
  Widget build(BuildContext context) {
    final orient = orientationGroup(s['orientation'] as String?);
    return GWindow(
      title: 'Build Settings',
      icon: Icons.build_outlined,
      width: 760,
      height: 420,
      padding: EdgeInsets.zero,
      actions: [
        GButton('Player Settings...', onTap: () { Navigator.of(context).pop(); widget.openPlayerSettings(); }),
        GButton('Build', icon: Icons.archive_outlined, onTap: loading ? null : () { Navigator.of(context).pop(); exportApk(navKey.currentContext!, run: false); }),
        GButton('Build And Run', icon: Icons.play_arrow, primary: true, onTap: loading ? null : () { Navigator.of(context).pop(); exportApk(navKey.currentContext!, run: true); }),
      ],
      child: loading
          ? const Center(child: CircularProgressIndicator())
          : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Padding(padding: const EdgeInsets.fromLTRB(10, 8, 10, 4), child: Text('Scenes In Build', style: G.t(weight: FontWeight.w600))),
              Container(
                height: 104,
                margin: const EdgeInsets.symmetric(horizontal: 10),
                decoration: BoxDecoration(color: G.list, border: Border.all(color: G.border)),
                child: scenes.isEmpty
                    ? Center(child: Text('No scenes. Tap "Add Open Scenes".', style: G.t(color: G.textDim)))
                    : ListView(children: [
                        for (var i = 0; i < scenes.length; i++)
                          Container(
                            height: 24,
                            padding: const EdgeInsets.only(left: 6),
                            child: Row(children: [
                              const Icon(Icons.check_box, size: 14, color: G.text),
                              const SizedBox(width: 6),
                              Expanded(child: Text(scenes[i].replaceFirst('Assets/', ''), style: G.t(), overflow: TextOverflow.ellipsis)),
                              GIconButton(Icons.arrow_upward, size: 14, height: 22, onTap: i == 0 ? null : () { final l = List<String>.of(scenes); final t = l[i - 1]; l[i - 1] = l[i]; l[i] = t; set({'scenes': l}); }),
                              GIconButton(Icons.close, size: 14, height: 22, onTap: () { final l = List<String>.of(scenes)..removeAt(i); set({'scenes': l}); }),
                              SizedBox(width: 22, child: Text('$i', style: G.t(color: G.textDim), textAlign: TextAlign.right)),
                              const SizedBox(width: 6),
                            ]),
                          ),
                      ]),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(10, 4, 10, 6),
                child: Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                  GButton('Add Scene...', onTap: () async {
                    final list = await Core.I.call('sceneList');
                    if (!context.mounted || list is! List) return;
                    final names = list.map((x) => '$x').toList();
                    final i = await pickDialog(context, 'Add Scene', names.map((p) => PickItem(p.split('/').last, sub: p, icon: 'scene')).toList());
                    if (i != null && !scenes.contains(names[i])) set({'scenes': [...scenes, names[i]]});
                  }),
                  const SizedBox(width: 6),
                  GButton('Add Open Scenes', onTap: () async {
                    await Core.I.call('save');
                    final p = Core.I.state.value.scenePath;
                    if (p != null && !scenes.contains(p)) set({'scenes': [...scenes, p]});
                  }),
                ]),
              ),
              const Divider(),
              Expanded(
                child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Container(
                    width: 210,
                    color: G.list,
                    child: ListView(children: [
                      Padding(padding: const EdgeInsets.fromLTRB(8, 6, 8, 4), child: Text('Platform', style: G.t(weight: FontWeight.w600))),
                      Container(
                        height: 30,
                        color: G.sel,
                        padding: const EdgeInsets.symmetric(horizontal: 8),
                        child: Row(children: [const Icon(Icons.android, size: 18, color: Color(0xFF9CCC65)), const SizedBox(width: 8), Text('Android', style: G.t(color: G.textHi, weight: FontWeight.w500)), const Spacer(), const Icon(Icons.check, size: 14, color: G.textHi)]),
                      ),
                      for (final p in ['iOS', 'Windows, Mac, Linux', 'Web'])
                        Container(
                          height: 28,
                          padding: const EdgeInsets.symmetric(horizontal: 8),
                          child: Row(children: [const Icon(Icons.devices_other, size: 16, color: G.textOff), const SizedBox(width: 8), Text(p, style: G.t(color: G.textOff)), const Spacer(), Text('soon', style: G.t(size: 10, color: G.textOff))]),
                        ),
                    ]),
                  ),
                  const VerticalDivider(width: 1, color: G.border),
                  Expanded(
                    child: ListView(padding: const EdgeInsets.all(10), children: [
                      Text('Android', style: G.t(size: 14, weight: FontWeight.w600, color: G.textHi)),
                      const SizedBox(height: 8),
                      Text('Game Orientation', style: G.t(weight: FontWeight.w500)),
                      const SizedBox(height: 4),
                      Row(children: [
                        for (final o in orientations)
                          Padding(
                            padding: const EdgeInsets.only(right: 6),
                            child: InkWell(
                              onTap: () => set({'orientation': o.$1}),
                              child: Container(
                                width: 104,
                                height: 58,
                                decoration: BoxDecoration(color: orient == o.$1 ? const Color(0xFF2F4F6E) : G.field, borderRadius: BorderRadius.circular(4), border: Border.all(color: orient == o.$1 ? G.accentHi : G.border, width: orient == o.$1 ? 2 : 1)),
                                child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                                  Icon(o.$3, size: 22, color: orient == o.$1 ? G.textHi : G.textDim),
                                  const SizedBox(height: 3),
                                  Text(o.$2, style: G.t(size: 11.5, color: orient == o.$1 ? G.textHi : G.text)),
                                ]),
                              ),
                            ),
                          ),
                      ]),
                      const SizedBox(height: 10),
                      _kv('Product Name', '${s['productName'] ?? ''}'),
                      _kv('Package Name', '${s['packageName'] ?? ''}'),
                      _kv('Version', '${s['version'] ?? '1.0'} (${s['versionCode'] ?? 1})'),
                      _kv('Output', 'Download/GravityGameMaker/*.apk'),
                      const SizedBox(height: 6),
                      Text('The APK is built and signed on this phone. "Build And Run" installs it right away.', style: G.t(size: 11, color: G.textDim)),
                    ]),
                  ),
                ]),
              ),
            ]),
    );
  }

  Widget _kv(String k, String v) => Padding(padding: const EdgeInsets.symmetric(vertical: 2), child: Row(children: [SizedBox(width: 110, child: Text(k, style: G.t(color: G.textDim))), Expanded(child: Text(v, style: G.t(), overflow: TextOverflow.ellipsis))]));
}

/// Builds the game into an APK on the phone and offers to install or share it.
Future<void> exportApk(BuildContext context, {required bool run}) async {
  final progress = ValueNotifier<(String, int)>(('Preparing…', 2));
  final log = ValueNotifier<List<String>>([]);
  void say(String m, int p) {
    progress.value = (m, p);
    log.value = [...log.value, m];
  }
  Map<String, dynamic>? result;
  String? error;
  final done = ValueNotifier<bool>(false);
  showWin<void>(context, StatefulBuilder(builder: (ctx, _) => ValueListenableBuilder<bool>(
        valueListenable: done,
        builder: (ctx, isDone, __) => GWindow(
          title: 'Build',
          icon: Icons.android,
          width: 460,
          actions: [
            if (isDone && result != null) ...[
              GButton('Share', icon: Icons.share_outlined, onTap: () => Native.shareFile('${result!['path']}', 'application/vnd.android.package-archive')),
              GButton('Install', icon: Icons.install_mobile, primary: true, onTap: () => Native.installApk('${result!['path']}')),
            ],
            GButton(isDone ? 'Close' : 'Hide', onTap: () => Navigator.of(ctx).pop()),
          ],
          child: ValueListenableBuilder<(String, int)>(
            valueListenable: progress,
            builder: (ctx, p, __) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(isDone ? (error == null ? 'Build completed' : 'Build failed') : 'Building Player', style: G.t(weight: FontWeight.w600, color: error != null ? G.error : G.textHi)),
              const SizedBox(height: 6),
              Text(p.$1, style: G.t(size: 11.5, color: G.textDim), maxLines: 3),
              const SizedBox(height: 6),
              ClipRRect(borderRadius: BorderRadius.circular(2), child: LinearProgressIndicator(value: p.$2 / 100, minHeight: 6, color: error != null ? G.error : G.accentHi)),
              const SizedBox(height: 8),
              ValueListenableBuilder<List<String>>(
                valueListenable: log,
                builder: (ctx, l, __) => Container(
                  height: 92,
                  padding: const EdgeInsets.all(6),
                  decoration: BoxDecoration(color: G.list, border: Border.all(color: G.border)),
                  child: SingleChildScrollView(reverse: true, child: Text(l.join('\n'), style: G.m(size: 11))),
                ),
              ),
            ]),
          ),
        ),
      )));
  try {
    say('Compiling scripts…', 5);
    final b = Map<String, dynamic>.from(await Core.I.call('bundle') as Map);
    if (b['ok'] != true) {
      error = 'Fix the script errors first:\n${((b['errors'] as List?) ?? const []).join('\n')}';
      say(error ?? '', 100);
      done.value = true;
      return;
    }
    say('Scenes in build: ${((b['scenes'] as List?) ?? const []).join(', ')}', 10);
    say('Packing ${((b['files'] as List?) ?? const []).length} asset file(s)…', 14);
    final root = Core.I.filesDir;
    Native.onProgress = (m, p) => say(m, p);
    final r = await Native.exportApk({
      'projectDir': '$root/${b['projectDir']}',
      'projectJson': b['projectJson'],
      'files': b['files'],
      'packageName': b['packageName'],
      'label': b['label'],
      'versionName': b['versionName'],
      'versionCode': b['versionCode'],
      'orientation': b['orientation'],
      'icon': b['icon'] == null ? null : '$root/${b['projectDir']}/${b['icon']}',
      'fileName': b['fileName'],
    });
    Native.onProgress = null;
    if (r['ok'] == true) {
      result = r;
      final size = ((r['size'] as num?) ?? 0) / 1048576;
      say('Build completed: ${r['publicPath'] ?? r['path']} (${size.toStringAsFixed(1)} MB)', 100);
      Core.I.send('buildDone', {'ok': true, 'path': r['path'], 'publicPath': r['publicPath']});
      done.value = true;
      if (run) await Native.installApk('${r['path']}');
    } else {
      error = '${r['error'] ?? 'unknown error'}';
      say('Build failed: $error', 100);
      Core.I.send('buildDone', {'ok': false, 'error': error});
      done.value = true;
    }
  } catch (e) {
    error = '$e';
    say('Build failed: $e', 100);
    done.value = true;
  }
}
