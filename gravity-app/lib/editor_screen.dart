import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'anim_window.dart';
import 'animator.dart';
import 'build_settings.dart';
import 'code_editor.dart';
import 'console_panel.dart';
import 'core.dart';
import 'dialogs.dart';
import 'forms.dart';
import 'gamekit.dart';
import 'hierarchy.dart';
import 'native.dart';
import 'profiler.dart';
import 'project_panel.dart';
import 'theme.dart';
import 'viewport.dart';
import 'widgets.dart';

final engineViewKey = GlobalKey();

/// Layout sizes and the chosen layout preset, saved between sessions.
class LayoutPrefs {
  double left = 170, right = 250, bottom = 128;
  bool bottomOpen = true;
  String preset = 'default'; // default | tall | wide
  static File get _file => File('${Core.I.filesDir}/editor_layout.json');
  static LayoutPrefs load() {
    final p = LayoutPrefs();
    try {
      final j = jsonDecode(_file.readAsStringSync()) as Map;
      p.left = (j['left'] as num?)?.toDouble() ?? p.left;
      p.right = (j['right'] as num?)?.toDouble() ?? p.right;
      p.bottom = (j['bottom'] as num?)?.toDouble() ?? p.bottom;
      p.bottomOpen = j['bottomOpen'] != false;
      p.preset = '${j['preset'] ?? 'default'}';
    } catch (_) {}
    return p;
  }
  void save() {
    try { _file.writeAsStringSync(jsonEncode({'left': left, 'right': right, 'bottom': bottom, 'bottomOpen': bottomOpen, 'preset': preset})); } catch (_) {}
  }
  void factory() { left = 170; right = 250; bottom = 128; bottomOpen = true; preset = 'default'; }
}

class OpenRequest {
  OpenRequest(this.project, {this.template, this.orientation});
  final String project;
  final String? template;
  final String? orientation;
}

/// The editor window. It stays mounted for the whole app life (the engine WebView lives in it);
/// the Hub is drawn on top of it while no project is open.
class EditorScreen extends StatefulWidget {
  const EditorScreen({super.key, required this.request, required this.onClosed});
  final OpenRequest? request;
  final VoidCallback onClosed;
  @override
  State<EditorScreen> createState() => EditorScreenState();
}

const _tabInfo = <String, (String, IconData)>{
  'hierarchy': ('Hierarchy', Icons.format_list_bulleted),
  'inspector': ('Inspector', Icons.info_outline),
  'project': ('Project', Icons.folder_outlined),
  'gamekit': ('Game Kit', Icons.auto_awesome),
  'console': ('Console', Icons.terminal),
  'animation': ('Animation', Icons.animation),
  'profiler': ('Profiler', Icons.speed),
};

class EditorScreenState extends State<EditorScreen> with WidgetsBindingObserver {
  final lay = LayoutPrefs.load();
  String bottomId = 'project';
  String portraitId = 'hierarchy';
  bool animTab = false, profTab = false; // optional dockable windows
  bool maximized = false;
  bool opening = false;
  String? openError;
  String get projectName => widget.request?.project ?? '';
  late final StreamSubscription sub;

  List<String> get bottomTabs => ['project', 'gamekit', 'console', if (animTab) 'animation', if (profTab) 'profiler'];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    Core.I.onAsk = _ask;
    Core.I.onToast = showToast;
    sub = Core.I.events.stream.listen(_event);
    if (widget.request != null) _open();
  }

  @override
  void didUpdateWidget(EditorScreen old) {
    super.didUpdateWidget(old);
    if (widget.request != null && widget.request != old.request) _open();
  }

  Future<void> _open() async {
    final r = widget.request!;
    setState(() { opening = true; openError = null; maximized = false; animTab = false; profTab = false; bottomId = 'project'; });
    try {
      await Core.I.call('open', {'name': r.project, 'template': r.template, 'orientation': r.orientation});
      Core.I.refreshComponentMenu();
    } catch (e) {
      openError = '$e';
    }
    if (mounted) setState(() => opening = false);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    sub.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.paused) Core.I.send('appPause', {'paused': true});
    if (s == AppLifecycleState.resumed) Core.I.send('appPause', {'paused': false});
  }

  void showTab(String id) => setState(() {
        if (id == 'animation') animTab = true;
        if (id == 'profiler') profTab = true;
        bottomId = id;
        portraitId = id;
        lay.bottomOpen = true;
        if ((id == 'animation' || id == 'profiler') && lay.bottom < 170) lay.bottom = 170;
        if (lay.preset == 'tall' && (id == 'animation' || id == 'profiler')) lay.preset = 'default';
      });

  void closeTab(String id) => setState(() {
        if (id == 'animation') animTab = false;
        if (id == 'profiler') profTab = false;
        if (bottomId == id) bottomId = 'project';
        if (portraitId == id) portraitId = 'hierarchy';
      });

  void _event(Map<String, dynamic> m) {
    if (!mounted || widget.request == null) return;
    switch (m['t']) {
      case 'openScript':
        openCodeEditor(context, '${m['path']}', line: (m['line'] as num?)?.toInt() ?? 0);
        break;
      case 'openAnimator':
        openAnimator(context, '${m['path']}');
        break;
      case 'showConsole':
        showTab('console');
        break;
      case 'reveal':
        showTab('project');
        break;
      case 'back':
        back();
        break;
      case 'cmd': // UI commands (also used by the automated device test)
        switch (m['cmd']) {
          case 'build': exportApk(context, run: m['run'] == true); break;
          case 'buildSettings': openBuild(); break;
          case 'settings': openSettings('${m['page'] ?? 'Player'}'); break;
          case 'lighting': openLighting(); break;
          case 'animator': openAnimatorWindow(); break;
          case 'animation': showTab('animation'); break;
          case 'profiler': showTab('profiler'); break;
          case 'showTab': showTab('${m['tab'] ?? 'project'}'); break;
          case 'undoHistory': openUndoHistory(); break;
          case 'layout': setState(() { lay.preset = '${m['preset'] ?? 'default'}'; lay.save(); }); break;
          case 'close': _closeProject(); break;
        }
        break;
    }
  }

  Future<dynamic> _ask(Map<String, dynamic> a) async {
    final ctx = navKey.currentContext ?? context;
    switch (a['kind']) {
      case 'prompt':
        return promptDialog(ctx, '${a['title']}', value: '${a['value'] ?? ''}', hint: '${a['placeholder'] ?? ''}');
      case 'confirm':
        return confirmDialog(ctx, '${a['title']}', '${a['text']}', ok: '${a['ok'] ?? 'OK'}', danger: a['danger'] == true);
      case 'choose':
        final r = await chooseDialog(ctx, '${a['title']}', '${a['text']}', ((a['buttons'] as List?) ?? const []).map((b) => Map<String, dynamic>.from(b as Map)).toList());
        return r ?? -1;
      case 'pick':
        final r = await pickDialog(ctx, '${a['title']}', ((a['items'] as List?) ?? const []).map(PickItem.from).toList());
        return r ?? -1;
    }
    return null;
  }

  Future<void> back() async {
    final st = Core.I.state.value;
    if (maximized) { setState(() => maximized = false); return; }
    if (st.playing) { Core.I.send('stop'); return; }
    if (st.prefab != null) { Core.I.send('closePrefab'); return; }
    await _closeProject();
  }

  Future<void> _closeProject() async {
    final ok = await Core.I.call('close');
    if (ok == true && mounted) widget.onClosed();
  }

  void openSettings([String page = 'Player']) {
    Core.I.call('form', {'form': 'settings', 'page': page});
    showWin<void>(context, const _FormWindow(form: 'settings', title: 'Project Settings', icon: Icons.settings_outlined, sidebar: true));
  }

  void openLighting() {
    Core.I.call('form', {'form': 'lighting'});
    showWin<void>(context, const _FormWindow(form: 'lighting', title: 'Lighting', icon: Icons.wb_sunny_outlined));
  }

  void openBuild() => showBuildSettings(context, openPlayerSettings: () => openSettings('Player'));

  Future<void> openAnimatorWindow() async {
    final c = Core.I.files.value.where((f) => f.type == 'AnimatorController').toList();
    if (c.isEmpty) { showToast('Create an Animator Controller in the Project window first (Create > Animator Controller).'); return; }
    if (c.length == 1) { openAnimator(context, c.first.path); return; }
    final i = await pickDialog(context, 'Open Animator Controller', c.map((f) => PickItem(f.name, sub: f.parent, icon: 'animator')).toList());
    if (i != null && mounted) openAnimator(context, c[i].path);
  }

  Future<void> openUndoHistory() async {
    final r = await Core.I.call('undoHistory');
    if (!mounted || r is! Map) return;
    final undo = ((r['undo'] as List?) ?? const []).map((x) => '$x').toList();
    final redo = ((r['redo'] as List?) ?? const []).map((x) => '$x').toList();
    await showWin<void>(context, Builder(builder: (ctx) => GWindow(
      title: 'Undo History',
      icon: Icons.history,
      width: 360,
      height: 420,
      padding: EdgeInsets.zero,
      child: ListView(children: [
        // oldest first, like Unity; the current state is highlighted, redo steps are greyed out
        InkWell(onTap: () { Core.I.send('undoTo', {'steps': -undo.length}); Navigator.of(ctx).pop(); }, child: _histRow('Scene opened', false, undo.isEmpty)),
        for (var i = 0; i < undo.length; i++)
          InkWell(onTap: () { Core.I.send('undoTo', {'steps': -(undo.length - 1 - i)}); Navigator.of(ctx).pop(); }, child: _histRow(undo[i], false, i == undo.length - 1)),
        for (var i = redo.length - 1; i >= 0; i--)
          InkWell(onTap: () { Core.I.send('undoTo', {'steps': redo.length - i}); Navigator.of(ctx).pop(); }, child: _histRow(redo[i], true, false)),
      ]),
    )));
  }

  Widget _histRow(String label, bool redo, bool current) => Container(
        height: 26,
        color: current ? G.sel : null,
        padding: const EdgeInsets.symmetric(horizontal: 10),
        alignment: Alignment.centerLeft,
        child: Row(children: [
          Icon(redo ? Icons.redo : Icons.check, size: 13, color: redo ? G.textOff : (current ? G.textHi : G.textDim)),
          const SizedBox(width: 8),
          Expanded(child: Text(label, style: G.t(color: redo ? G.textOff : (current ? G.textHi : G.text)), overflow: TextOverflow.ellipsis)),
        ]),
      );

  /* ------------------------------------------------------------------ menus */
  List<MI> fileMenu() {
    final scenes = Core.I.files.value.where((f) => f.type == 'Scene').toList();
    return [
      MI('New Scene', shortcut: 'Ctrl+N', onTap: () => Core.I.send('newScene')),
      MI('Open Scene...', shortcut: 'Ctrl+O', onTap: () => Core.I.send('openSceneDialog')),
      MI('Open Recent Scene', enabled: scenes.isNotEmpty, children: [for (final f in scenes.take(12)) MI(f.baseName, onTap: () => Core.I.send('openScene', {'path': f.path}))]),
      const MI.sep(),
      MI('Save', shortcut: 'Ctrl+S', onTap: () => Core.I.send('save')),
      MI('Save As...', shortcut: 'Ctrl+Shift+S', onTap: () => Core.I.send('saveAs')),
      MI('Save Project', onTap: () { Core.I.send('save'); showToast('Project saved', 'ok'); }),
      const MI.sep(),
      MI('New Project...', onTap: _closeProject),
      MI('Open Project...', onTap: _closeProject),
      const MI.sep(),
      MI('Build Settings...', shortcut: 'Ctrl+Shift+B', onTap: openBuild),
      MI('Build And Run', shortcut: 'Ctrl+B', onTap: () => exportApk(context, run: true)),
      const MI.sep(),
      MI('Export Project (.zip)', onTap: () async {
        final st = Core.I.state.value;
        await Core.I.call('save');
        final r = await Native.exportProjectZip(Core.I.projectDir(st.project), st.project);
        if (r['ok'] == true) {
          showToast('Saved to ${r['publicPath'] ?? r['path']}', 'ok');
          Native.shareFile('${r['path']}', 'application/zip');
        } else {
          showToast('Export failed: ${r['error']}', 'err');
        }
      }),
      MI('Close Project', onTap: _closeProject),
    ];
  }

  List<MI> editMenu(EditorState st) {
    final has = st.selCount > 0 && !st.playing;
    return [
      MI(st.undo == null ? 'Undo' : 'Undo ${st.undo}', shortcut: 'Ctrl+Z', enabled: st.undo != null && !st.playing, onTap: () => Core.I.send('undo')),
      MI(st.redo == null ? 'Redo' : 'Redo ${st.redo}', shortcut: 'Ctrl+Y', enabled: st.redo != null && !st.playing, onTap: () => Core.I.send('redo')),
      MI('Undo History', shortcut: 'Ctrl+U', onTap: openUndoHistory),
      const MI.sep(),
      MI('Select All', shortcut: 'Ctrl+A', onTap: () => Core.I.send('selectAll')),
      MI('Deselect All', shortcut: 'Shift+D', enabled: st.selCount > 0, onTap: () => Core.I.send('deselectAll')),
      MI('Select Children', shortcut: 'Shift+C', enabled: st.selCount > 0, onTap: () => Core.I.send('selectChildren')),
      MI('Select Prefab Root', shortcut: 'Ctrl+Shift+R', enabled: st.selCount > 0, onTap: () => Core.I.send('selectPrefabRoot')),
      MI('Invert Selection', shortcut: 'Ctrl+I', onTap: () => Core.I.send('invertSelection')),
      MI('Multi-Select Mode', checked: st.multi, onTap: () => Core.I.send('setMulti', {'on': !st.multi})),
      const MI.sep(),
      MI('Cut', shortcut: 'Ctrl+X', enabled: has, onTap: () => Core.I.send('cut', {})),
      MI('Copy', shortcut: 'Ctrl+C', enabled: has, onTap: () => Core.I.send('copy', {})),
      MI('Paste', shortcut: 'Ctrl+V', enabled: st.hasClipboard && !st.playing, onTap: () => Core.I.send('paste', {})),
      MI('Duplicate', shortcut: 'Ctrl+D', enabled: has, onTap: () => Core.I.send('duplicate', {})),
      MI('Rename', shortcut: 'F2', enabled: st.selected != null, onTap: () async {
        final h = Core.I.hier.value; final id = st.selected;
        String name = '';
        void find(List<HNode> ns) { for (final n in ns) { if (n.id == id) name = n.name; find(n.children); } }
        find(h.nodes);
        final v = await promptDialog(context, 'Rename', value: name);
        if (v != null && v.trim().isNotEmpty) Core.I.send('rename', {'sid': id, 'name': v});
      }),
      MI('Delete', shortcut: 'Del', enabled: has, onTap: () => Core.I.send('delete', {})),
      const MI.sep(),
      MI('Frame Selected', shortcut: 'F', enabled: st.selCount > 0, onTap: () => Core.I.send('frame', {})),
      const MI.sep(),
      MI(st.playing ? 'Stop' : 'Play', shortcut: 'Ctrl+P', onTap: () => Core.I.send(st.playing ? 'stop' : 'play')),
      MI('Pause', shortcut: 'Ctrl+Shift+P', enabled: st.playing, onTap: () => Core.I.send('pause', {})),
      MI('Step', shortcut: 'Ctrl+Alt+P', enabled: st.playing, onTap: () => Core.I.send('step')),
      const MI.sep(),
      MI('Project Settings...', onTap: () => openSettings()),
      MI('Preferences...', onTap: () => openSettings('Editor')),
      MI('Clear All PlayerPrefs', onTap: () => Core.I.send('clearPlayerPrefs')),
    ];
  }

  List<MI> assetsMenu(EditorState st) {
    final sel = Core.I.selPath.value;
    final found = sel == null ? const <FileEntry>[] : Core.I.files.value.where((x) => x.path == sel).toList();
    final f = found.isEmpty ? null : found.first;
    return [
      MI('Create', children: assetCreateMenu(context, f == null ? 'Assets' : (f.dir ? f.path : f.parent))),
      MI('Show in Project', enabled: f != null, onTap: () { if (f != null) Core.I.events.add({'t': 'reveal', 'path': f.path}); }),
      MI('Open', enabled: f != null, onTap: () => Core.I.send('openAsset', {'path': sel})),
      MI('Delete', enabled: f != null, onTap: () async {
        if (f != null && await confirmDialog(context, 'Delete selected asset?', '${f.path}\n\nYou cannot undo the delete assets action.', ok: 'Delete', danger: true)) Core.I.send('deleteAssets', {'paths': [f.path]});
      }),
      MI('Rename', enabled: f != null, onTap: () async {
        if (f == null) return;
        final v = await promptDialog(context, 'Rename', value: f.baseName);
        if (v != null && v.trim().isNotEmpty) Core.I.send('renameAsset', {'path': f.path, 'name': v.trim()});
      }),
      MI('Copy Path', enabled: f != null, onTap: () { if (f != null) { Clipboard.setData(ClipboardData(text: f.path)); showToast('Copied ${f.path}'); } }),
      const MI.sep(),
      MI('Import New Asset...', onTap: () => importAssets('Assets')),
      MI('Refresh', shortcut: 'Ctrl+R', onTap: () => Core.I.send('refreshAssets')),
      MI('Reimport', enabled: f != null && !f.dir, onTap: () => Core.I.send('reimport', {'path': sel})),
      MI('Reimport All', onTap: () => Core.I.send('reimportAll')),
      MI('Recompile Scripts', onTap: () => Core.I.send('recompile')),
    ];
  }

  List<MI> gameObjectMenu(EditorState st) {
    final has = st.selCount > 0 && !st.playing;
    return [
      MI('Create Empty', shortcut: 'Ctrl+Shift+N', onTap: () => Core.I.send('create', {'kind': 'Empty'})),
      MI('Create Empty Child', shortcut: 'Alt+Shift+N', enabled: st.selected != null, onTap: () => Core.I.send('create', {'kind': 'Empty', 'parent': st.selected})),
      MI('Create Empty Parent', shortcut: 'Ctrl+Shift+G', enabled: has, onTap: () => Core.I.send('createEmptyParent')),
      ...createMenu(null).skip(1),
      const MI.sep(),
      MI('Center On Children', enabled: has, onTap: () => Core.I.send('centerOnChildren')),
      MI('Make Parent', enabled: st.selCount > 1, onTap: () => Core.I.send('makeParent')),
      MI('Clear Parent', enabled: has, onTap: () => Core.I.send('unparent', {})),
      MI('Set as first sibling', shortcut: 'Ctrl+=', enabled: has, onTap: () => Core.I.send('setSibling', {'where': 'first'})),
      MI('Set as last sibling', shortcut: 'Ctrl+-', enabled: has, onTap: () => Core.I.send('setSibling', {'where': 'last'})),
      MI('Move To View', shortcut: 'Ctrl+Alt+F', enabled: has, onTap: () => Core.I.send('moveToView', {})),
      MI('Align With View', shortcut: 'Ctrl+Shift+F', enabled: has, onTap: () => Core.I.send('alignWithView', {})),
      MI('Align View to Selected', enabled: st.selCount > 0, onTap: () => Core.I.send('alignViewToSelected', {})),
      MI('Toggle Active State', shortcut: 'Alt+Shift+A', enabled: has, onTap: () => Core.I.send('setActive', {})),
    ];
  }

  List<MI> componentMenu(EditorState st) {
    final on = st.selCount > 0;
    return [
      MI('Add...', shortcut: 'Ctrl+Shift+A', enabled: on, onTap: () => addComponentDialog(context)),
      const MI.sep(),
      for (final cat in Core.I.componentMenu)
        MI('${cat['name']}', enabled: on, children: [
          for (final it in ((cat['items'] as List?) ?? const []))
            MI('${(it as Map)['label']}', onTap: () => Core.I.send('addComponent', {'value': '${it['value']}'})),
        ]),
    ];
  }

  List<MI> windowMenu() => [
        MI('Panels', children: [
          MI('Scene', shortcut: 'Ctrl+1', onTap: () => Core.I.send('setMode', {'mode': 'scene'})),
          MI('Game', shortcut: 'Ctrl+2', onTap: () => Core.I.send('setMode', {'mode': 'game'})),
          MI('Inspector', shortcut: 'Ctrl+3', onTap: () => setState(() => portraitId = 'inspector')),
          MI('Hierarchy', shortcut: 'Ctrl+4', onTap: () => setState(() => portraitId = 'hierarchy')),
          MI('Project', shortcut: 'Ctrl+5', onTap: () => showTab('project')),
          MI('Game Kit (No Code)', onTap: () => showTab('gamekit')),
          MI('Console', shortcut: 'Ctrl+Shift+C', onTap: () => showTab('console')),
        ]),
        MI('Animation', children: [
          MI('Animation', shortcut: 'Ctrl+6', onTap: () => showTab('animation')),
          MI('Animator', onTap: openAnimatorWindow),
        ]),
        MI('AI', children: [MI('Navigation', onTap: () => openSettings('Navigation'))]),
        MI('Rendering', children: [MI('Lighting', onTap: openLighting)]),
        MI('Analysis', children: [MI('Profiler', shortcut: 'Ctrl+7', onTap: () => showTab('profiler'))]),
        const MI.sep(),
        MI('Layouts', children: layoutItems()),
      ];

  List<MI> layoutItems() => [
        MI('Default', checked: lay.preset == 'default', onTap: () => setState(() { lay.preset = 'default'; lay.save(); })),
        MI('Tall', checked: lay.preset == 'tall', onTap: () => setState(() { lay.preset = 'tall'; lay.save(); })),
        MI('Wide', checked: lay.preset == 'wide', onTap: () => setState(() { lay.preset = 'wide'; lay.save(); })),
        const MI.sep(),
        MI('Revert Factory Settings...', onTap: () => setState(() { lay.factory(); lay.save(); })),
      ];

  List<MI> layerItems(EditorState st) {
    final mask = st.layerMask;
    bool vis(int i) => mask == -1 || (mask & (1 << i)) != 0;
    void toggle(int i) {
      final cur = mask == -1 ? 0xFFFFFFFF : (mask & 0xFFFFFFFF);
      final nm = cur ^ (1 << i);
      Core.I.send('setLayerMask', {'mask': nm == 0xFFFFFFFF ? -1 : nm});
    }
    return [
      MI('Everything', checked: mask == -1, onTap: () => Core.I.send('setLayerMask', {'mask': -1})),
      MI('Nothing', checked: mask == 0, onTap: () => Core.I.send('setLayerMask', {'mask': 0})),
      const MI.sep(),
      for (final l in st.layers) MI(l.$2, checked: vis(l.$1), onTap: () => toggle(l.$1)),
      const MI.sep(),
      MI('Edit Layers...', onTap: () => openSettings('Tags and Layers')),
    ];
  }

  List<MI> helpMenu() => [
        MI('Scripting Reference', onTap: () => showWin<void>(context, const _ScriptingReference())),
        MI('About Gravity Game Maker', onTap: () => showAbout(context)),
      ];

  List<MI> allMenus(EditorState st) => [
        MI('File', children: fileMenu()),
        MI('Edit', children: editMenu(st)),
        MI('Assets', children: assetsMenu(st)),
        MI('GameObject', children: gameObjectMenu(st)),
        MI('Component', children: componentMenu(st)),
        MI('Window', children: windowMenu()),
        MI('Help', children: helpMenu()),
      ];

  /* ------------------------------------------------------------------ top bar */
  Widget topBar(EditorState st, double width) {
    // Below ~700 dp the menus fold into one button; below ~1100 dp the Layers and Layout
    // drop-downs show icons only, so the full Unity menu bar still fits on a phone.
    final compact = width < 700;
    final iconDrops = width < 1100;
    Widget playBtn(IconData ic, bool on, VoidCallback onTap, String tip) => Tooltip(
          message: tip,
          child: InkWell(
            onTap: onTap,
            child: Container(
              width: 34,
              height: 24,
              margin: const EdgeInsets.symmetric(horizontal: 0.5),
              decoration: BoxDecoration(color: on ? const Color(0xFF3D6FA6) : const Color(0xFF3A3A3A), borderRadius: BorderRadius.circular(3)),
              child: Icon(ic, size: 18, color: on ? Colors.white : G.text),
            ),
          ),
        );
    Widget drop(String label, IconData icon, List<MI> Function() items) => MenuButton(
          items: items,
          tooltip: label,
          child: Container(
            height: 24,
            margin: const EdgeInsets.symmetric(horizontal: 1),
            padding: EdgeInsets.only(left: iconDrops ? 5 : 7, right: 2),
            decoration: BoxDecoration(color: const Color(0xFF3A3A3A), borderRadius: BorderRadius.circular(3)),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              if (iconDrops) Icon(icon, size: 15, color: G.text) else Text(label, style: G.t(size: 11.5)),
              const Icon(Icons.arrow_drop_down, size: 15, color: G.textDim),
            ]),
          ),
        );
    return Container(
      height: 32,
      color: G.bar,
      child: Row(children: [
        const SizedBox(width: 6),
        ClipRRect(borderRadius: BorderRadius.circular(4), child: Image.asset('assets/images/logo_mark.png', width: 20, height: 20)),
        const SizedBox(width: 4),
        if (compact)
          MenuButton(items: () => allMenus(st), child: const SizedBox(width: 34, height: 32, child: Icon(Icons.menu, size: 18, color: G.text)))
        else
          ConstrainedBox(
            constraints: BoxConstraints(maxWidth: math.max<double>(120, width - (iconDrops ? 360 : 470))),
            child: ClipRect(child: MenuBar(children: buildMenuBar(allMenus(st), compact: width < 900))),
          ),
        Expanded(
          child: Center(
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                playBtn(st.playing ? Icons.stop : Icons.play_arrow, st.playing, () => Core.I.send(st.playing ? 'stop' : 'play'), st.playing ? 'Stop' : 'Play'),
                playBtn(Icons.pause, st.paused, () => Core.I.send('pause', {}), 'Pause'),
                playBtn(Icons.skip_next, false, () => Core.I.send('step'), 'Step'),
              ]),
            ),
          ),
        ),
        GIconButton(Icons.undo, tooltip: st.undo == null ? 'Undo' : 'Undo ${st.undo}', width: 26, onTap: st.undo == null || st.playing ? null : () => Core.I.send('undo')),
        GIconButton(Icons.redo, tooltip: st.redo == null ? 'Redo' : 'Redo ${st.redo}', width: 26, onTap: st.redo == null || st.playing ? null : () => Core.I.send('redo')),
        GIconButton(Icons.save_outlined, tooltip: 'Save Scene', width: 26, onTap: () => Core.I.send('save'), color: st.dirty ? G.warn : null),
        const SizedBox(width: 2),
        drop('Layers', Icons.layers_outlined, () => layerItems(st)),
        drop('Layout', Icons.dashboard_outlined, layoutItems),
        const SizedBox(width: 2),
        Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: GButton('Build', icon: Icons.android, height: 24, onTap: openBuild)),
        const SizedBox(width: 6),
      ]),
    );
  }

  Widget statusBar(EditorState st) {
    return AnimatedBuilder(
      animation: Core.I.console,
      builder: (ctx, _) {
        final last = Core.I.console.last;
        final color = last == null ? G.textDim : last.type == 'error' ? G.error : last.type == 'warning' ? G.warn : G.textDim;
        return GestureDetector(
          onTap: () => showTab('console'),
          child: Container(
            height: 20,
            color: G.bar,
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Row(children: [
              if (last != null) Icon(last.type == 'error' ? Icons.error_outline : last.type == 'warning' ? Icons.warning_amber_rounded : Icons.info_outline, size: 13, color: color),
              const SizedBox(width: 5),
              Expanded(child: Text(last == null ? 'Ready' : last.msg.split('\n').first, style: G.t(size: 11, color: color), overflow: TextOverflow.ellipsis, maxLines: 1)),
              if (st.errors > 0) Text('${st.errors} compile error${st.errors > 1 ? 's' : ''}', style: G.t(size: 11, color: G.error)),
              if (st.selCount > 1) Padding(padding: const EdgeInsets.only(left: 10), child: Text('${st.selCount} selected', style: G.t(size: 11, color: G.textDim))),
              const SizedBox(width: 10),
              Text('${st.project}  •  ${st.prefab != null ? 'Prefab ${st.prefab}' : '${st.scene}${st.dirty ? '*' : ''}'}  •  Android', style: G.t(size: 11, color: G.textDim)),
            ]),
          ),
        );
      },
    );
  }

  /* ------------------------------------------------------------------ panels */
  /// Unity tints the editor panels while in Play mode, as a reminder that edits will be lost.
  Widget tint(Widget child) => ValueListenableBuilder<EditorState>(
        valueListenable: Core.I.state,
        builder: (ctx, st, _) => Stack(children: [
          Positioned.fill(child: child),
          if (st.playing) const Positioned.fill(child: IgnorePointer(child: ColoredBox(color: Color(0x2A2F6FB5)))),
        ]),
      );

  Widget inspectorBody() => Container(
        color: G.panel,
        child: ValueListenableBuilder<List<dynamic>>(
          valueListenable: Core.I.forms['inspector']!,
          builder: (ctx, items, _) => items.isEmpty
              ? Center(child: Text('Select a GameObject or an asset', style: G.t(color: G.textOff)))
              : FormView(form: 'inspector', items: items),
        ),
      );

  Widget inspector() => tint(Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        PanelTabs(tabs: const [('Inspector', Icons.info_outline)], active: 0, onTab: (_) {}),
        Expanded(child: inspectorBody()),
      ]));

  Widget hierarchy() => tint(Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        PanelTabs(tabs: const [('Hierarchy', Icons.format_list_bulleted)], active: 0, onTab: (_) {}),
        const Expanded(child: HierarchyPanel()),
      ]));

  Widget tabBody(String id) {
    switch (id) {
      case 'project': return const ProjectPanel();
      case 'gamekit': return const GameKitPanel();
      case 'console': return ConsolePanel(openScript: (p, l) => openCodeEditor(context, p, line: l));
      case 'animation': return const AnimationPanel();
      case 'profiler': return const ProfilerPanel();
      case 'inspector': return inspectorBody();
      default: return const HierarchyPanel();
    }
  }

  Widget bottomPanel({bool collapsible = true}) {
    final tabs = bottomTabs;
    if (!tabs.contains(bottomId)) bottomId = 'project';
    final active = tabs.indexOf(bottomId);
    final optional = bottomId == 'animation' || bottomId == 'profiler';
    return tint(Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      PanelTabs(
        tabs: [for (final t in tabs) _tabInfo[t]!],
        active: active,
        onTab: (i) => setState(() { if (bottomId == tabs[i] && collapsible) { lay.bottomOpen = !lay.bottomOpen; } else { bottomId = tabs[i]; lay.bottomOpen = true; } lay.save(); }),
        trailing: [
          if (optional) GIconButton(Icons.close, size: 14, height: 22, width: 24, tooltip: 'Close Tab', onTap: () => closeTab(bottomId)),
          if (collapsible) GIconButton(lay.bottomOpen ? Icons.expand_more : Icons.expand_less, size: 16, height: 22, onTap: () => setState(() { lay.bottomOpen = !lay.bottomOpen; lay.save(); })),
        ],
      ),
      if (lay.bottomOpen || !collapsible) Expanded(child: IndexedStack(index: active, children: [for (final t in tabs) KeyedSubtree(key: ValueKey('tab-$t'), child: tabBody(t))])),
    ]));
  }

  Widget viewport() => ViewportPanel(key: engineViewKey, onLighting: openLighting, maximized: maximized, onDoubleTapTab: () => setState(() => maximized = !maximized));

  Widget landscape(BoxConstraints bc) {
    final w = bc.maxWidth;
    final right = lay.right.clamp(200.0, math.max<double>(200.0, w * 0.45));
    final left = lay.left.clamp(130.0, math.max<double>(130.0, w * 0.35));
    final availH = bc.maxHeight - 52;
    final bottom = lay.bottomOpen ? lay.bottom.clamp(80.0, math.max<double>(80.0, availH * 0.75)) : 24.0;
    final leftSplit = Splitter(vertical: true, onDrag: (dx) => setState(() => lay.left = (lay.left + dx).clamp(130.0, w * 0.4)), onEnd: lay.save);
    final rightSplit = Splitter(vertical: true, onDrag: (dx) => setState(() => lay.right = (lay.right - dx).clamp(200.0, w * 0.45)), onEnd: lay.save);
    final bottomSplit = Splitter(vertical: false, onDrag: (dy) => setState(() => lay.bottom = (lay.bottom - dy).clamp(80.0, availH * 0.75)), onEnd: lay.save);
    switch (lay.preset) {
      case 'tall': // Scene full height; Hierarchy over Project/Console on the left
        return Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          SizedBox(width: left, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Expanded(child: hierarchy()),
            bottomSplit,
            SizedBox(height: lay.bottomOpen ? bottom : 24.0, child: bottomPanel()),
          ])),
          leftSplit,
          Expanded(child: viewport()),
          rightSplit,
          SizedBox(width: right, child: inspector()),
        ]);
      case 'wide': // the bottom panel spans the whole width
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Expanded(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            SizedBox(width: left, child: hierarchy()),
            leftSplit,
            Expanded(child: viewport()),
            rightSplit,
            SizedBox(width: right, child: inspector()),
          ])),
          if (lay.bottomOpen) bottomSplit,
          SizedBox(height: bottom, child: bottomPanel()),
        ]);
      default:
        return Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Expanded(
                child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  SizedBox(width: left, child: hierarchy()),
                  leftSplit,
                  Expanded(child: viewport()),
                ]),
              ),
              if (lay.bottomOpen) bottomSplit,
              SizedBox(height: bottom, child: bottomPanel()),
            ]),
          ),
          rightSplit,
          SizedBox(width: right, child: inspector()),
        ]);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Material(
      child: Scaffold(
        backgroundColor: G.border,
        resizeToAvoidBottomInset: true,
        body: ValueListenableBuilder<EditorState>(
          valueListenable: Core.I.state,
          builder: (ctx, st, _) => LayoutBuilder(builder: (ctx, bc) {
            final portrait = bc.maxHeight > bc.maxWidth;
            final maxPlay = st.playing && st.pref('maximizeOnPlay');
            Widget body;
            if (maximized || maxPlay) {
              body = viewport();
            } else if (portrait) {
              final ids = ['hierarchy', 'inspector', 'project', 'console', if (animTab) 'animation', if (profTab) 'profiler'];
              if (!ids.contains(portraitId)) portraitId = 'hierarchy';
              body = Column(children: [
                SizedBox(height: bc.maxHeight * 0.42, child: viewport()),
                Expanded(child: tint(Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  PanelTabs(tabs: [for (final t in ids) _tabInfo[t]!], active: ids.indexOf(portraitId), onTab: (i) => setState(() => portraitId = ids[i])),
                  Expanded(child: IndexedStack(index: ids.indexOf(portraitId), children: [for (final t in ids) KeyedSubtree(key: ValueKey('p-$t'), child: tabBody(t))])),
                ]))),
              ]);
            } else {
              body = landscape(bc);
            }
            return Column(children: [
              topBar(st, bc.maxWidth),
              Expanded(
                child: Stack(children: [
                  Positioned.fill(child: body),
                  if (opening)
                    Positioned.fill(
                      child: Container(
                        color: G.panel,
                        child: Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
                          ClipRRect(borderRadius: BorderRadius.circular(14), child: Image.asset('assets/images/logo.png', width: 72, height: 72)),
                          const SizedBox(height: 14),
                          Text('Opening $projectName…', style: G.t(size: 13, color: G.textHi)),
                          const SizedBox(height: 12),
                          const SizedBox(width: 180, child: LinearProgressIndicator(minHeight: 3)),
                        ])),
                      ),
                    ),
                  if (openError != null)
                    Positioned.fill(child: Container(color: G.panel, padding: const EdgeInsets.all(24), child: Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
                      Text('Could not open the project', style: G.t(size: 14, weight: FontWeight.w600, color: G.error)),
                      const SizedBox(height: 8),
                      Text(openError!, style: G.t()),
                      const SizedBox(height: 12),
                      GButton('Back to Hub', onTap: widget.onClosed),
                    ])))),
                ]),
              ),
              statusBar(st),
            ]);
          }),
        ),
      ),
    );
  }
}

/// A window that shows one of the core's forms (Project Settings, Lighting).
class _FormWindow extends StatelessWidget {
  const _FormWindow({required this.form, required this.title, required this.icon, this.sidebar = false});
  final String form;
  final String title;
  final IconData icon;
  final bool sidebar;
  @override
  Widget build(BuildContext context) {
    return GWindow(
      title: title,
      icon: icon,
      width: 720,
      height: 520,
      padding: EdgeInsets.zero,
      child: ValueListenableBuilder<List<dynamic>>(
        valueListenable: Core.I.forms[form]!,
        builder: (ctx, items, _) {
          Map<String, dynamic>? tabs;
          final rest = <dynamic>[];
          for (final it in items) {
            final m = Map<String, dynamic>.from(it as Map);
            if (sidebar && m['k'] == 'tabs') { tabs = m; } else { rest.add(it); }
          }
          final list = Container(color: G.panel, child: FormView(form: form, items: rest, padding: const EdgeInsets.only(top: 6, bottom: 40)));
          final t = tabs;
          if (t == null) return list;
          final opts = ((t['o'] as List?) ?? const []).map((x) => '$x').toList();
          return Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Container(
              width: 150,
              color: G.list,
              child: ListView(children: [
                for (var i = 0; i < opts.length; i++)
                  InkWell(
                    onTap: () => act(form, '${t['id']}', 'set', i),
                    child: Container(height: 28, color: t['v'] == i ? G.sel : null, padding: const EdgeInsets.symmetric(horizontal: 10), alignment: Alignment.centerLeft, child: Text(opts[i], style: G.t(color: t['v'] == i ? G.textHi : G.text))),
                  ),
              ]),
            ),
            const VerticalDivider(width: 1, color: G.border),
            Expanded(child: list),
          ]);
        },
      ),
    );
  }
}

class _ScriptingReference extends StatelessWidget {
  const _ScriptingReference();
  static const text = '''C# scripting uses the familiar UnityEngine API, so tutorials and scripts written for Unity mostly work as they are.

Language: classes, structs, enums, interfaces, properties, generic calls (GetComponent<T>()), lambdas, events/Action/Func, coroutines (IEnumerator + yield return), out/ref, LINQ basics, string interpolation, switch, try/catch.

MonoBehaviour messages: Awake, OnEnable, Start, FixedUpdate, Update, LateUpdate, OnDisable, OnDestroy, OnTriggerEnter/Stay/Exit (+2D), OnCollisionEnter/Stay/Exit (+2D), OnControllerColliderHit, OnApplicationPause, OnApplicationQuit, OnPointerDown/Up/Click/Enter/Exit, OnBeginDrag/OnDrag/OnEndDrag.

API: GameObject, Transform, Vector2/3/4, Quaternion, Mathf, Random, Color, Time, Input (keys, axes, touches, mouse, acceleration), Debug, Physics/Physics2D (Raycast, OverlapSphere...), Rigidbody, Rigidbody2D, Colliders, CharacterController, Camera, Light, AudioSource, Material, Renderer, SpriteRenderer, LineRenderer, TrailRenderer, ParticleSystem, Animator, Animation, NavMeshAgent (simplified), PlayerPrefs, Application, Screen, Resources.Load, JsonUtility, SceneManager, WaitForSeconds/WaitUntil, Invoke/InvokeRepeating.

UI: Canvas (+Canvas Scaler), RectTransform, Text, TextMeshProUGUI, Image, RawImage, Button, Slider, Toggle, InputField, CanvasGroup, Joystick (mobile), EventSystem.

Not available yet: custom shaders / Shader Graph, Terrain, NavMesh baking, Timeline, networking, native plugins.''';
  @override
  Widget build(BuildContext context) => GWindow(title: 'Scripting Reference', width: 640, height: 420, actions: [GButton('OK', primary: true, onTap: () => Navigator.of(context).pop())], child: SingleChildScrollView(child: SelectableText(text, style: G.t(size: 12.5))));
}

Future<void> showAbout(BuildContext context) async {
  final v = await Native.appVersion();
  if (!context.mounted) return;
  await showWin<void>(context, GWindow(title: 'About Gravity Game Maker', width: 420, actions: [GButton('OK', primary: true, onTap: () => Navigator.of(context).pop())], child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
    Row(children: [
      ClipRRect(borderRadius: BorderRadius.circular(10), child: Image.asset('assets/images/logo.png', width: 52, height: 52)),
      const SizedBox(width: 12),
      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Gravity Game Maker', style: G.t(size: 15, weight: FontWeight.w600, color: G.textHi)),
        Text('Version $v', style: G.t(color: G.textDim)),
      ]),
    ]),
    const SizedBox(height: 12),
    Text('A complete game engine and editor for Android phones: scenes, prefabs, physics, UI, animation, C# scripting and APK export, all on your phone.\n\nIndependent product, not affiliated with Unity Technologies. Rendering: three.js (MIT). Physics: cannon-es (MIT). Fonts: Inter, JetBrains Mono (OFL).', style: G.t(size: 12)),
  ])));
}
