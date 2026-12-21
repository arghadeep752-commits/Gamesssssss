import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';

import 'build_settings.dart';
import 'core.dart';
import 'dialogs.dart';
import 'editor_screen.dart';
import 'native.dart';
import 'theme.dart';
import 'widgets.dart';

class ProjectInfo {
  ProjectInfo(this.name, this.settings, this.modified);
  final String name;
  final Map<String, dynamic> settings;
  final int modified;
}

Future<List<ProjectInfo>> listProjects() async {
  final dir = Directory('${Core.I.filesDir}/projects');
  if (!await dir.exists()) return [];
  final out = <ProjectInfo>[];
  await for (final e in dir.list()) {
    if (e is! Directory) continue;
    final f = File('${e.path}/ProjectSettings/ProjectSettings.json');
    if (!await f.exists()) continue;
    Map<String, dynamic> s = {};
    try { s = Map<String, dynamic>.from(jsonDecode(await f.readAsString()) as Map); } catch (_) {}
    out.add(ProjectInfo(e.path.split('/').last, s, (s['lastOpened'] as num?)?.toInt() ?? 0));
  }
  out.sort((a, b) => b.modified.compareTo(a.modified));
  return out;
}

const templates = <(String, String, String, IconData)>[
  ('3d', '3D (Core)', 'An empty 3D scene with a camera and a directional light.', Icons.view_in_ar_outlined),
  ('2d', '2D (Core)', 'An empty 2D scene with an orthographic camera.', Icons.image_outlined),
  ('obby', 'Obby Adventure (No Code)', 'A whole 3D platformer made without any code: Game Kit prefabs, ready-made behaviours and Visual Events. Change everything in the Inspector.', Icons.auto_awesome),
  ('tps', 'Third Person Shooter (Sample)', 'A complete mobile shooter: run, aim and fire while enemies come in waves. C# scripts, animations, NavMesh AI and touch controls included.', Icons.gps_fixed),
];

String _ago(int ms) {
  if (ms <= 0) return '';
  final d = DateTime.now().difference(DateTime.fromMillisecondsSinceEpoch(ms));
  if (d.inMinutes < 1) return 'just now';
  if (d.inHours < 1) return '${d.inMinutes} minutes ago';
  if (d.inDays < 1) return '${d.inHours} hours ago';
  if (d.inDays < 30) return '${d.inDays} days ago';
  final t = DateTime.fromMillisecondsSinceEpoch(ms);
  return '${t.day}/${t.month}/${t.year}';
}

class HubScreen extends StatefulWidget {
  const HubScreen({super.key, required this.onOpen});
  final void Function(OpenRequest r) onOpen;
  @override
  State<HubScreen> createState() => _HubScreenState();
}

class _HubScreenState extends State<HubScreen> {
  List<ProjectInfo>? projects;
  int nav = 0;
  String q = '';

  @override
  void initState() {
    super.initState();
    refresh();
  }

  Future<void> refresh() async {
    final p = await listProjects();
    if (mounted) setState(() => projects = p);
  }

  void open(String name, {String? template, String? orientation}) => widget.onOpen(OpenRequest(name, template: template, orientation: orientation));

  Future<void> newProject() async {
    final r = await showWin<(String, String, String)>(context, const _NewProject());
    if (r != null) open(r.$1, template: r.$2, orientation: r.$3);
  }

  Future<void> importZip() async {
    final r = await Native.importProjectZip('${Core.I.filesDir}/projects');
    if (r['ok'] == true) {
      showToast('Imported ${r['name']}', 'ok');
      refresh();
    } else if (r['error'] != null) {
      showToast('${r['error']}', 'err');
    }
  }

  List<MI> projectMenu(ProjectInfo p) => [
        MI('Open', onTap: () => open(p.name)),
        MI('Rename', onTap: () async {
          final n = await promptDialog(context, 'Rename project', value: p.name);
          final clean = (n ?? '').trim().replaceAll(RegExp(r'[\\/:*?"<>|]'), '');
          if (clean.isEmpty || clean == p.name) return;
          final dest = Directory(Core.I.projectDir(clean));
          if (await dest.exists()) { showToast('A project named "$clean" already exists', 'err'); return; }
          await Directory(Core.I.projectDir(p.name)).rename(dest.path);
          refresh();
        }),
        MI('Export as .zip', onTap: () async {
          final r = await Native.exportProjectZip(Core.I.projectDir(p.name), p.name);
          if (r['ok'] == true) {
            showToast('Saved to ${r['publicPath'] ?? r['path']}', 'ok');
            Native.shareFile('${r['path']}', 'application/zip');
          } else {
            showToast('Export failed: ${r['error']}', 'err');
          }
        }),
        const MI.sep(),
        MI('Remove project', onTap: () async {
          if (await confirmDialog(context, 'Delete project', 'Delete "${p.name}" and all of its files? This cannot be undone.', ok: 'Delete', danger: true)) {
            await Directory(Core.I.projectDir(p.name)).delete(recursive: true);
            refresh();
          }
        }),
      ];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF1E1E1E),
      body: SafeArea(
        child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Container(
            width: 190,
            color: const Color(0xFF171717),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(14, 16, 10, 18),
                child: Row(children: [
                  ClipRRect(borderRadius: BorderRadius.circular(7), child: Image.asset('assets/images/logo_mark.png', width: 30, height: 30)),
                  const SizedBox(width: 10),
                  Expanded(child: Text('Gravity\nGame Maker', style: G.t(size: 13, weight: FontWeight.w600, color: G.textHi, height: 1.15))),
                ]),
              ),
              _nav(0, Icons.view_in_ar_outlined, 'Projects'),
              _nav(1, Icons.school_outlined, 'Learn'),
              const Spacer(),
              _nav(2, Icons.info_outline, 'About'),
              const SizedBox(height: 10),
            ]),
          ),
          Expanded(child: nav == 1 ? _learn() : _projects()),
        ]),
      ),
    );
  }

  Widget _nav(int i, IconData ic, String label) => InkWell(
        onTap: () { if (i == 2) { showAbout(context); } else { setState(() => nav = i); } },
        child: Container(
          height: 38,
          margin: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
          padding: const EdgeInsets.symmetric(horizontal: 10),
          decoration: BoxDecoration(color: nav == i ? const Color(0xFF2D2D2D) : null, borderRadius: BorderRadius.circular(5)),
          child: Row(children: [Icon(ic, size: 18, color: nav == i ? G.textHi : G.textDim), const SizedBox(width: 10), Text(label, style: G.t(size: 13, color: nav == i ? G.textHi : G.text))]),
        ),
      );

  Widget _projects() {
    final list = (projects ?? const <ProjectInfo>[]).where((p) => q.isEmpty || p.name.toLowerCase().contains(q)).toList();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(20, 16, 16, 10),
        child: Row(children: [
          Text('Projects', style: G.t(size: 22, weight: FontWeight.w600, color: G.textHi)),
          const Spacer(),
          GButton('Add', icon: Icons.file_download_outlined, height: 32, onTap: importZip),
          const SizedBox(width: 8),
          GButton('New project', primary: true, height: 32, onTap: newProject),
        ]),
      ),
      Padding(padding: const EdgeInsets.fromLTRB(20, 0, 16, 10), child: SizedBox(width: 280, child: SearchBox(height: 28, onChanged: (v) => setState(() => q = v.trim().toLowerCase())))),
      Container(
        height: 28,
        margin: const EdgeInsets.symmetric(horizontal: 16),
        padding: const EdgeInsets.symmetric(horizontal: 12),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: Color(0xFF333333)))),
        child: Row(children: [
          Expanded(flex: 5, child: Text('NAME', style: G.t(size: 11, color: G.textDim, weight: FontWeight.w600))),
          Expanded(flex: 3, child: Text('MODIFIED', style: G.t(size: 11, color: G.textDim, weight: FontWeight.w600))),
          Expanded(flex: 3, child: Text('ORIENTATION', style: G.t(size: 11, color: G.textDim, weight: FontWeight.w600))),
          const SizedBox(width: 36),
        ]),
      ),
      Expanded(
        child: projects == null
            ? const Center(child: CircularProgressIndicator())
            : list.isEmpty
                ? Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
                    const Icon(Icons.view_in_ar_outlined, size: 48, color: G.textOff),
                    const SizedBox(height: 10),
                    Text(q.isEmpty ? 'No projects yet' : 'No matching projects', style: G.t(size: 14, color: G.text)),
                    const SizedBox(height: 4),
                    if (q.isEmpty) Text('Create one with "New project" — try the Third Person Shooter sample!', style: G.t(color: G.textDim)),
                    const SizedBox(height: 14),
                    if (q.isEmpty) GButton('New project', primary: true, height: 32, onTap: newProject),
                  ]))
                : ListView.builder(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    itemCount: list.length,
                    itemBuilder: (ctx, i) {
                      final p = list[i];
                      return ContextMenuArea(
                        items: () => projectMenu(p),
                        onTap: () => open(p.name),
                        child: Container(
                          height: 52,
                          padding: const EdgeInsets.symmetric(horizontal: 12),
                          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: Color(0xFF2A2A2A)))),
                          child: Row(children: [
                            Expanded(flex: 5, child: Row(children: [
                              Container(width: 34, height: 34, decoration: BoxDecoration(color: const Color(0xFF2C2C2C), borderRadius: BorderRadius.circular(6)), child: Icon(p.settings['template'] == '2d' ? Icons.image_outlined : Icons.view_in_ar_outlined, size: 18, color: G.text)),
                              const SizedBox(width: 10),
                              Expanded(child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
                                Text(p.name, style: G.t(size: 13.5, weight: FontWeight.w500, color: G.textHi), overflow: TextOverflow.ellipsis),
                                Text('projects/${p.name}', style: G.t(size: 11, color: G.textOff), overflow: TextOverflow.ellipsis),
                              ])),
                            ])),
                            Expanded(flex: 3, child: Text(_ago(p.modified), style: G.t(color: G.textDim))),
                            Expanded(flex: 3, child: Row(children: [
                              Icon(orientationGroup(p.settings['orientation'] as String?) == 'Portrait' ? Icons.stay_current_portrait : orientationGroup(p.settings['orientation'] as String?) == 'AutoRotation' ? Icons.screen_rotation : Icons.stay_current_landscape, size: 15, color: G.textDim),
                              const SizedBox(width: 4),
                              Text(orientationGroup(p.settings['orientation'] as String?) == 'AutoRotation' ? 'Auto' : orientationGroup(p.settings['orientation'] as String?), style: G.t(color: G.textDim)),
                            ])),
                            MenuButton(items: () => projectMenu(p), child: const SizedBox(width: 36, height: 36, child: Icon(Icons.more_horiz, size: 18, color: G.textDim))),
                          ]),
                        ),
                      );
                    },
                  ),
      ),
    ]);
  }

  Widget _learn() {
    Widget card(IconData ic, String title, String text) => Container(
          width: 260,
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: const Color(0xFF262626), borderRadius: BorderRadius.circular(8), border: Border.all(color: const Color(0xFF333333))),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(ic, size: 26, color: G.accentHi),
            const SizedBox(height: 8),
            Text(title, style: G.t(size: 13.5, weight: FontWeight.w600, color: G.textHi)),
            const SizedBox(height: 4),
            Text(text, style: G.t(size: 12, color: G.textDim)),
          ]),
        );
    return ListView(padding: const EdgeInsets.all(20), children: [
      Text('Learn', style: G.t(size: 22, weight: FontWeight.w600, color: G.textHi)),
      const SizedBox(height: 14),
      Wrap(spacing: 12, runSpacing: 12, children: [
        card(Icons.gps_fixed, 'Third Person Shooter', 'Create a project from the Third Person Shooter sample: a whole mobile game with C# scripts, an Animator with blend trees, NavMesh enemies, prefabs and a touch HUD. Its README explains every part.'),
        card(Icons.code, 'C# scripting', 'Add a script with Add Component > New script. Start() runs once, Update() every frame. The API is the familiar UnityEngine one.'),
        card(Icons.touch_app_outlined, 'Editor controls', 'One finger orbits the Scene view, two fingers pan and zoom. Long-press anything for its menu. Double-tap a Scene tab to maximize.'),
        card(Icons.android, 'Build an APK', 'File > Build Settings: pick Portrait or Landscape and tap Build. The signed APK is saved to Download/GravityGameMaker.'),
      ]),
    ]);
  }
}

class _NewProject extends StatefulWidget {
  const _NewProject();
  @override
  State<_NewProject> createState() => _NewProjectState();
}

class _NewProjectState extends State<_NewProject> {
  int t = 2;
  String orient = 'Landscape';
  final name = TextEditingController(text: 'My Game');

  @override
  Widget build(BuildContext context) {
    return GWindow(
      title: 'New project',
      width: 720,
      height: 360,
      padding: EdgeInsets.zero,
      actions: [
        GButton('Cancel', onTap: () => Navigator.of(context).pop()),
        GButton('Create project', primary: true, onTap: () {
          final n = name.text.trim().replaceAll(RegExp(r'[\\/:*?"<>|]'), '');
          Navigator.of(context).pop((n.isEmpty ? 'My project' : n, templates[t].$1, orient));
        }),
      ],
      child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Container(
          width: 300,
          color: G.list,
          child: ListView(padding: const EdgeInsets.all(8), children: [
            for (var i = 0; i < templates.length; i++)
              InkWell(
                onTap: () => setState(() {
                  final wasDefault = name.text == 'My project' || templates.any((x) => x.$2 == name.text) || name.text == 'My Shooter' || name.text == 'My Game';
                  t = i;
                  if (wasDefault) name.text = templates[i].$1 == 'tps' ? 'My Shooter' : templates[i].$1 == 'obby' ? 'My Game' : 'My project';
                }),
                child: Container(
                  margin: const EdgeInsets.only(bottom: 6),
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(color: t == i ? const Color(0xFF2F4F6E) : const Color(0xFF303030), borderRadius: BorderRadius.circular(6), border: Border.all(color: t == i ? G.accentHi : const Color(0xFF3A3A3A))),
                  child: Row(children: [
                    Icon(templates[i].$4, size: 28, color: G.textHi),
                    const SizedBox(width: 10),
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(templates[i].$2, style: G.t(size: 13, weight: FontWeight.w600, color: G.textHi)),
                      Text(templates[i].$3, style: G.t(size: 11, color: G.textDim), maxLines: 2, overflow: TextOverflow.ellipsis),
                    ])),
                  ]),
                ),
              ),
          ]),
        ),
        Expanded(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(templates[t].$2, style: G.t(size: 16, weight: FontWeight.w600, color: G.textHi)),
              const SizedBox(height: 4),
              Text(templates[t].$3, style: G.t(color: G.textDim)),
              const SizedBox(height: 16),
              Text('PROJECT NAME', style: G.t(size: 11, color: G.textDim, weight: FontWeight.w600)),
              const SizedBox(height: 4),
              Container(
                height: 32,
                decoration: BoxDecoration(color: G.field, border: Border.all(color: G.fieldBorder), borderRadius: BorderRadius.circular(3)),
                child: TextField(controller: name, style: G.t(size: 13), decoration: const InputDecoration(isCollapsed: true, border: InputBorder.none, contentPadding: EdgeInsets.fromLTRB(8, 8, 8, 8))),
              ),
              const SizedBox(height: 14),
              Text('GAME ORIENTATION', style: G.t(size: 11, color: G.textDim, weight: FontWeight.w600)),
              const SizedBox(height: 4),
              Row(children: [
                for (final o in orientations)
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: InkWell(
                      onTap: () => setState(() => orient = o.$1),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                        decoration: BoxDecoration(color: orient == o.$1 ? const Color(0xFF2F4F6E) : G.field, borderRadius: BorderRadius.circular(4), border: Border.all(color: orient == o.$1 ? G.accentHi : G.border)),
                        child: Row(children: [Icon(o.$3, size: 16, color: G.textHi), const SizedBox(width: 5), Text(o.$2, style: G.t(color: G.textHi))]),
                      ),
                    ),
                  ),
              ]),
              const SizedBox(height: 6),
              Text('You can change it later in Build Settings.', style: G.t(size: 11, color: G.textOff)),
            ]),
          ),
        ),
      ]),
    );
  }
}
