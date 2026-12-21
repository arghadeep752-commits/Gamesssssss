import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';

import 'core.dart';
import 'theme.dart';
import 'widgets.dart';

const aspects = <(String, String)>[
  ('free', 'Free Aspect'),
  ('16:9', '16:9 Landscape'),
  ('19.5:9', '19.5:9 Landscape (phone)'),
  ('9:16', '9:16 Portrait'),
  ('9:19.5', '9:19.5 Portrait (phone)'),
  ('4:3', '4:3'),
  ('3:4', '3:4'),
];
const drawModes = <(String, String)>[('shaded', 'Shaded'), ('wireframe', 'Wireframe'), ('shadedWireframe', 'Shaded Wireframe')];

/// Scene / Game view: tabs, the view toolbar, the tool overlays and the WebView that renders the engine.
class ViewportPanel extends StatefulWidget {
  const ViewportPanel({super.key, required this.onLighting, this.onDoubleTapTab, this.maximized = false});
  final VoidCallback onLighting;
  final VoidCallback? onDoubleTapTab;
  final bool maximized;
  @override
  State<ViewportPanel> createState() => _ViewportPanelState();
}

class _ViewportPanelState extends State<ViewportPanel> {
  BuildContext? dropCtx;

  Widget tab(String label, IconData icon, bool active, VoidCallback onTap) => GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        onDoubleTap: widget.onDoubleTapTab,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 9),
          decoration: BoxDecoration(
            color: active ? G.panel : G.tabOff,
            border: Border(top: BorderSide(color: active ? const Color(0xFF5A5A5A) : Colors.transparent, width: 1), right: const BorderSide(color: G.border)),
          ),
          child: Row(children: [
            Icon(icon, size: 13, color: active ? G.text : G.textDim),
            const SizedBox(width: 5),
            Text(label, style: G.t(size: 12, color: active ? G.textHi : G.textDim, weight: active ? FontWeight.w500 : FontWeight.w400)),
          ]),
        ),
      );

  List<Widget> sceneChips(EditorState st, bool narrow) {
    final s = Core.I.send;
    void pref(String k, Object v) => s('setPref', {'key': k, 'value': v});
    final dm = st.prefStr('drawMode', 'shaded');
    final lit = st.pref('sceneLighting', true), fx = st.pref('sceneFx', true);
    final fov = st.prefNum('sceneFov', 60);
    final icon = st.prefNum('iconSize', 1);
    return [
      _MenuChip(icon: dm == 'shaded' ? Icons.circle : dm == 'wireframe' ? Icons.blur_circular : Icons.radio_button_checked, tip: 'Draw Mode: ${drawModes.firstWhere((m) => m.$1 == dm, orElse: () => drawModes.first).$2}', items: () => [
            for (final m in drawModes) MI(m.$2, checked: dm == m.$1, onTap: () => pref('drawMode', m.$1)),
          ]),
      _Chip('2D', on: st.is2D, onTap: () => s('set2D', {'on': !st.is2D})),
      _ChipIcon(lit ? Icons.lightbulb : Icons.lightbulb_outline, on: lit, tip: 'Scene Lighting', onTap: () => pref('sceneLighting', !lit)),
      _ChipIcon(Icons.wallpaper, on: fx, tip: 'Skybox, Fog and Effects', onTap: () => pref('sceneFx', !fx)),
      _MenuChip(icon: st.hiddenCount > 0 ? Icons.visibility_off : Icons.visibility_outlined, badge: st.hiddenCount, tip: 'Scene Visibility', items: () => [
            MI('Hide / Show Selection', enabled: st.selCount > 0, onTap: () => s('toggleHidden', {})),
            MI('Isolate Selection', enabled: st.selCount > 0, onTap: () => s('isolate')),
            MI(st.hiddenCount > 0 ? 'Show All (${st.hiddenCount} hidden)' : 'Show All', enabled: st.hiddenCount > 0, onTap: () => s('showAll')),
            const MI.sep(),
            MI('Toggle Picking of Selection', enabled: st.selCount > 0, onTap: () => s('togglePickable', {})),
          ]),
      _MenuChip(icon: Icons.videocam_outlined, tip: 'Scene Camera', items: () => [
            MI('Field of View', children: [for (final f in [30, 45, 60, 75, 90]) MI('$f°', checked: fov.round() == f, onTap: () => pref('sceneFov', f))]),
            MI('Camera Preview', checked: st.pref('cameraPreview', true), onTap: () => pref('cameraPreview', !st.pref('cameraPreview', true))),
            const MI.sep(),
            MI('Frame Selected', shortcut: 'F', enabled: st.selCount > 0, onTap: () => s('frame', {})),
            MI('Align View to Selected', enabled: st.selCount > 0, onTap: () => s('alignViewToSelected', {})),
            const MI.sep(),
            MI('Lighting Settings...', onTap: widget.onLighting),
          ]),
      _MenuChip(icon: Icons.category_outlined, label: narrow ? null : 'Gizmos', on: st.pref('gizmos', true), tip: 'Gizmos', items: () => [
            MI('Show Gizmos', checked: st.pref('gizmos', true), onTap: () => pref('gizmos', !st.pref('gizmos', true))),
            MI('Show Grid', checked: st.pref('grid', true), onTap: () => pref('grid', !st.pref('grid', true))),
            MI('Grid Plane', children: [for (final a in ['X', 'Y', 'Z']) MI(a, checked: st.prefStr('gridAxis', 'Y') == a, onTap: () => pref('gridAxis', a))]),
            const MI.sep(),
            MI('Selection Outline', checked: st.pref('selOutline', true), onTap: () => pref('selOutline', !st.pref('selOutline', true))),
            MI('Selection Wire', checked: st.pref('selWire'), onTap: () => pref('selWire', !st.pref('selWire'))),
            MI('3D Icons', children: [for (final e in const [('Small', 0.7), ('Normal', 1.0), ('Large', 1.5)]) MI(e.$1, checked: (icon - e.$2).abs() < 0.05, onTap: () => pref('iconSize', e.$2))]),
          ]),
      _ChipIcon(Icons.center_focus_strong_outlined, on: false, tip: 'Frame Selected (F)', onTap: () => s('frame', {})),
      const SizedBox(width: 3),
    ];
  }

  List<Widget> gameChips(EditorState st, bool narrow) {
    final s = Core.I.send;
    void pref(String k, Object v) => s('setPref', {'key': k, 'value': v});
    final aspect = '${st.prefs['aspect'] ?? 'free'}';
    final ai = aspects.indexWhere((a) => a.$1 == aspect);
    final mute = st.pref('muteAudio');
    return [
      SizedBox(width: narrow ? 84 : 104, height: 20, child: GDropdown(height: 20, options: aspects.map((a) => a.$2).toList(), index: ai < 0 ? 0 : ai, label: ai <= 0 ? (narrow ? 'Free' : 'Free Aspect') : aspects[ai].$1, onSelect: (i) => pref('aspect', aspects[i].$1))),
      const SizedBox(width: 2),
      _ChipIcon(Icons.fullscreen, on: st.pref('maximizeOnPlay'), tip: 'Maximize On Play', onTap: () => pref('maximizeOnPlay', !st.pref('maximizeOnPlay'))),
      _ChipIcon(mute ? Icons.volume_off : Icons.volume_up_outlined, on: mute, tip: 'Mute Audio', onTap: () => pref('muteAudio', !mute)),
      _ChipIcon(Icons.bar_chart, on: st.pref('stats'), tip: 'Stats', onTap: () => pref('stats', !st.pref('stats'))),
      _ChipIcon(Icons.crop_free, on: st.pref('uiHandles', true), tip: 'Gizmos (UI editing handles)', onTap: () => pref('uiHandles', !st.pref('uiHandles', true))),
      const SizedBox(width: 3),
    ];
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<EditorState>(
      valueListenable: Core.I.state,
      builder: (ctx, st, _) {
        final scene = st.mode == 'scene';
        final s = Core.I.send;
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Container(
            height: 24,
            color: G.tabStrip,
            child: Row(children: [
              tab('Scene', Icons.grid_4x4, scene, () => s('setMode', {'mode': 'scene'})),
              tab('Game', Icons.sports_esports_outlined, !scene, () => s('setMode', {'mode': 'game'})),
              Expanded(
                child: LayoutBuilder(builder: (lctx, box) {
                  // Like Unity, the view options sit on the right. When the view is narrow the
                  // labels collapse to icons; anything that still doesn't fit scrolls, with a fade.
                  final narrow = box.maxWidth < (scene ? 300 : 230);
                  final chips = Row(mainAxisSize: MainAxisSize.min, children: scene ? sceneChips(st, narrow) : gameChips(st, narrow));
                  return ShaderMask(
                    blendMode: BlendMode.dstIn,
                    shaderCallback: (r) => const LinearGradient(colors: [Color(0x00000000), Color(0xFF000000)], stops: [0, 1]).createShader(Rect.fromLTWH(0, 0, 14, r.height)),
                    child: Align(
                      alignment: Alignment.centerRight,
                      child: SingleChildScrollView(scrollDirection: Axis.horizontal, reverse: true, padding: const EdgeInsets.only(left: 10), child: chips),
                    ),
                  );
                }),
              ),
            ]),
          ),
          Expanded(
            child: Stack(children: [
              Positioned.fill(
                child: DragTarget<DragPayload>(
                  onWillAcceptWithDetails: (d) => (d.data.isAsset || d.data.kind == 'kit') && !st.playing,
                  onAcceptWithDetails: (d) {
                    final box = dropCtx?.findRenderObject() as RenderBox?;
                    if (box == null) return;
                    final l = box.globalToLocal(d.offset);
                    Core.I.send('dropOnScene', {'x': l.dx, 'y': l.dy, 'payload': d.data.toJson()});
                  },
                  builder: (dctx, cand, rej) {
                    dropCtx = dctx;
                    return Stack(children: [
                      const Positioned.fill(child: EngineView()),
                      if (cand.isNotEmpty) Positioned.fill(child: IgnorePointer(child: DecoratedBox(decoration: BoxDecoration(border: Border.all(color: G.accentHi, width: 2))))),
                    ]);
                  },
                ),
              ),
              if (scene && !st.playing) Positioned(left: 6, top: 6, child: _Tools(st: st)),
              if (st.prefab != null && scene)
                Positioned(
                  left: 8, right: 8, bottom: 8,
                  child: Center(child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(color: const Color(0xDD24313F), borderRadius: BorderRadius.circular(3)),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      const Icon(Icons.view_in_ar, size: 14, color: G.prefab),
                      const SizedBox(width: 6),
                      Flexible(child: Text('Prefab Mode: ${st.prefab}', style: G.t(color: G.textHi), overflow: TextOverflow.ellipsis)),
                      const SizedBox(width: 8),
                      GButton('Back to Scene', height: 20, onTap: () => s('closePrefab')),
                    ]),
                  )),
                ),
            ]),
          ),
        ]);
      },
    );
  }
}

/// The WebView with the engine (scene and game rendering, gizmos, play mode input).
class EngineView extends StatelessWidget {
  const EngineView({super.key});
  @override
  Widget build(BuildContext context) {
    final c = Core.I.web;
    if (c == null) return const ColoredBox(color: Color(0xFF303030));
    return WebViewWidget(
      controller: c,
      gestureRecognizers: <Factory<OneSequenceGestureRecognizer>>{Factory<OneSequenceGestureRecognizer>(() => EagerGestureRecognizer())},
    );
  }
}

/// Unity's Tools overlay (View, Move, Rotate, Scale, Rect, Transform) and Tool Settings
/// (Pivot/Center, Global/Local, increment snapping), laid out horizontally to save space.
class _Tools extends StatelessWidget {
  const _Tools({required this.st});
  final EditorState st;
  static BoxDecoration get box => BoxDecoration(color: const Color(0xE6383838), borderRadius: BorderRadius.circular(4), border: Border.all(color: G.border), boxShadow: const [BoxShadow(color: Colors.black38, blurRadius: 4)]);
  @override
  Widget build(BuildContext context) {
    final s = Core.I.send;
    void pref(String k, Object v) => s('setPref', {'key': k, 'value': v});
    Widget tool(String t, IconData ic, String tip) => GIconButton(ic, on: st.tool == t, tooltip: tip, width: 27, height: 25, size: 16, onTap: () => s('setTool', {'tool': t}));
    final center = st.prefStr('pivotMode', 'pivot') == 'center';
    final snap = st.pref('snap');
    return Row(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      Container(
        padding: const EdgeInsets.all(1.5),
        decoration: box,
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          tool('hand', Icons.pan_tool_outlined, 'View Tool (Q)'),
          tool('move', Icons.open_with, 'Move Tool (W)'),
          tool('rotate', Icons.rotate_right, 'Rotate Tool (E)'),
          tool('scale', Icons.open_in_full, 'Scale Tool (R)'),
          tool('rect', Icons.crop_free, 'Rect Tool (T)'),
          tool('transform', Icons.control_camera, 'Transform Tool (Y)'),
        ]),
      ),
      const SizedBox(width: 4),
      Container(
        padding: const EdgeInsets.all(1.5),
        decoration: box,
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          GIconButton(center ? Icons.filter_center_focus : Icons.adjust, tooltip: center ? 'Center: handle at the bounds centre' : 'Pivot: handle at the pivot', width: 27, height: 25, size: 16, onTap: () => pref('pivotMode', center ? 'pivot' : 'center')),
          GIconButton(st.space == 'global' ? Icons.public : Icons.my_location, tooltip: st.space == 'global' ? 'Global' : 'Local', width: 27, height: 25, size: 16, onTap: () => s('setSpace', {'space': st.space == 'global' ? 'local' : 'global'})),
          _SnapButton(st: st, on: snap),
        ]),
      ),
    ]);
  }
}

/// Increment snapping: tap toggles it, long-press (or the arrow) picks the increments.
class _SnapButton extends StatelessWidget {
  const _SnapButton({required this.st, required this.on});
  final EditorState st;
  final bool on;
  @override
  Widget build(BuildContext context) {
    final inc = st.snapInc;
    void setInc(String k, num v) => Core.I.send('setPref', {'key': 'snapInc', 'value': {k: v}});
    num cur(String k, num d) => (inc[k] as num?) ?? d;
    final items = <MI>[
      MI(on ? 'Turn Snapping Off' : 'Turn Snapping On', onTap: () => Core.I.send('setPref', {'key': 'snap', 'value': !on})),
      const MI.sep(),
      MI('Move: ${cur('move', 0.25)}', children: [for (final v in [0.05, 0.1, 0.25, 0.5, 1, 2]) MI('$v', checked: cur('move', 0.25) == v, onTap: () => setInc('move', v))]),
      MI('Rotate: ${cur('rotate', 15)}°', children: [for (final v in [5, 10, 15, 30, 45, 90]) MI('$v°', checked: cur('rotate', 15) == v, onTap: () => setInc('rotate', v))]),
      MI('Scale: ${cur('scale', 0.1)}', children: [for (final v in [0.01, 0.05, 0.1, 0.25, 0.5, 1]) MI('$v', checked: cur('scale', 0.1) == v, onTap: () => setInc('scale', v))]),
    ];
    return MenuAnchor(
      menuChildren: buildMenu(items),
      builder: (ctx, ctl, _) => GestureDetector(
        onLongPress: () => ctl.open(),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          GIconButton(Icons.straighten, on: on, tooltip: on ? 'Increment snapping: on (long-press for increments)' : 'Increment snapping: off (long-press for increments)', width: 27, height: 25, size: 16,
              onTap: () => Core.I.send('setPref', {'key': 'snap', 'value': !on})),
          InkWell(onTap: () => ctl.isOpen ? ctl.close() : ctl.open(), child: const SizedBox(width: 12, height: 25, child: Icon(Icons.arrow_drop_down, size: 14, color: G.textDim))),
        ]),
      ),
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip(this.label, {required this.on, required this.onTap});
  final String label;
  final bool on;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 2),
        child: InkWell(
          onTap: onTap,
          child: Container(
            height: 19,
            padding: const EdgeInsets.symmetric(horizontal: 7),
            alignment: Alignment.center,
            decoration: BoxDecoration(color: on ? const Color(0xFF4F6E8E) : const Color(0xFF3F3F3F), borderRadius: BorderRadius.circular(3)),
            child: Text(label, style: G.t(size: 11.5, color: on ? G.textHi : G.text)),
          ),
        ),
      );
}

class _ChipIcon extends StatelessWidget {
  const _ChipIcon(this.icon, {required this.on, required this.onTap, required this.tip});
  final IconData icon;
  final bool on;
  final VoidCallback onTap;
  final String tip;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 1),
        child: GIconButton(icon, on: on, tooltip: tip, onTap: onTap, width: 26, height: 19, size: 14),
      );
}

/// A view-toolbar button that opens a menu (draw mode, visibility, camera, gizmos).
class _MenuChip extends StatelessWidget {
  const _MenuChip({required this.icon, required this.items, required this.tip, this.label, this.on = false, this.badge = 0});
  final IconData icon;
  final List<MI> Function() items;
  final String tip;
  final String? label;
  final bool on;
  final int badge;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 1),
        child: MenuButton(
          items: items,
          tooltip: tip,
          child: Container(
            height: 19,
            padding: const EdgeInsets.only(left: 5, right: 1),
            decoration: BoxDecoration(color: on ? const Color(0xFF4F6E8E) : const Color(0xFF3F3F3F), borderRadius: BorderRadius.circular(3)),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(icon, size: 14, color: on ? G.textHi : G.text),
              if (label != null) ...[const SizedBox(width: 4), Text(label!, style: G.t(size: 11.5, color: on ? G.textHi : G.text))],
              if (badge > 0) ...[const SizedBox(width: 2), Text('$badge', style: G.t(size: 10, color: G.warn))],
              const Icon(Icons.arrow_drop_down, size: 13, color: G.textDim),
            ]),
          ),
        ),
      );
}
