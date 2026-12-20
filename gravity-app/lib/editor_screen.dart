import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'animator.dart';
import 'build_settings.dart';
import 'code_editor.dart';
import 'console_panel.dart';
import 'core.dart';
import 'dialogs.dart';
import 'forms.dart';
import 'hierarchy.dart';
import 'native.dart';
import 'project_panel.dart';
import 'theme.dart';
import 'viewport.dart';
import 'widgets.dart';

final engineViewKey = GlobalKey();

/// Layout sizes, saved between sessions.
class LayoutPrefs {
  double left = 190, right = 270, bottom = 132;
  bool bottomOpen = true;
  static File get _file => File('${Core.I.filesDir}/editor_layout.json');
  static LayoutPrefs load() {
    final p = LayoutPrefs();
    try {
      final j = jsonDecode(_file.readAsStringSync()) as Map;
      p.left = (j['left'] as num?)?.toDouble() ?? p.left;
      p.right = (j['right'] as num?)?.toDouble() ?? p.right;
      p.bottom = (j['bottom'] as num?)?.toDouble() ?? p.bottom;
      p.bottomOpen = j['bottomOpen'] != false;
    } catch (_) {}
    return p;
  }
  void save() {
    try { _file.writeAsStringSync(jsonEncode({'left': left, 'right': right, 'bottom': bottom, 'bottomOpen': bottomOpen})); } catch (_) {}
  }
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

class EditorScreenState extends State<EditorScreen> with WidgetsBindingObserver {
  final lay = LayoutPrefs.load();
  int bottomTab = 0; // 0 project, 1 console
  int portraitTab = 0;
  bool maximized = false;
  bool opening = false;
  String? openError;
  String get projectName => widget.request?.project ?? '';
  late final StreamSubscription sub;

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
    setState(() { opening = true; openError = null; maximized = false; });
    try {
      await Core.I.call('open', {'name': r.project, 'template': r.template, 'orientation': r.orientation});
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
        setState(() { bottomTab = 1; lay.bottomOpen = true; portraitTab = 3; });
        break;
      case 'reveal':
        setState(() { bottomTab = 0; lay.bottomOpen = true; portraitTab = 2; });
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

  /* ------------------------------------------------------------------ menus */
  List<MI> fileMenu() => [
        MI('New Scene', shortcut: 'Ctrl+N', onTap: () => Core.I.send('newScene')),
        MI('Open Scene...', shortcut: 'Ctrl+O', onTap: () => Core.I.send('openSceneDialog')),
        const MI.sep(),
        MI('Save', shortcut: 'Ctrl+S', onTap: () => Core.I.send('save')),
        MI('Save As...', onTap: () => Core.I.send('saveAs')),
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

  List<MI> editMenu(EditorState st) => [
        MI(st.undo == null ? 'Undo' : 'Undo ${st.undo}', shortcut: 'Ctrl+Z', enabled: st.undo != null && !st.playing, onTap: () => Core.I.send('undo')),
        MI(st.redo == null ? 'Redo' : 'Redo ${st.redo}', shortcut: 'Ctrl+Y', enabled: st.redo != null && !st.playing, onTap: () => Core.I.send('redo')),
        const MI.sep(),
        MI('Copy', shortcut: 'Ctrl+C', enabled: st.selected != null, onTap: () => Core.I.send('copy', {})),
        MI('Paste', shortcut: 'Ctrl+V', enabled: st.hasClipboard, onTap: () => Core.I.send('paste', {})),
        MI('Duplicate', shortcut: 'Ctrl+D', enabled: st.selected != null, onTap: () => Core.I.send('duplicate', {})),
        MI('Delete', shortcut: 'Del', enabled: st.selected != null, onTap: () => Core.I.send('delete', {})),
        const MI.sep(),
        MI('Frame Selected', shortcut: 'F', enabled: st.selected != null, onTap: () => Core.I.send('frame', {})),
        const MI.sep(),
        MI(st.playing ? 'Stop' : 'Play', shortcut: 'Ctrl+P', onTap: () => Core.I.send(st.playing ? 'stop' : 'play')),
        MI('Pause', shortcut: 'Ctrl+Shift+P', enabled: st.playing, onTap: () => Core.I.send('pause', {})),
        MI('Step', shortcut: 'Ctrl+Alt+P', enabled: st.playing, onTap: () => Core.I.send('step')),
        const MI.sep(),
        MI('Project Settings...', onTap: () => openSettings()),
        MI('Preferences...', onTap: () => openSettings('Editor')),
      ];

  List<MI> assetsMenu() => [
        MI('Create', children: assetCreateMenu(context, 'Assets')),
        MI('Import New Asset...', onTap: () => importAssets('Assets')),
        const MI.sep(),
        MI('Refresh', shortcut: 'Ctrl+R', onTap: () => Core.I.send('refreshAssets')),
        MI('Recompile Scripts', onTap: () => Core.I.send('recompile')),
      ];

  List<MI> gameObjectMenu(EditorState st) => [
        ...createMenu(null),
        const MI.sep(),
        MI('Align With View', enabled: st.selected != null, onTap: () => Core.I.send('alignWithView', {})),
        MI('Move To View', enabled: st.selected != null, onTap: () => Core.I.send('moveToView', {})),
      ];

  List<MI> componentMenu(EditorState st) => [
        MI('Add...', shortcut: 'Ctrl+Shift+A', enabled: st.selected != null, onTap: () => addComponentDialog(context)),
      ];

  List<MI> windowMenu() => [
        MI('General', children: [
          MI('Scene', onTap: () => Core.I.send('setMode', {'mode': 'scene'})),
          MI('Game', onTap: () => Core.I.send('setMode', {'mode': 'game'})),
          MI('Project', onTap: () => setState(() { bottomTab = 0; lay.bottomOpen = true; })),
          MI('Console', onTap: () => setState(() { bottomTab = 1; lay.bottomOpen = true; })),
        ]),
        MI('Rendering', children: [MI('Lighting', onTap: openLighting)]),
        MI('Animation', children: [MI('Animator', onTap: openAnimatorWindow)]),
        const MI.sep(),
        MI('Layouts', children: [
          MI('Default', onTap: () => setState(() { lay.left = 190; lay.right = 270; lay.bottom = 132; lay.bottomOpen = true; lay.save(); })),
          MI('Tall (no bottom panel)', onTap: () => setState(() { lay.bottomOpen = false; lay.save(); })),
          MI('Wide Inspector', onTap: () => setState(() { lay.right = 340; lay.save(); })),
        ]),
      ];

  List<MI> helpMenu() => [
        MI('Scripting Reference', onTap: () => showWin<void>(context, const _ScriptingReference())),
        MI('About Gravity Game Maker', onTap: () => showAbout(context)),
      ];

  List<MI> allMenus(EditorState st) => [
        MI('File', children: fileMenu()),
        MI('Edit', children: editMenu(st)),
        MI('Assets', children: assetsMenu()),
        MI('GameObject', children: gameObjectMenu(st)),
        MI('Component', children: componentMenu(st)),
        MI('Window', children: windowMenu()),
        MI('Help', children: helpMenu()),
      ];

  /* ------------------------------------------------------------------ top bar */
  Widget topBar(EditorState st, double width) {
    final compact = width < 720;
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
    return Container(
      height: 32,
      color: G.bar,
      child: Row(children: [
        const SizedBox(width: 6),
        ClipRRect(borderRadius: BorderRadius.circular(4), child: Image.asset('assets/images/logo.png', width: 20, height: 20)),
        const SizedBox(width: 4),
        if (compact)
          MenuButton(items: () => allMenus(st), child: const SizedBox(width: 34, height: 32, child: Icon(Icons.menu, size: 18, color: G.text)))
        else
          ConstrainedBox(constraints: BoxConstraints(maxWidth: width * 0.6), child: MenuBar(children: buildMenuBar(allMenus(st)))),
        Expanded(
          child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            playBtn(st.playing ? Icons.stop : Icons.play_arrow, st.playing, () => Core.I.send(st.playing ? 'stop' : 'play'), st.playing ? 'Stop' : 'Play'),
            playBtn(Icons.pause, st.paused, () => Core.I.send('pause', {}), 'Pause'),
            playBtn(Icons.skip_next, false, () => Core.I.send('step'), 'Step'),
          ]),
        ),
        GIconButton(Icons.undo, tooltip: st.undo == null ? 'Undo' : 'Undo ${st.undo}', onTap: st.undo == null || st.playing ? null : () => Core.I.send('undo')),
        GIconButton(Icons.redo, tooltip: st.redo == null ? 'Redo' : 'Redo ${st.redo}', onTap: st.redo == null || st.playing ? null : () => Core.I.send('redo')),
        GIconButton(Icons.save_outlined, tooltip: 'Save Scene', onTap: () => Core.I.send('save'), color: st.dirty ? G.warn : null),
        const SizedBox(width: 4),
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
          onTap: () => setState(() { bottomTab = 1; lay.bottomOpen = true; portraitTab = 3; }),
          child: Container(
            height: 20,
            color: G.bar,
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Row(children: [
              if (last != null) Icon(last.type == 'error' ? Icons.error_outline : last.type == 'warning' ? Icons.warning_amber_rounded : Icons.info_outline, size: 13, color: color),
              const SizedBox(width: 5),
              Expanded(child: Text(last == null ? 'Ready' : last.msg.split('\n').first, style: G.t(size: 11, color: color), overflow: TextOverflow.ellipsis, maxLines: 1)),
              if (st.errors > 0) Text('${st.errors} compile error${st.errors > 1 ? 's' : ''}', style: G.t(size: 11, color: G.error)),
              const SizedBox(width: 10),
              Text('${st.project}  •  ${st.prefab != null ? 'Prefab ${st.prefab}' : '${st.scene}${st.dirty ? '*' : ''}'}  •  Android', style: G.t(size: 11, color: G.textDim)),
            ]),
          ),
        );
      },
    );
  }

  /* ------------------------------------------------------------------ panels */
  Widget inspector() => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        PanelTabs(tabs: const [('Inspector', Icons.info_outline)], active: 0, onTab: (_) {}),
        Expanded(
          child: Container(
            color: G.panel,
            child: ValueListenableBuilder<List<dynamic>>(
              valueListenable: Core.I.forms['inspector']!,
              builder: (ctx, items, _) => items.isEmpty
                  ? Center(child: Text('Select a GameObject or an asset', style: G.t(color: G.textOff)))
                  : FormView(form: 'inspector', items: items),
            ),
          ),
        ),
      ]);

  Widget hierarchy() => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        PanelTabs(tabs: const [('Hierarchy', Icons.format_list_bulleted)], active: 0, onTab: (_) {}),
        const Expanded(child: HierarchyPanel()),
      ]);

  Widget bottomPanel() => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        PanelTabs(
          tabs: const [('Project', Icons.folder_outlined), ('Console', Icons.terminal)],
          active: bottomTab,
          onTab: (i) => setState(() { if (bottomTab == i) { lay.bottomOpen = !lay.bottomOpen; } else { bottomTab = i; lay.bottomOpen = true; } lay.save(); }),
          trailing: [GIconButton(lay.bottomOpen ? Icons.expand_more : Icons.expand_less, size: 16, height: 22, onTap: () => setState(() { lay.bottomOpen = !lay.bottomOpen; lay.save(); }))],
        ),
        if (lay.bottomOpen) Expanded(child: IndexedStack(index: bottomTab, children: [const ProjectPanel(), ConsolePanel(openScript: (p, l) => openCodeEditor(context, p, line: l))])),
      ]);

  Widget viewport() => ViewportPanel(key: engineViewKey, onLighting: openLighting, maximized: maximized, onDoubleTapTab: () => setState(() => maximized = !maximized));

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
              body = Column(children: [
                SizedBox(height: bc.maxHeight * 0.42, child: viewport()),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  PanelTabs(tabs: const [('Hierarchy', Icons.format_list_bulleted), ('Inspector', Icons.info_outline), ('Project', Icons.folder_outlined), ('Console', Icons.terminal)], active: portraitTab, onTab: (i) => setState(() => portraitTab = i)),
                  Expanded(child: IndexedStack(index: portraitTab, children: [
                    const HierarchyPanel(),
                    Container(color: G.panel, child: ValueListenableBuilder<List<dynamic>>(valueListenable: Core.I.forms['inspector']!, builder: (ctx, items, _) => FormView(form: 'inspector', items: items))),
                    const ProjectPanel(),
                    ConsolePanel(openScript: (p, l) => openCodeEditor(context, p, line: l)),
                  ])),
                ])),
              ]);
            } else {
              final w = bc.maxWidth;
              final right = lay.right.clamp(200.0, math.max<double>(200.0, w * 0.45));
              final left = lay.left.clamp(130.0, math.max<double>(130.0, w * 0.35));
              final availH = bc.maxHeight - 52;
              final bottom = lay.bottomOpen ? lay.bottom.clamp(80.0, math.max<double>(80.0, availH * 0.7)) : 24.0;
              body = Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Expanded(
                      child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                        SizedBox(width: left, child: hierarchy()),
                        Splitter(vertical: true, onDrag: (dx) => setState(() => lay.left = (lay.left + dx).clamp(130.0, w * 0.35)), onEnd: lay.save),
                        Expanded(child: viewport()),
                      ]),
                    ),
                    if (lay.bottomOpen) Splitter(vertical: false, onDrag: (dy) => setState(() => lay.bottom = (lay.bottom - dy).clamp(80.0, availH * 0.7)), onEnd: lay.save),
                    SizedBox(height: bottom, child: bottomPanel()),
                  ]),
                ),
                Splitter(vertical: true, onDrag: (dx) => setState(() => lay.right = (lay.right - dx).clamp(200.0, w * 0.45)), onEnd: lay.save),
                SizedBox(width: right, child: inspector()),
              ]);
            }
            return Column(children: [
              topBar(st, bc.maxWidth),
              Expanded(
                child: Stack(children: [
                  Positioned.fill(child: body),
                  if (st.playing) const Positioned.fill(child: IgnorePointer(child: ColoredBox(color: Color(0x0F3D6FA6)))),
                  if (opening)
                    Positioned.fill(
                      child: Container(
                        color: G.panel,
                        child: Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
                          Image.asset('assets/images/logo.png', width: 64, height: 64),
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
