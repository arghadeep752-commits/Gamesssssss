import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'core.dart';
import 'dialogs.dart';
import 'hierarchy.dart' show dragFeedback;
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
    const MI.sep(),
    MI('Material', icon: Icons.circle_outlined, onTap: () => s('createAsset', {'kind': 'Material', 'folder': folder})),
    MI('Physic Material', icon: Icons.sports_volleyball_outlined, onTap: () => s('createAsset', {'kind': 'PhysicMaterial', 'folder': folder})),
    const MI.sep(),
    MI('Animation', icon: Icons.animation, onTap: () => s('createAsset', {'kind': 'AnimationClip', 'folder': folder})),
    MI('Animator Controller', icon: Icons.account_tree_outlined, onTap: () => s('createAsset', {'kind': 'AnimatorController', 'folder': folder})),
    const MI.sep(),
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

/// Unity's Favorites: saved searches by type.
const favorites = <(String, String, String)>[
  ('All Materials', 'Material', 'material'),
  ('All Models', 'Model', 'model'),
  ('All Prefabs', 'Prefab', 'prefab'),
  ('All Scripts', 'MonoScript', 'script'),
  ('All Scenes', 'Scene', 'scene'),
  ('All Textures', 'Texture2D', 'texture'),
  ('All Audio', 'AudioClip', 'audio'),
  ('All Animations', 'AnimationClip', 'anim'),
];
const _typeAlias = <String, String>{
  'script': 'MonoScript', 'monoscript': 'MonoScript', 'cs': 'MonoScript', 'texture': 'Texture2D', 'texture2d': 'Texture2D', 'sprite': 'Texture2D',
  'audio': 'AudioClip', 'audioclip': 'AudioClip', 'anim': 'AnimationClip', 'animation': 'AnimationClip', 'animationclip': 'AnimationClip',
  'animator': 'AnimatorController', 'animatorcontroller': 'AnimatorController', 'scene': 'Scene', 'prefab': 'Prefab', 'model': 'Model', 'mesh': 'Model',
  'material': 'Material', 'physicmaterial': 'PhysicMaterial', 'font': 'Font', 'text': 'TextAsset', 'textasset': 'TextAsset', 'folder': 'Folder',
};

/// Filters assets with Unity's search syntax: words match names, `t:Type` matches the asset type.
List<FileEntry> searchAssets(List<FileEntry> files, String query) {
  final types = <String>[];
  final words = <String>[];
  for (final w in query.toLowerCase().split(RegExp(r'\s+'))) {
    if (w.isEmpty) continue;
    if (w.startsWith('t:') && w.length > 2) {
      types.add(_typeAlias[w.substring(2)] ?? w.substring(2));
    } else {
      words.add(w);
    }
  }
  bool typeOk(FileEntry f) => types.isEmpty || types.any((t) => t == 'Folder' ? f.dir : f.type.toLowerCase() == t.toLowerCase());
  return files.where((f) => f.path != 'Assets' && typeOk(f) && words.every((w) => f.name.toLowerCase().contains(w))).toList();
}

class ProjectPanel extends StatefulWidget {
  const ProjectPanel({super.key});
  @override
  State<ProjectPanel> createState() => _ProjectPanelState();
}

class _ProjectPanelState extends State<ProjectPanel> {
  String folder = 'Assets';
  String? fav; // asset type of the selected favorite
  String filter = '';
  double tile = 54; // slider all the way left (40) shows a one-column list, like Unity
  final openFolders = <String>{'Assets', '#fav'};
  final matColors = <String, Color>{};
  final search = TextEditingController();
  late final StreamSubscription sub;
  bool gridDrop = false;

  @override
  void initState() {
    super.initState();
    sub = Core.I.events.stream.listen((m) {
      if (m['t'] == 'reveal' && mounted) reveal('${m['path']}');
    });
  }

  void reveal(String p) {
    setState(() {
      fav = null;
      filter = '';
      search.clear();
      folder = p.contains('/') ? p.substring(0, p.lastIndexOf('/')) : 'Assets';
      var f = folder;
      while (f.contains('/')) { openFolders.add(f); f = f.substring(0, f.lastIndexOf('/')); }
      openFolders.add('Assets');
    });
  }

  @override
  void dispose() {
    sub.cancel();
    search.dispose();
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
    final searching = filter.isNotEmpty || fav != null;
    return [
      MI('Open', onTap: () => open(f)),
      if (f.type == 'Prefab' || f.type == 'Model') MI('Add to Scene', onTap: () => s('instantiateAsset', {'path': f.path})),
      if (f.type == 'Texture2D') MI('Create Sprite in Scene', onTap: () => s('createSprite', {'path': f.path})),
      if (f.type == 'Texture2D') MI('Create Material from Texture', onTap: () => s('materialFromTexture', {'path': f.path})),
      if (f.type == 'Scene') MI('Add to Build Settings', onTap: () => s('addSceneToBuild', {'path': f.path})),
      if (f.type == 'AnimationClip') MI('Open Animation Window', onTap: () => Core.I.events.add({'t': 'cmd', 'cmd': 'animation'})),
      if (searching) MI('Show in Folder', onTap: () => reveal(f.path)),
      const MI.sep(),
      MI('Rename', enabled: f.path != 'Assets', onTap: () => rename(f)),
      MI('Duplicate', shortcut: 'Ctrl+D', enabled: f.path != 'Assets', onTap: () => s('duplicateAsset', {'path': f.path})),
      MI('Delete', enabled: f.path != 'Assets', onTap: () => delete(f)),
      MI('Move To...', enabled: f.path != 'Assets', onTap: () => moveTo(f)),
      MI('Copy Path', shortcut: 'Alt+Ctrl+C', onTap: () { Clipboard.setData(ClipboardData(text: f.path)); showToast('Copied ${f.path}'); }),
      const MI.sep(),
      MI('Create', children: assetCreateMenu(context, f.dir ? f.path : folder)),
      MI('Import New Asset...', onTap: () => importAssets(f.dir ? f.path : folder)),
      MI('Refresh', shortcut: 'Ctrl+R', onTap: () => s('refreshAssets')),
      MI('Reimport', enabled: !f.dir, onTap: () => s('reimport', {'path': f.path})),
      MI('Reimport All', onTap: () => s('reimportAll')),
    ];
  }

  void open(FileEntry f) {
    if (f.dir) {
      setState(() { fav = null; filter = ''; search.clear(); folder = f.path; openFolders.add(f.path); });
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

  /// Something dropped on a folder: assets move there, GameObjects become prefabs there.
  void dropInto(String target, DragPayload p) {
    if (p.isAsset) {
      final from = p.path ?? '';
      if (from == target || target.startsWith('$from/')) return;
      final parent = from.contains('/') ? from.substring(0, from.lastIndexOf('/')) : '';
      if (parent == target) return;
      Core.I.send('moveAsset', {'path': from, 'folder': target});
    } else {
      Core.I.send('dropOnProject', {'payload': p.toJson(), 'folder': target});
    }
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
        final favLabel = fav == null ? null : favorites.firstWhere((x) => x.$2 == fav, orElse: () => favorites.first).$1;
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          PanelBar(children: [
            MenuButton(items: () => assetCreateMenu(context, folder), tooltip: 'Create', child: const SizedBox(width: 34, height: 22, child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [Icon(Icons.add, size: 16, color: G.text), Icon(Icons.arrow_drop_down, size: 14, color: G.textDim)]))),
            GIconButton(Icons.file_download_outlined, tooltip: 'Import New Asset', onTap: () => importAssets(folder)),
            GIconButton(Icons.refresh, tooltip: 'Refresh', onTap: () => Core.I.send('refreshAssets')),
            const SizedBox(width: 6),
            Expanded(child: filter.isNotEmpty
                ? Text('Search: Assets', style: G.t(color: G.textDim), overflow: TextOverflow.ellipsis)
                : favLabel != null
                    ? Row(children: [Icon(Icons.star, size: 13, color: G.textDim), const SizedBox(width: 4), Expanded(child: Text('Favorites › $favLabel', style: G.t(color: G.textHi), overflow: TextOverflow.ellipsis))])
                    : _Crumbs(folder: folder, onTap: (p) => setState(() => folder = p))),
            SizedBox(width: 130, child: _Search(controller: search, onChanged: (v) => setState(() { filter = v.trim(); }))),
            MenuButton(
              tooltip: 'Search by Type',
              items: () => [for (final f in favorites) MI(f.$2 == 'MonoScript' ? 'Script' : f.$2 == 'Texture2D' ? 'Texture' : f.$2 == 'AudioClip' ? 'Audio Clip' : f.$2 == 'AnimationClip' ? 'Animation Clip' : f.$2, onTap: () {
                final t = 't:${f.$2 == 'MonoScript' ? 'Script' : f.$2}';
                search.text = t;
                setState(() => filter = t);
              })],
              child: const SizedBox(width: 22, height: 22, child: Icon(Icons.category_outlined, size: 14, color: G.textDim)),
            ),
            SizedBox(width: 64, child: Slider(value: tile, min: 40, max: 110, onChanged: (v) => setState(() => tile = v))),
          ]),
          Expanded(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              SizedBox(
                width: 150,
                child: Container(
                  color: G.list,
                  child: _FolderTree(
                    files: files,
                    current: fav != null || filter.isNotEmpty ? '' : folder,
                    fav: fav,
                    open: openFolders,
                    onSelect: (p) => setState(() { fav = null; filter = ''; search.clear(); folder = p; }),
                    onFav: (t) => setState(() { fav = t; filter = ''; search.clear(); }),
                    onToggle: (p) => setState(() => openFolders.contains(p) ? openFolders.remove(p) : openFolders.add(p)),
                    onDrop: dropInto,
                  ),
                ),
              ),
              const VerticalDivider(width: 1, color: G.border),
              Expanded(child: _grid(files)),
            ]),
          ),
        ]);
      },
    );
  }

  Widget _grid(List<FileEntry> files) {
    final searching = filter.isNotEmpty || fav != null;
    final items = filter.isNotEmpty
        ? searchAssets(files, filter)
        : fav != null
            ? files.where((f) => f.type == fav).toList()
            : files.where((f) => f.parent == folder).toList();
    items.sort((a, b) => a.dir != b.dir ? (a.dir ? -1 : 1) : a.name.toLowerCase().compareTo(b.name.toLowerCase()));
    return ValueListenableBuilder<String?>(
      valueListenable: Core.I.selPath,
      builder: (ctx, sel, _) => DragTarget<DragPayload>(
        onWillAcceptWithDetails: (d) => !searching && (!d.data.isAsset || !(d.data.path ?? '').startsWith('$folder/') || (d.data.path ?? '').substring(folder.length + 1).contains('/')),
        onMove: (_) { if (!gridDrop) setState(() => gridDrop = true); },
        onLeave: (_) => setState(() => gridDrop = false),
        onAcceptWithDetails: (d) { setState(() => gridDrop = false); dropInto(folder, d.data); },
        builder: (ctx, cand, rej) => ContextMenuArea(
          items: () => [MI('Create', children: assetCreateMenu(context, folder)), MI('Import New Asset...', onTap: () => importAssets(folder)), MI('Refresh', onTap: () => Core.I.send('refreshAssets'))],
          onTap: () => Core.I.send('selectAsset', {'path': ''}),
          child: Container(
            decoration: BoxDecoration(color: G.list, border: Border.all(color: gridDrop && cand.isNotEmpty ? G.accentHi : Colors.transparent)),
            child: items.isEmpty
                ? Center(child: Text(searching ? 'No matching assets' : 'This folder is empty', style: G.t(color: G.textDim)))
                : tile <= 41
                    ? ListView.builder(
                        padding: const EdgeInsets.symmetric(vertical: 2),
                        itemExtent: 20,
                        itemCount: items.length,
                        itemBuilder: (ctx, i) {
                          final f = items[i];
                          return _AssetItem(
                            key: ValueKey('L${f.path}'),
                            file: f,
                            selected: sel == f.path,
                            tile: 16,
                            list: true,
                            thumb: thumb(f, 16),
                            menu: () { Core.I.send('selectAsset', {'path': f.path}); return itemMenu(f); },
                            onOpen: () => open(f),
                            onDrop: f.dir ? (p) => dropInto(f.path, p) : null,
                          );
                        },
                      )
                    : GridView.builder(
                        padding: const EdgeInsets.all(6),
                        gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: tile + 18, mainAxisExtent: tile + 34, crossAxisSpacing: 2, mainAxisSpacing: 2),
                        itemCount: items.length,
                        itemBuilder: (ctx, i) {
                          final f = items[i];
                          return _AssetItem(
                            key: ValueKey(f.path),
                            file: f,
                            selected: sel == f.path,
                            tile: tile,
                            thumb: thumb(f, tile),
                            menu: () { Core.I.send('selectAsset', {'path': f.path}); return itemMenu(f); },
                            onOpen: () => open(f),
                            onDrop: f.dir ? (p) => dropInto(f.path, p) : null,
                          );
                        },
                      ),
          ),
        ),
      ),
    );
  }
}

/// One asset in the grid: tap selects, double tap opens, long-press opens the menu, long-press and
/// move drags it (into the Scene, the Hierarchy, an object field or another folder).
class _AssetItem extends StatefulWidget {
  const _AssetItem({super.key, required this.file, required this.selected, required this.tile, required this.thumb, required this.menu, required this.onOpen, this.onDrop, this.list = false});
  final FileEntry file;
  final bool selected;
  final double tile;
  final bool list;
  final Widget thumb;
  final List<MI> Function() menu;
  final VoidCallback onOpen;
  final ValueChanged<DragPayload>? onDrop;
  @override
  State<_AssetItem> createState() => _AssetItemState();
}

class _AssetItemState extends State<_AssetItem> {
  final ctl = MenuController();
  List<MI> items = const [];
  Offset? down;
  double moved = 0;
  int lastTap = 0;
  bool hover = false;

  void openMenu() {
    setState(() => items = widget.menu());
    final p = down;
    WidgetsBinding.instance.addPostFrameCallback((_) { if (mounted) ctl.open(position: p); });
  }

  @override
  Widget build(BuildContext context) {
    final f = widget.file;
    final on = widget.selected || hover;
    Widget body = widget.list
        ? Container(
            color: on ? G.sel : null,
            padding: const EdgeInsets.symmetric(horizontal: 6),
            child: Row(children: [
              SizedBox(width: 18, height: 18, child: Center(child: widget.thumb)),
              const SizedBox(width: 5),
              Expanded(child: Text(f.dir ? f.baseName : f.name, style: G.t(size: 11.5, color: on ? G.textHi : G.text), maxLines: 1, overflow: TextOverflow.ellipsis)),
            ]),
          )
        : Column(children: [
            SizedBox(height: widget.tile, width: widget.tile, child: Center(child: widget.thumb)),
            const SizedBox(height: 2),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 3, vertical: 1),
              decoration: BoxDecoration(color: on ? G.sel : null, borderRadius: BorderRadius.circular(2)),
              child: Text(f.baseName, style: G.t(size: 11, color: on ? G.textHi : G.text), maxLines: f.baseName.contains(' ') ? 2 : 1, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center),
            ),
          ]);
    body = Listener(
      onPointerDown: (e) { down = e.localPosition; moved = 0; },
      onPointerMove: (e) { moved += e.delta.distance; },
      child: LongPressDraggable<DragPayload>(
        data: DragPayload.asset(f.path, f.type, f.baseName),
        dragAnchorStrategy: pointerDragAnchorStrategy,
        delay: const Duration(milliseconds: 380),
        hapticFeedbackOnStart: true,
        feedback: dragFeedback(f.baseName, gIcon(f.icon), color: gIconColor(f.icon)),
        onDragStarted: () => Core.I.send('selectAsset', {'path': f.path}),
        onDragEnd: (d) { if (!d.wasAccepted && moved < 14) openMenu(); },
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () {
            final now = DateTime.now().millisecondsSinceEpoch;
            if (now - lastTap < 350 && widget.selected) widget.onOpen();
            lastTap = now;
            Core.I.send('selectAsset', {'path': f.path});
          },
          onSecondaryTapDown: (d) { down = d.localPosition; openMenu(); },
          child: body,
        ),
      ),
    );
    final drop = widget.onDrop;
    if (drop != null) {
      // The builder must return the tile itself, not `body` (which becomes this DragTarget).
      final tile = body;
      body = DragTarget<DragPayload>(
        onWillAcceptWithDetails: (d) => d.data.path != f.path,
        onMove: (_) { if (!hover) setState(() => hover = true); },
        onLeave: (_) => setState(() => hover = false),
        onAcceptWithDetails: (d) { setState(() => hover = false); drop(d.data); },
        builder: (ctx, cand, rej) => tile,
      );
    }
    return MenuAnchor(controller: ctl, menuChildren: buildMenu(items), child: body);
  }
}

class _Search extends StatelessWidget {
  const _Search({required this.controller, required this.onChanged});
  final TextEditingController controller;
  final ValueChanged<String> onChanged;
  @override
  Widget build(BuildContext context) => SizedBox(
        height: 20,
        child: TextField(
          controller: controller,
          onChanged: onChanged,
          style: G.t(size: 12, color: G.textHi),
          cursorColor: G.textHi,
          decoration: InputDecoration(
            isDense: true,
            filled: true,
            fillColor: const Color(0xFF2A2A2A),
            hintText: 'Search (t:Type)',
            hintStyle: G.t(size: 11.5, color: G.textOff),
            prefixIcon: const Icon(Icons.search, size: 13, color: G.textDim),
            prefixIconConstraints: const BoxConstraints(minWidth: 22, minHeight: 18),
            suffixIcon: ValueListenableBuilder<TextEditingValue>(
              valueListenable: controller,
              builder: (ctx, v, _) => v.text.isEmpty ? const SizedBox.shrink() : InkWell(onTap: () { controller.clear(); onChanged(''); }, child: const Icon(Icons.close, size: 13, color: G.textDim)),
            ),
            suffixIconConstraints: const BoxConstraints(minWidth: 20, minHeight: 18),
            contentPadding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: G.border)),
            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: G.border)),
            focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: G.accentHi)),
          ),
        ),
      );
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
  const _FolderTree({required this.files, required this.current, required this.fav, required this.open, required this.onSelect, required this.onFav, required this.onToggle, required this.onDrop});
  final List<FileEntry> files;
  final String current;
  final String? fav;
  final Set<String> open;
  final ValueChanged<String> onSelect;
  final ValueChanged<String> onFav;
  final ValueChanged<String> onToggle;
  final void Function(String folder, DragPayload p) onDrop;
  @override
  Widget build(BuildContext context) {
    final folders = files.where((f) => f.dir).map((f) => f.path).toList()..sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));
    final rows = <Widget>[];
    // Favorites
    rows.add(GestureDetector(
      onTap: () => onToggle('#fav'),
      child: Container(height: 22, padding: const EdgeInsets.only(left: 2), child: Row(children: [
        Icon(open.contains('#fav') ? Icons.arrow_drop_down : Icons.arrow_right, size: 16, color: G.textDim),
        const Icon(Icons.star, size: 13, color: G.textDim),
        const SizedBox(width: 4),
        Text('Favorites', style: G.t(size: 11.5, weight: FontWeight.w600)),
      ])),
    ));
    if (open.contains('#fav')) {
      for (final f in favorites) {
        final on = fav == f.$2;
        rows.add(InkWell(
          onTap: () => onFav(f.$2),
          child: Container(height: 22, color: on ? G.sel : null, padding: const EdgeInsets.only(left: 20), child: Row(children: [
            const Icon(Icons.search, size: 13, color: G.textDim),
            const SizedBox(width: 4),
            Expanded(child: Text(f.$1, style: G.t(size: 11.5, color: on ? G.textHi : G.text), overflow: TextOverflow.ellipsis)),
          ])),
        ));
      }
    }
    void add(String path, int depth) {
      final kids = folders.where((p) => p.startsWith('$path/') && !p.substring(path.length + 1).contains('/')).toList();
      final isOpen = open.contains(path);
      rows.add(DragTarget<DragPayload>(
        onWillAcceptWithDetails: (d) => d.data.path != path,
        onAcceptWithDetails: (d) => onDrop(path, d.data),
        builder: (ctx, cand, rej) => InkWell(
          onTap: () => onSelect(path),
          child: Container(
            height: 22,
            decoration: BoxDecoration(color: current == path || cand.isNotEmpty ? G.sel : null, border: Border.all(color: cand.isNotEmpty ? G.accentHi : Colors.transparent)),
            padding: EdgeInsets.only(left: 2.0 + depth * 12),
            child: Row(children: [
              SizedBox(width: 16, child: kids.isEmpty ? null : GestureDetector(behavior: HitTestBehavior.opaque, onTap: () => onToggle(path), child: Icon(isOpen ? Icons.arrow_drop_down : Icons.arrow_right, size: 16, color: G.textDim))),
              Icon(isOpen && kids.isNotEmpty ? Icons.folder_open : Icons.folder, size: 14, color: const Color(0xFFC9B27C)),
              const SizedBox(width: 4),
              Expanded(child: Text(path.split('/').last, style: G.t(size: 11.5, color: current == path ? G.textHi : G.text), overflow: TextOverflow.ellipsis)),
            ]),
          ),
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
