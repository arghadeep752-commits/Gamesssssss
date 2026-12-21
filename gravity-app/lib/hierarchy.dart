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

/// Feedback shown under the finger while dragging something between panels.
Widget dragFeedback(String label, IconData icon, {Color color = G.text}) => Material(
      color: Colors.transparent,
      child: Transform.translate(
        offset: const Offset(10, -26),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          decoration: BoxDecoration(color: const Color(0xEE2C5D87), borderRadius: BorderRadius.circular(3), boxShadow: const [BoxShadow(color: Colors.black45, blurRadius: 6)]),
          child: Row(mainAxisSize: MainAxisSize.min, children: [Icon(icon, size: 14, color: color), const SizedBox(width: 5), Text(label, style: G.t(color: G.textHi))]),
        ),
      ),
    );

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
  bool emptyDrop = false;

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
    final multi = Core.I.selSids.value.length > 1 && Core.I.selSids.value.contains(n.id);
    return [
      MI('Cut', onTap: () => s('cut', multi ? {} : {'sid': n.id})),
      MI('Copy', onTap: () => s('copy', multi ? {} : {'sid': n.id})),
      MI('Paste', enabled: st.hasClipboard, onTap: () => s('paste', {})),
      MI('Paste As Child', enabled: st.hasClipboard, onTap: () => s('paste', {'parent': n.id})),
      const MI.sep(),
      MI('Rename', enabled: !multi, onTap: () => rename(n)),
      MI('Duplicate', shortcut: 'Ctrl+D', onTap: () => s('duplicate', multi ? {} : {'sid': n.id})),
      MI('Delete', shortcut: 'Del', onTap: () => s('delete', multi ? {} : {'sid': n.id})),
      const MI.sep(),
      MI('Select Children', onTap: () { s('select', {'sid': n.id}); s('selectChildren'); }),
      MI('Create Empty Child', onTap: () => s('create', {'kind': 'Empty', 'parent': n.id})),
      MI('Create Empty Parent', onTap: () { if (!multi) s('select', {'sid': n.id}); s('createEmptyParent'); }),
      MI('Create Child', children: createMenu(n.id)),
      MI('Clear Parent', onTap: () => s('unparent', multi ? {} : {'sid': n.id})),
      MI('Set as First Sibling', onTap: () => s('setSibling', {'sid': n.id, 'where': 'first'})),
      MI('Set as Last Sibling', onTap: () => s('setSibling', {'sid': n.id, 'where': 'last'})),
      const MI.sep(),
      MI(n.hidden ? 'Show in Scene View' : 'Hide in Scene View', onTap: () => s('toggleHidden', {'sid': n.id})),
      MI(n.unpickable ? 'Enable Picking' : 'Disable Picking', onTap: () => s('togglePickable', {'sid': n.id})),
      MI('Toggle Active State', onTap: () => s('setActive', multi ? {} : {'sid': n.id})),
      const MI.sep(),
      MI('Prefab', children: [
        MI('Create Prefab', onTap: () => s('createPrefab', {'sid': n.id})),
        if (n.prefab) ...[
          MI('Open Prefab', onTap: () => s('prefab', {'sid': n.id, 'op': 'open'})),
          MI('Select Asset', onTap: () => s('prefab', {'sid': n.id, 'op': 'select'})),
          MI('Apply Overrides', onTap: () => s('prefab', {'sid': n.id, 'op': 'apply'})),
          MI('Revert Overrides', onTap: () => s('prefab', {'sid': n.id, 'op': 'revert'})),
          MI('Unpack', onTap: () => s('prefab', {'sid': n.id, 'op': 'unpack'})),
        ],
      ]),
      MI('Frame Selected', shortcut: 'F', onTap: () => s('frame', {'sid': n.id})),
      MI('Align With View', onTap: () => s('alignWithView', {'sid': n.id})),
      MI('Align View to Selected', onTap: () => s('alignViewToSelected', {'sid': n.id})),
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
        MI('Select All', onTap: () => Core.I.send('selectAll')),
        MI('Show All Hidden Objects', enabled: Core.I.state.value.hiddenCount > 0, onTap: () => Core.I.send('showAll')),
        MI('Paste', enabled: Core.I.state.value.hasClipboard, onTap: () => Core.I.send('paste', {})),
        MI('Create', children: createMenu(null)),
      ];

  void drop(DragPayload p, String? target, String zone) {
    if (p.isAsset) {
      Core.I.send('dropOnHierarchy', {'payload': p.toJson(), 'target': target, 'zone': zone});
    } else {
      if (p.sid == target) return;
      Core.I.send('reparent', {'sid': p.sid, 'target': target, 'zone': zone, 'sids': p.sids});
      if (target != null && zone == 'in') setState(() => expanded.add(target));
    }
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<EditorState>(
      valueListenable: Core.I.state,
      builder: (ctx, st, _) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        PanelBar(children: [
          MenuButton(items: () => createMenu(null), tooltip: 'Create', child: const SizedBox(width: 34, height: 22, child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [Icon(Icons.add, size: 16, color: G.text), Icon(Icons.arrow_drop_down, size: 14, color: G.textDim)]))),
          const SizedBox(width: 2),
          Expanded(child: SearchBox(onChanged: (v) => setState(() => filter = v.trim().toLowerCase()))),
          GIconButton(Icons.checklist, on: st.multi, width: 26, size: 16, tooltip: 'Multi-select (tap rows to add or remove)', onTap: () => Core.I.send('setMulti', {'on': !st.multi})),
        ]),
        Expanded(
          child: Container(
            color: G.list,
            child: AnimatedBuilder(
              animation: Listenable.merge([Core.I.hier, Core.I.selSid, Core.I.selSids]),
              builder: (ctx, _) {
                final h = Core.I.hier.value;
                final rows = flatten(h);
                final active = Core.I.selSid.value;
                final sels = Core.I.selSids.value.toSet();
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
                        if (st.hiddenCount > 0) Tooltip(message: '${st.hiddenCount} hidden in the Scene view', child: InkWell(onTap: () => Core.I.send('showAll'), child: const Padding(padding: EdgeInsets.symmetric(horizontal: 4), child: Icon(Icons.visibility_off, size: 14, color: G.textDim)))),
                        MenuButton(items: () => sceneMenu(h), child: const SizedBox(width: 24, height: 22, child: Icon(Icons.more_vert, size: 15, color: G.textDim))),
                      ]),
                    ),
                  ),
                  Expanded(
                    child: DragTarget<DragPayload>(
                      onWillAcceptWithDetails: (d) => true,
                      onMove: (_) { if (!emptyDrop) setState(() => emptyDrop = true); },
                      onLeave: (_) => setState(() => emptyDrop = false),
                      onAcceptWithDetails: (d) { setState(() => emptyDrop = false); drop(d.data, null, 'in'); },
                      builder: (ctx, cand, rej) => Container(
                        decoration: BoxDecoration(border: Border.all(color: emptyDrop && cand.isNotEmpty ? G.accentHi : Colors.transparent)),
                        child: ContextMenuArea(
                          items: () => [MI('Create', children: createMenu(null)), MI('Paste', enabled: Core.I.state.value.hasClipboard, onTap: () => Core.I.send('paste', {}))],
                          onTap: () => Core.I.send('select', {'sid': null}),
                          child: ListView.builder(
                            controller: scroll,
                            itemExtent: rowH,
                            itemCount: rows.length + 4,
                            itemBuilder: (ctx, i) {
                              if (i >= rows.length) return const SizedBox(height: rowH);
                              final r = rows[i];
                              final selected = sels.contains(r.node.id) || r.node.id == active;
                              return _HierRow(
                                key: ValueKey(r.node.id),
                                row: r,
                                selected: selected,
                                active: r.node.id == active,
                                multi: st.multi,
                                sels: sels.length > 1 && selected ? sels.toList() : const [],
                                expanded: expanded.contains(r.node.id),
                                onToggle: () => setState(() => expanded.contains(r.node.id) ? expanded.remove(r.node.id) : expanded.add(r.node.id)),
                                onTap: () => Core.I.send('select', st.multi ? {'sid': r.node.id, 'toggle': true} : {'sid': r.node.id}),
                                onDoubleTap: () => Core.I.send('frame', {'sid': r.node.id}),
                                menu: () => rowMenu(r.node, h),
                                onDrop: (p, zone) => drop(p, r.node.id, zone),
                              );
                            },
                          ),
                        ),
                      ),
                    ),
                  ),
                ]);
              },
            ),
          ),
        ),
      ]),
    );
  }
}

class _HierRow extends StatefulWidget {
  const _HierRow({super.key, required this.row, required this.selected, required this.active, required this.multi, required this.sels, required this.expanded, required this.onToggle, required this.onTap, required this.onDoubleTap, required this.menu, required this.onDrop});
  final _Row row;
  final bool selected;
  final bool active;
  final bool multi;
  final List<String> sels;
  final bool expanded;
  final VoidCallback onToggle;
  final VoidCallback onTap;
  final VoidCallback onDoubleTap;
  final List<MI> Function() menu;
  final void Function(DragPayload p, String zone) onDrop;
  @override
  State<_HierRow> createState() => _HierRowState();
}

class _HierRowState extends State<_HierRow> {
  final ctl = MenuController();
  List<MI> items = const [];
  Offset? down;
  double moved = 0;
  int lastTap = 0;
  String? zone;

  void openMenu() {
    setState(() => items = widget.menu());
    final p = down;
    WidgetsBinding.instance.addPostFrameCallback((_) { if (mounted) ctl.open(position: p); });
  }

  String zoneAt(Offset global) {
    final box = context.findRenderObject() as RenderBox?;
    if (box == null) return 'in';
    final y = box.globalToLocal(global).dy / box.size.height;
    return y < 0.28 ? 'above' : y > 0.72 ? 'below' : 'in';
  }

  @override
  Widget build(BuildContext context) {
    final n = widget.row.node;
    final color = !n.active ? G.textOff : n.prefab || n.model ? G.prefab : n.part ? const Color(0xFF9DB4CC) : G.text;
    final z = zone;
    final row = Container(
      decoration: BoxDecoration(
        color: widget.selected ? (widget.active ? G.sel : const Color(0xFF29496A)) : (z == 'in' ? const Color(0xFF35506A) : null),
        border: Border(
          top: BorderSide(color: z == 'above' ? G.accentHi : Colors.transparent, width: 2),
          bottom: BorderSide(color: z == 'below' ? G.accentHi : Colors.transparent, width: 2),
        ),
      ),
      child: Row(children: [
        // scene visibility (eye) and picking (hand), like Unity's left strip
        GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () => Core.I.send('toggleHidden', {'sid': n.id}),
          child: SizedBox(width: 17, child: n.hidden ? const Icon(Icons.visibility_off, size: 13, color: G.textDim) : (widget.selected ? const Icon(Icons.visibility, size: 12, color: Color(0xFF6F8FB0)) : null)),
        ),
        GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () => Core.I.send('togglePickable', {'sid': n.id}),
          child: SizedBox(width: 15, child: n.unpickable ? const Icon(Icons.do_not_touch, size: 12, color: G.textDim) : (widget.selected ? const Icon(Icons.touch_app_outlined, size: 12, color: Color(0xFF6F8FB0)) : null)),
        ),
        SizedBox(width: widget.row.depth * 13.0),
        SizedBox(
          width: 16,
          child: n.children.isEmpty
              ? null
              : GestureDetector(behavior: HitTestBehavior.opaque, onTap: widget.onToggle, child: Icon(widget.expanded ? Icons.arrow_drop_down : Icons.arrow_right, size: 18, color: G.textDim)),
        ),
        Icon(n.prefab || n.model ? Icons.view_in_ar : n.part ? Icons.share_outlined : Icons.view_in_ar_outlined, size: n.part ? 12 : 14, color: n.active ? (n.prefab || n.model ? G.prefab : n.part ? const Color(0xFF7F96AE) : const Color(0xFFBDBDBD)) : G.textOff),
        const SizedBox(width: 5),
        Expanded(child: Text(n.name, style: G.t(color: widget.selected ? G.textHi : color), overflow: TextOverflow.ellipsis, maxLines: 1)),
        if (n.prefab) const Padding(padding: EdgeInsets.only(right: 6), child: Icon(Icons.chevron_right, size: 14, color: G.prefab)),
      ]),
    );
    return MenuAnchor(
      controller: ctl,
      menuChildren: buildMenu(items),
      child: DragTarget<DragPayload>(
        onWillAcceptWithDetails: (d) => d.data.isAsset || d.data.kind == 'kit' || (d.data.sid != n.id && !d.data.sids.contains(n.id)),
        onMove: (d) { final zz = zoneAt(d.offset); if (zz != zone) setState(() => zone = zz); },
        onLeave: (_) => setState(() => zone = null),
        onAcceptWithDetails: (d) { final zz = zone ?? zoneAt(d.offset); setState(() => zone = null); widget.onDrop(d.data, d.data.isAsset && zz != 'in' ? zz : zz); },
        builder: (ctx, cand, rej) => Listener(
          onPointerDown: (e) { down = e.localPosition; moved = 0; },
          onPointerMove: (e) { moved += e.delta.distance; },
          child: LongPressDraggable<DragPayload>(
            data: DragPayload.go(n.id, n.name, sids: widget.sels),
            dragAnchorStrategy: pointerDragAnchorStrategy,
            delay: const Duration(milliseconds: 380),
            hapticFeedbackOnStart: true,
            feedback: dragFeedback(widget.sels.length > 1 ? '${widget.sels.length} objects' : n.name, Icons.view_in_ar_outlined),
            onDragStarted: () { if (!widget.selected) widget.onTap(); },
            onDragEnd: (d) { if (!d.wasAccepted && moved < 14) openMenu(); },
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () {
                final now = DateTime.now().millisecondsSinceEpoch;
                if (now - lastTap < 350 && widget.selected && !widget.multi) widget.onDoubleTap();
                lastTap = now;
                widget.onTap();
              },
              onSecondaryTapDown: (d) { down = d.localPosition; openMenu(); },
              child: row,
            ),
          ),
        ),
      ),
    );
  }
}
