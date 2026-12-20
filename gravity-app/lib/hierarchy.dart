import 'package:flutter/material.dart';

import 'core.dart';
import 'dialogs.dart';
import 'theme.dart';
import 'widgets.dart';

/// The "Create" menu shared by the Hierarchy, the GameObject menu and context menus.
List<MI> createMenu(String? parent) {
  void c(String kind) => Core.I.send('create', {'kind': kind, 'parent': parent});
  MI it(String label, String kind) => MI(label, onTap: () => c(kind));
  return [
    it('Create Empty', 'Empty'),
    MI('3D Object', children: [for (final n in ['Cube', 'Sphere', 'Capsule', 'Cylinder', 'Plane', 'Quad']) it(n, n)]),
    MI('2D Object', children: [MI('Sprites', children: [it('Square', 'Sprite:Square'), it('Circle', 'Sprite:Circle'), it('Triangle', 'Sprite:Triangle')])]),
    MI('Effects', children: [it('Particle System', 'ParticleSystem'), it('Trail', 'Trail'), it('Line', 'Line')]),
    MI('Light', children: [it('Directional Light', 'Light:Directional'), it('Point Light', 'Light:Point'), it('Spotlight', 'Light:Spot')]),
    MI('Audio', children: [it('Audio Source', 'AudioSource')]),
    MI('UI', children: [
      for (final n in ['Text - TextMeshPro', 'Text', 'Image', 'Raw Image', 'Button', 'Slider', 'Toggle', 'Input Field', 'Panel', 'Joystick (Mobile)']) it(n, 'UI:$n'),
      const MI.sep(),
      it('Canvas', 'UI:Canvas'),
      it('Event System', 'UI:Event System'),
    ]),
    it('Camera', 'Camera'),
  ];
}

class _Row {
  _Row(this.node, this.depth, this.parent);
  final HNode node;
  final int depth;
  final String? parent;
}

class HierarchyPanel extends StatefulWidget {
  const HierarchyPanel({super.key});
  @override
  State<HierarchyPanel> createState() => _HierarchyPanelState();
}

class _HierarchyPanelState extends State<HierarchyPanel> {
  final expanded = <String>{};
  final scroll = ScrollController();
  String filter = '';
  static const rowH = 22.0;
  // drag & drop
  String? dragId;
  Offset? dragPos;
  int? dropIndex;
  String dropZone = 'in';
  final listKey = GlobalKey();

  List<_Row> flatten(HierData h) {
    final out = <_Row>[];
    final sel = Core.I.selSid.value;
    // keep the selection visible
    if (sel != null) {
      bool walk(HNode n, List<String> path) {
        if (n.id == sel) { expanded.addAll(path); return true; }
        for (final c in n.children) {
          if (walk(c, [...path, n.id])) return true;
        }
        return false;
      }
      for (final r in h.nodes) {
        if (walk(r, const [])) break;
      }
    }
    void add(HNode n, int depth, String? parent) {
      final match = filter.isEmpty || n.name.toLowerCase().contains(filter);
      if (match) out.add(_Row(n, filter.isEmpty ? depth : 0, parent));
      if (filter.isNotEmpty || expanded.contains(n.id)) {
        for (final c in n.children) {
          add(c, depth + 1, n.id);
        }
      }
    }
    for (final r in h.nodes) {
      add(r, 0, null);
    }
    return out;
  }

  List<MI> rowMenu(HNode n, HierData h) {
    final st = Core.I.state.value;
    final s = Core.I.send;
    return [
      MI('Copy', onTap: () => s('copy', {'sid': n.id})),
      MI('Paste', enabled: st.hasClipboard, onTap: () => s('paste', {})),
      MI('Paste As Child', enabled: st.hasClipboard, onTap: () => s('paste', {'parent': n.id})),
      const MI.sep(),
      MI('Rename', onTap: () => rename(n)),
      MI('Duplicate', shortcut: 'Ctrl+D', onTap: () => s('duplicate', {'sid': n.id})),
      MI('Delete', shortcut: 'Del', onTap: () => s('delete', {'sid': n.id})),
      const MI.sep(),
      MI('Create Empty Child', onTap: () => s('create', {'kind': 'Empty', 'parent': n.id})),
      MI('Create Child', children: createMenu(n.id)),
      MI('Unparent', onTap: () => s('unparent', {'sid': n.id})),
      MI('Move Up', onTap: () => s('moveSibling', {'sid': n.id, 'delta': -1})),
      MI('Move Down', onTap: () => s('moveSibling', {'sid': n.id, 'delta': 1})),
      const MI.sep(),
      MI('Prefab', children: [
        MI('Create Prefab', onTap: () => s('createPrefab', {'sid': n.id})),
        if (n.prefab) ...[
          MI('Open Prefab', onTap: () => s('prefab', {'sid': n.id, 'op': 'open'})),
          MI('Apply Overrides', onTap: () => s('prefab', {'sid': n.id, 'op': 'apply'})),
          MI('Revert Overrides', onTap: () => s('prefab', {'sid': n.id, 'op': 'revert'})),
          MI('Unpack', onTap: () => s('prefab', {'sid': n.id, 'op': 'unpack'})),
        ],
      ]),
      MI('Frame Selected', shortcut: 'F', onTap: () => s('frame', {'sid': n.id})),
      MI('Align With View', onTap: () => s('alignWithView', {'sid': n.id})),
      MI('Move To View', onTap: () => s('moveToView', {'sid': n.id})),
    ];
  }

  Future<void> rename(HNode n) async {
    final v = await promptDialog(context, 'Rename', value: n.name);
    if (v != null && v.trim().isNotEmpty) Core.I.send('rename', {'sid': n.id, 'name': v});
  }

  List<MI> sceneMenu(HierData h) => [
        if (h.prefab) ...[
          MI('Save Prefab', onTap: () => Core.I.send('savePrefab')),
          MI('Back to Scene', onTap: () => Core.I.send('closePrefab')),
        ] else ...[
          MI('Save Scene', onTap: () => Core.I.send('save')),
          MI('Save Scene As...', onTap: () => Core.I.send('saveAs')),
          MI('New Scene', onTap: () => Core.I.send('newScene')),
          MI('Open Scene...', onTap: () => Core.I.send('openSceneDialog')),
        ],
        const MI.sep(),
        MI('Paste', enabled: Core.I.state.value.hasClipboard, onTap: () => Core.I.send('paste', {})),
        MI('Create', children: createMenu(null)),
      ];

  // drag & drop -------------------------------------------------------
  void dragUpdate(Offset global, List<_Row> rows) {
    final box = listKey.currentContext?.findRenderObject() as RenderBox?;
    if (box == null) return;
    final local = box.globalToLocal(global);
    final y = local.dy + (scroll.hasClients ? scroll.offset : 0);
    final idx = (y / rowH).floor();
    setState(() {
      dragPos = local;
      if (idx < 0 || idx >= rows.length) {
        dropIndex = null;
      } else {
        dropIndex = idx;
        final f = (y - idx * rowH) / rowH;
        dropZone = f < 0.28 ? 'above' : f > 0.72 ? 'below' : 'in';
      }
    });
  }

  void dragEnd(List<_Row> rows) {
    final id = dragId;
    if (id != null) {
      if (dropIndex != null && dropIndex! < rows.length) {
        final target = rows[dropIndex!].node;
        if (target.id != id) {
          Core.I.send('reparent', {'sid': id, 'target': target.id, 'zone': dropZone});
          if (dropZone == 'in') expanded.add(target.id);
        }
      } else if (dragPos != null && dragPos!.dy > 0) {
        Core.I.send('reparent', {'sid': id, 'target': null});
      }
    }
    setState(() { dragId = null; dragPos = null; dropIndex = null; });
  }

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      PanelBar(children: [
        MenuButton(items: () => createMenu(null), tooltip: 'Create', child: const SizedBox(width: 34, height: 22, child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [Icon(Icons.add, size: 16, color: G.text), Icon(Icons.arrow_drop_down, size: 14, color: G.textDim)]))),
        const SizedBox(width: 4),
        Expanded(child: SearchBox(onChanged: (v) => setState(() => filter = v.trim().toLowerCase()))),
      ]),
      Expanded(
        child: Container(
          color: G.list,
          child: AnimatedBuilder(
            animation: Listenable.merge([Core.I.hier, Core.I.selSid]),
            builder: (ctx, _) {
              final h = Core.I.hier.value;
              final rows = flatten(h);
              final sel = Core.I.selSid.value;
              return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                ContextMenuArea(
                  items: () => sceneMenu(h),
                  child: Container(
                    height: 22,
                    padding: const EdgeInsets.symmetric(horizontal: 6),
                    color: const Color(0xFF2F2F2F),
                    child: Row(children: [
                      Icon(h.prefab ? Icons.view_in_ar : Icons.landscape_outlined, size: 14, color: h.prefab ? G.prefab : G.text),
                      const SizedBox(width: 5),
                      Expanded(child: Text(h.prefab ? 'Prefab: ${h.title}' : '${h.title}${h.dirty ? '*' : ''}', style: G.t(weight: FontWeight.w600), overflow: TextOverflow.ellipsis)),
                      MenuButton(items: () => sceneMenu(h), child: const SizedBox(width: 24, height: 22, child: Icon(Icons.more_vert, size: 15, color: G.textDim))),
                    ]),
                  ),
                ),
                Expanded(
                  child: Stack(children: [
                    ContextMenuArea(
                      items: () => [MI('Create', children: createMenu(null)), MI('Paste', enabled: Core.I.state.value.hasClipboard, onTap: () => Core.I.send('paste', {}))],
                      onTap: () => Core.I.send('select', {'sid': null}),
                      child: ListView.builder(
                        key: listKey,
                        controller: scroll,
                        itemExtent: rowH,
                        itemCount: rows.length + 4,
                        itemBuilder: (ctx, i) {
                          if (i >= rows.length) return const SizedBox(height: rowH);
                          final r = rows[i];
                          return _HierRow(
                            row: r,
                            selected: r.node.id == sel,
                            expanded: expanded.contains(r.node.id),
                            dropZone: dropIndex == i && dragId != null && dragId != r.node.id ? dropZone : null,
                            onToggle: () => setState(() => expanded.contains(r.node.id) ? expanded.remove(r.node.id) : expanded.add(r.node.id)),
                            onTap: () => Core.I.send('select', {'sid': r.node.id}),
                            onDoubleTap: () => Core.I.send('frame', {'sid': r.node.id}),
                            menu: () => rowMenu(r.node, h),
                            onDragStart: () => setState(() => dragId = r.node.id),
                            onDragUpdate: (g) => dragUpdate(g, rows),
                            onDragEnd: () => dragEnd(rows),
                          );
                        },
                      ),
                    ),
                    if (dragId != null && dragPos != null)
                      Positioned(
                        left: dragPos!.dx + 14,
                        top: dragPos!.dy - 10,
                        child: IgnorePointer(child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(color: G.sel, borderRadius: BorderRadius.circular(3)),
                          child: Text(rows.where((r) => r.node.id == dragId).map((r) => r.node.name).firstOrNull ?? '', style: G.t(color: G.textHi)),
                        )),
                      ),
                  ]),
                ),
              ]);
            },
          ),
        ),
      ),
    ]);
  }
}

class _HierRow extends StatefulWidget {
  const _HierRow({required this.row, required this.selected, required this.expanded, required this.onToggle, required this.onTap, required this.onDoubleTap, required this.menu, required this.onDragStart, required this.onDragUpdate, required this.onDragEnd, this.dropZone});
  final _Row row;
  final bool selected;
  final bool expanded;
  final String? dropZone;
  final VoidCallback onToggle;
  final VoidCallback onTap;
  final VoidCallback onDoubleTap;
  final List<MI> Function() menu;
  final VoidCallback onDragStart;
  final ValueChanged<Offset> onDragUpdate;
  final VoidCallback onDragEnd;
  @override
  State<_HierRow> createState() => _HierRowState();
}

class _HierRowState extends State<_HierRow> {
  final ctl = MenuController();
  List<MI> items = const [];
  Offset? start;
  bool dragging = false;
  int lastTap = 0;

  @override
  Widget build(BuildContext context) {
    final n = widget.row.node;
    final color = !n.active ? G.textOff : n.prefab ? G.prefab : G.text;
    final z = widget.dropZone;
    return MenuAnchor(
      controller: ctl,
      menuChildren: buildMenu(items),
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () {
          final now = DateTime.now().millisecondsSinceEpoch;
          if (now - lastTap < 350 && widget.selected) widget.onDoubleTap();
          lastTap = now;
          widget.onTap();
        },
        onLongPressStart: (d) { start = d.globalPosition; dragging = false; widget.onTap(); },
        onLongPressMoveUpdate: (d) {
          if (!dragging && start != null && (d.globalPosition - start!).distance > 12) { dragging = true; widget.onDragStart(); }
          if (dragging) widget.onDragUpdate(d.globalPosition);
        },
        onLongPressEnd: (d) {
          if (dragging) {
            dragging = false;
            widget.onDragEnd();
          } else {
            setState(() => items = widget.menu());
            final local = (context.findRenderObject() as RenderBox).globalToLocal(d.globalPosition);
            WidgetsBinding.instance.addPostFrameCallback((_) { if (mounted) ctl.open(position: local); });
          }
        },
        child: Container(
          decoration: BoxDecoration(
            color: widget.selected ? G.sel : (z == 'in' ? const Color(0xFF35506A) : null),
            border: Border(
              top: BorderSide(color: z == 'above' ? G.accentHi : Colors.transparent, width: 2),
              bottom: BorderSide(color: z == 'below' ? G.accentHi : Colors.transparent, width: 2),
            ),
          ),
          padding: EdgeInsets.only(left: 2.0 + widget.row.depth * 14),
          child: Row(children: [
            SizedBox(
              width: 18,
              child: n.children.isEmpty
                  ? null
                  : GestureDetector(behavior: HitTestBehavior.opaque, onTap: widget.onToggle, child: Icon(widget.expanded ? Icons.arrow_drop_down : Icons.arrow_right, size: 18, color: G.textDim)),
            ),
            Icon(n.prefab ? Icons.view_in_ar : Icons.view_in_ar_outlined, size: 14, color: n.active ? (n.prefab ? G.prefab : const Color(0xFFBDBDBD)) : G.textOff),
            const SizedBox(width: 5),
            Expanded(child: Text(n.name, style: G.t(color: widget.selected ? G.textHi : color), overflow: TextOverflow.ellipsis, maxLines: 1)),
            if (n.prefab) const Padding(padding: EdgeInsets.only(right: 6), child: Icon(Icons.chevron_right, size: 14, color: G.prefab)),
          ]),
        ),
      ),
    );
  }
}
