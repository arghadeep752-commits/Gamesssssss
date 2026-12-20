import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';

import 'core.dart';
import 'dialogs.dart';
import 'native.dart';
import 'theme.dart';
import 'widgets.dart';

List<MI> assetCreateMenu(BuildContext context, String folder) {
  final s = Core.I.send;
  return [
    MI('Folder', icon: Icons.folder_outlined, onTap: () => s('createAsset', {'kind': 'Folder', 'folder': folder})),
    const MI.sep(),
    MI('C# Script', icon: Icons.code, onTap: () async {
      final n = await promptDialog(context, 'New C# Script', value: 'NewBehaviourScript', hint: 'Class name');
      if (n != null && n.trim().isNotEmpty) s('createAsset', {'kind': 'Script', 'folder': folder, 'name': n.replaceAll(RegExp(r'\W'), '')});
    }),
    MI('Scene', icon: Icons.landscape_outlined, onTap: () => s('createAsset', {'kind': 'Scene', 'folder': folder})),
    MI('Material', icon: Icons.circle_outlined, onTap: () => s('createAsset', {'kind': 'Material', 'folder': folder})),
    MI('Physic Material', icon: Icons.sports_volleyball_outlined, onTap: () => s('createAsset', {'kind': 'PhysicMaterial', 'folder': folder})),
    MI('Animator Controller', icon: Icons.account_tree_outlined, onTap: () => s('createAsset', {'kind': 'AnimatorController', 'folder': folder})),
    MI('Text File', icon: Icons.article_outlined, onTap: () => s('createAsset', {'kind': 'Text', 'folder': folder})),
  ];
}

Future<void> importAssets(String folder) async {
  final st = Core.I.state.value;
  if (st.project.isEmpty) return;
  final dest = '${Core.I.projectDir(st.project)}/$folder';
  final r = await Native.pickFiles(dest);
  final names = ((r['files'] as List?) ?? const []).map((x) => '$x').toList();
  if (names.isNotEmpty) Core.I.send('imported', {'folder': folder, 'names': names});
}

class ProjectPanel extends StatefulWidget {
  const ProjectPanel({super.key});
  @override
  State<ProjectPanel> createState() => _ProjectPanelState();
}

class _ProjectPanelState extends State<ProjectPanel> {
  String folder = 'Assets';
  String filter = '';
  double tile = 64;
  final openFolders = <String>{'Assets'};
  final matColors = <String, Color>{};
  late final StreamSubscription sub;

  @override
  void initState() {
    super.initState();
    sub = Core.I.events.stream.listen((m) {
      if (m['t'] == 'reveal' && mounted) {
        final p = '${m['path']}';
        setState(() {
          folder = p.contains('/') ? p.substring(0, p.lastIndexOf('/')) : 'Assets';
          var f = folder;
          while (f.contains('/')) { openFolders.add(f); f = f.substring(0, f.lastIndexOf('/')); }
          openFolders.add('Assets');
        });
      }
    });
  }

  @override
  void dispose() {
    sub.cancel();
    super.dispose();
  }

  String abs(String rel) => '${Core.I.projectDir(Core.I.state.value.project)}/$rel';

  Color matColor(FileEntry f) {
    final c = matColors[f.path];
    if (c != null) return c;
    matColors[f.path] = const Color(0xFFCCCCCC);
    File(abs(f.path)).readAsString().then((s) {
      try {
        final d = jsonDecode(s) as Map;
        final col = (d['color'] as List).map((x) => (x as num).toDouble()).toList();
        if (mounted) setState(() => matColors[f.path] = Color.from(alpha: 1, red: col[0].clamp(0.0, 1.0), green: col[1].clamp(0.0, 1.0), blue: col[2].clamp(0.0, 1.0)));
      } catch (_) {}
    }).catchError((Object _) {});
    return const Color(0xFFCCCCCC);
  }

  List<MI> itemMenu(FileEntry f) {
    final s = Core.I.send;
    return [
      MI('Open', onTap: () => open(f)),
      if (f.type == 'Prefab' || f.type == 'Model') MI('Add to Scene', onTap: () => s('instantiateAsset', {'path': f.path})),
      if (f.type == 'Texture2D') MI('Create Sprite in Scene', onTap: () => s('createSprite', {'path': f.path})),
      if (f.type == 'Texture2D') MI('Create Material from Texture', onTap: () => s('materialFromTexture', {'path': f.path})),
      if (f.type == 'Scene') MI('Add to Build Settings', onTap: () => s('addSceneToBuild', {'path': f.path})),
      const MI.sep(),
      MI('Rename', enabled: f.path != 'Assets', onTap: () => rename(f)),
      MI('Duplicate', enabled: f.path != 'Assets', onTap: () => s('duplicateAsset', {'path': f.path})),
      MI('Delete', enabled: f.path != 'Assets', onTap: () => delete(f)),
      MI('Move To...', enabled: f.path != 'Assets', onTap: () => moveTo(f)),
      const MI.sep(),
      MI('Create', children: assetCreateMenu(context, f.dir ? f.path : folder)),
      MI('Import New Asset...', onTap: () => importAssets(f.dir ? f.path : folder)),
      MI('Refresh', onTap: () => s('refreshAssets')),
    ];
  }

  void open(FileEntry f) {
    if (f.dir) {
      setState(() { folder = f.path; openFolders.add(f.path); });
    } else {
      Core.I.send('openAsset', {'path': f.path});
    }
  }

  Future<void> rename(FileEntry f) async {
    final v = await promptDialog(context, 'Rename', value: f.baseName);
    if (v != null && v.trim().isNotEmpty && v != f.baseName) Core.I.send('renameAsset', {'path': f.path, 'name': v.trim()});
  }

  Future<void> delete(FileEntry f) async {
    if (await confirmDialog(context, 'Delete selected asset?', '${f.path}\n\nYou cannot undo the delete assets action.', ok: 'Delete', danger: true)) {
      Core.I.send('deleteAssets', {'paths': [f.path]});
    }
  }

  Future<void> moveTo(FileEntry f) async {
    final folders = Core.I.files.value.where((x) => x.dir && x.path != f.path && !x.path.startsWith('${f.path}/')).map((x) => x.path).toList();
    folders.insert(0, 'Assets');
    final i = await pickDialog(context, 'Move ${f.name} to', folders.map((p) => PickItem(p, icon: 'folder')).toList());
    if (i != null) Core.I.send('moveAsset', {'path': f.path, 'folder': folders[i]});
  }

  Widget thumb(FileEntry f, double size) {
    if (f.type == 'Texture2D') {
      return ClipRRect(borderRadius: BorderRadius.circular(2), child: Image.file(File(abs(f.path)), width: size, height: size, fit: BoxFit.contain, cacheWidth: (size * 2).round(), errorBuilder: (_, __, ___) => Icon(gIcon('texture'), size: size * 0.6, color: gIconColor('texture'))));
    }
    if (f.type == 'Material') {
      final c = matColor(f);
      return Container(
        width: size * 0.78, height: size * 0.78,
        decoration: BoxDecoration(shape: BoxShape.circle, gradient: RadialGradient(center: const Alignment(-0.35, -0.4), colors: [Color.lerp(c, Colors.white, 0.5)!, c, Color.lerp(c, Colors.black, 0.65)!], stops: const [0, 0.5, 1])),
      );
    }
    if (f.type == 'MonoScript') {
      return Container(
        width: size * 0.62, height: size * 0.74,
        decoration: BoxDecoration(color: const Color(0xFF3B4A36), borderRadius: BorderRadius.circular(3), border: Border.all(color: const Color(0xFF7FB26A))),
        alignment: Alignment.center,
        child: Text('#', style: G.t(size: size * 0.34, weight: FontWeight.w600, color: const Color(0xFFB8E39F))),
      );
    }
    return Icon(gIcon(f.icon), size: size * 0.72, color: gIconColor(f.icon));
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<List<FileEntry>>(
      valueListenable: Core.I.files,
      builder: (ctx, files, _) {
        final byPath = {for (final f in files) f.path: f};
        if (folder != 'Assets' && !byPath.containsKey(folder)) folder = 'Assets';
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          PanelBar(children: [
            MenuButton(items: () => assetCreateMenu(context, folder), tooltip: 'Create', child: const SizedBox(width: 34, height: 22, child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [Icon(Icons.add, size: 16, color: G.text), Icon(Icons.arrow_drop_down, size: 14, color: G.textDim)]))),
            GIconButton(Icons.file_download_outlined, tooltip: 'Import New Asset', onTap: () => importAssets(folder)),
            GIconButton(Icons.refresh, tooltip: 'Refresh', onTap: () => Core.I.send('refreshAssets')),
            const SizedBox(width: 6),
            Expanded(child: _Crumbs(folder: folder, onTap: (p) => setState(() => folder = p))),
            SizedBox(width: 130, child: SearchBox(onChanged: (v) => setState(() => filter = v.trim().toLowerCase()))),
            SizedBox(width: 70, child: Slider(value: tile, min: 40, max: 110, onChanged: (v) => setState(() => tile = v))),
          ]),
          Expanded(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              SizedBox(width: 150, child: Container(color: G.list, child: _FolderTree(files: files, current: folder, open: openFolders, onSelect: (p) => setState(() => folder = p), onToggle: (p) => setState(() => openFolders.contains(p) ? openFolders.remove(p) : openFolders.add(p))))),
              const VerticalDivider(width: 1, color: G.border),
              Expanded(child: _grid(files)),
            ]),
          ),
        ]);
      },
    );
  }

  Widget _grid(List<FileEntry> files) {
    final items = filter.isNotEmpty
        ? (files.where((f) => f.name.toLowerCase().contains(filter)).toList())
        : files.where((f) => f.parent == folder).toList();
    items.sort((a, b) => a.dir != b.dir ? (a.dir ? -1 : 1) : a.name.toLowerCase().compareTo(b.name.toLowerCase()));
    return ValueListenableBuilder<String?>(
      valueListenable: Core.I.selPath,
      builder: (ctx, sel, _) => ContextMenuArea(
        items: () => [MI('Create', children: assetCreateMenu(context, folder)), MI('Import New Asset...', onTap: () => importAssets(folder)), MI('Refresh', onTap: () => Core.I.send('refreshAssets'))],
        child: Container(
          color: G.list,
          child: items.isEmpty
              ? Center(child: Text(filter.isNotEmpty ? 'No matching assets' : 'This folder is empty', style: G.t(color: G.textDim)))
              : GridView.builder(
                  padding: const EdgeInsets.all(6),
                  gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: tile + 18, mainAxisExtent: tile + 30, crossAxisSpacing: 2, mainAxisSpacing: 2),
                  itemCount: items.length,
                  itemBuilder: (ctx, i) {
                    final f = items[i];
                    final on = sel == f.path;
                    return ContextMenuArea(
                      items: () { Core.I.send('selectAsset', {'path': f.path}); return itemMenu(f); },
                      onTap: () => Core.I.send('selectAsset', {'path': f.path}),
                      onDoubleTap: () => open(f),
                      child: Column(children: [
                        SizedBox(height: tile, width: tile, child: Center(child: thumb(f, tile))),
                        const SizedBox(height: 2),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 3, vertical: 1),
                          decoration: BoxDecoration(color: on ? G.sel : null, borderRadius: BorderRadius.circular(2)),
                          child: Text(f.baseName, style: G.t(size: 11, color: on ? G.textHi : G.text), maxLines: 2, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center),
                        ),
                      ]),
                    );
                  },
                ),
        ),
      ),
    );
  }
}

class _Crumbs extends StatelessWidget {
  const _Crumbs({required this.folder, required this.onTap});
  final String folder;
  final ValueChanged<String> onTap;
  @override
  Widget build(BuildContext context) {
    final parts = folder.split('/');
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      reverse: true,
      child: Row(children: [
        for (var i = 0; i < parts.length; i++) ...[
          if (i > 0) const Icon(Icons.chevron_right, size: 14, color: G.textDim),
          InkWell(onTap: () => onTap(parts.sublist(0, i + 1).join('/')), child: Padding(padding: const EdgeInsets.symmetric(horizontal: 3, vertical: 3), child: Text(parts[i], style: G.t(color: i == parts.length - 1 ? G.textHi : G.textDim)))),
        ],
      ]),
    );
  }
}

class _FolderTree extends StatelessWidget {
  const _FolderTree({required this.files, required this.current, required this.open, required this.onSelect, required this.onToggle});
  final List<FileEntry> files;
  final String current;
  final Set<String> open;
  final ValueChanged<String> onSelect;
  final ValueChanged<String> onToggle;
  @override
  Widget build(BuildContext context) {
    final folders = files.where((f) => f.dir).map((f) => f.path).toList()..sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));
    final rows = <Widget>[];
    void add(String path, int depth) {
      final kids = folders.where((p) => p.startsWith('$path/') && !p.substring(path.length + 1).contains('/')).toList();
      final isOpen = open.contains(path);
      rows.add(InkWell(
        onTap: () => onSelect(path),
        child: Container(
          height: 22,
          color: current == path ? G.sel : null,
          padding: EdgeInsets.only(left: 2.0 + depth * 12),
          child: Row(children: [
            SizedBox(width: 16, child: kids.isEmpty ? null : GestureDetector(behavior: HitTestBehavior.opaque, onTap: () => onToggle(path), child: Icon(isOpen ? Icons.arrow_drop_down : Icons.arrow_right, size: 16, color: G.textDim))),
            Icon(isOpen && kids.isNotEmpty ? Icons.folder_open : Icons.folder, size: 14, color: const Color(0xFFC9B27C)),
            const SizedBox(width: 4),
            Expanded(child: Text(path.split('/').last, style: G.t(size: 11.5, color: current == path ? G.textHi : G.text), overflow: TextOverflow.ellipsis)),
          ]),
        ),
      ));
      if (isOpen) {
        for (final k in kids) {
          add(k, depth + 1);
        }
      }
    }
    add('Assets', 0);
    return ListView(children: rows);
  }
}
