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

/// Scene / Game view: tabs, view options and the WebView that renders the engine.
class ViewportPanel extends StatelessWidget {
  const ViewportPanel({super.key, required this.onLighting, this.onDoubleTapTab, this.maximized = false});
  final VoidCallback onLighting;
  final VoidCallback? onDoubleTapTab;
  final bool maximized;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<EditorState>(
      valueListenable: Core.I.state,
      builder: (ctx, st, _) {
        final scene = st.mode == 'scene';
        final s = Core.I.send;
        void pref(String k, Object v) => s('setPref', {'key': k, 'value': v});
        final aspect = '${st.prefs['aspect'] ?? 'free'}';
        final ai = aspects.indexWhere((a) => a.$1 == aspect);
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          PanelTabs(
            tabs: const [('Scene', Icons.grid_4x4), ('Game', Icons.sports_esports_outlined)],
            active: scene ? 0 : 1,
            onTab: (i) => s('setMode', {'mode': i == 0 ? 'scene' : 'game'}),
            onDoubleTap: (_) => onDoubleTapTab?.call(),
            trailing: scene
                ? [
                    _Chip('2D', on: st.is2D, onTap: () => s('set2D', {'on': !st.is2D})),
                    _ChipIcon(Icons.grid_on, on: st.pref('grid', true), tip: 'Grid', onTap: () => pref('grid', !st.pref('grid', true))),
                    _ChipIcon(Icons.category_outlined, on: st.pref('gizmos', true), tip: 'Gizmos', onTap: () => pref('gizmos', !st.pref('gizmos', true))),
                    _ChipIcon(Icons.videocam_outlined, on: st.pref('cameraPreview', true), tip: 'Camera preview', onTap: () => pref('cameraPreview', !st.pref('cameraPreview', true))),
                    _ChipIcon(Icons.wb_sunny_outlined, on: false, tip: 'Lighting', onTap: onLighting),
                    _ChipIcon(Icons.center_focus_strong_outlined, on: false, tip: 'Frame Selected (F)', onTap: () => s('frame', {})),
                    const SizedBox(width: 4),
                  ]
                : [
                    Flexible(child: SizedBox(width: 120, height: 20, child: GDropdown(height: 20, options: aspects.map((a) => a.$2).toList(), index: ai < 0 ? 0 : ai, label: ai <= 0 ? 'Free Aspect' : aspects[ai].$1, onSelect: (i) => pref('aspect', aspects[i].$1)))),
                    const SizedBox(width: 2),
                    _ChipIcon(Icons.fullscreen, on: st.pref('maximizeOnPlay'), tip: 'Maximize On Play', onTap: () => pref('maximizeOnPlay', !st.pref('maximizeOnPlay'))),
                    _ChipIcon(Icons.bar_chart, on: st.pref('stats'), tip: 'Stats', onTap: () => pref('stats', !st.pref('stats'))),
                    const SizedBox(width: 4),
                  ],
          ),
          Expanded(
            child: Stack(children: [
              const Positioned.fill(child: EngineView()),
              if (scene && !st.playing) Positioned(left: 6, top: 6, child: _ToolPalette(st: st)),
              if (st.prefab != null && scene)
                Positioned(
                  left: 52, right: 90, top: 6,
                  child: Center(child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(color: const Color(0xDD24313F), borderRadius: BorderRadius.circular(3)),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      const Icon(Icons.view_in_ar, size: 14, color: G.prefab),
                      const SizedBox(width: 6),
                      Text('Prefab Mode: ${st.prefab}', style: G.t(color: G.textHi)),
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

class _ToolPalette extends StatelessWidget {
  const _ToolPalette({required this.st});
  final EditorState st;
  @override
  Widget build(BuildContext context) {
    Widget tool(String t, IconData ic, String tip) => GIconButton(ic, on: st.tool == t, tooltip: tip, width: 30, height: 28, size: 17, onTap: () => Core.I.send('setTool', {'tool': t}));
    return Container(
      padding: const EdgeInsets.all(2),
      decoration: BoxDecoration(color: const Color(0xE6383838), borderRadius: BorderRadius.circular(4), border: Border.all(color: G.border), boxShadow: const [BoxShadow(color: Colors.black38, blurRadius: 4)]),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        tool('hand', Icons.pan_tool_outlined, 'View Tool (Q)'),
        tool('move', Icons.open_with, 'Move Tool (W)'),
        tool('rotate', Icons.rotate_right, 'Rotate Tool (E)'),
        tool('scale', Icons.open_in_full, 'Scale Tool (R)'),
        Container(height: 1, width: 24, color: G.border, margin: const EdgeInsets.symmetric(vertical: 2)),
        GIconButton(st.space == 'global' ? Icons.public : Icons.my_location, tooltip: st.space == 'global' ? 'Global' : 'Local', width: 30, height: 28, size: 16,
            onTap: () => Core.I.send('setSpace', {'space': st.space == 'global' ? 'local' : 'global'})),
      ]),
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
