import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'core.dart';
import 'theme.dart';
import 'widgets.dart';

/// A small Profiler: CPU (scripts, physics, rendering), Rendering and Memory modules, sampled by
/// the engine a few times per second while the window is open.
class ProfilerPanel extends StatefulWidget {
  const ProfilerPanel({super.key});
  @override
  State<ProfilerPanel> createState() => _ProfilerPanelState();
}

class _ProfilerPanelState extends State<ProfilerPanel> {
  final samples = <Map<String, dynamic>>[];
  late final StreamSubscription sub;
  int module = 0;
  bool recording = true;
  int? picked; // index of the sample shown in the details

  static const modules = ['CPU Usage', 'Rendering', 'Memory'];
  static const cScripts = Color(0xFF4D8CF0), cPhysics = Color(0xFFE8A33D), cRender = Color(0xFF7FD136), cOther = Color(0xFF9A9A9A);

  @override
  void initState() {
    super.initState();
    Core.I.send('profiler', {'on': true});
    sub = Core.I.events.stream.listen((m) {
      if (m['t'] != 'prof' || !recording || !mounted) return;
      setState(() {
        samples.add(m);
        if (samples.length > 180) samples.removeAt(0);
        if (picked != null) picked = math.max(0, picked! - (samples.length >= 180 ? 1 : 0));
      });
    });
  }

  @override
  void dispose() {
    sub.cancel();
    Core.I.send('profiler', {'on': false});
    super.dispose();
  }

  double n(Map<String, dynamic> m, String k) => (m[k] as num?)?.toDouble() ?? 0;

  @override
  Widget build(BuildContext context) {
    final cur = samples.isEmpty ? null : samples[picked ?? samples.length - 1];
    return Container(
      color: G.panel,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        PanelBar(children: [
          GIconButton(recording ? Icons.fiber_manual_record : Icons.fiber_manual_record_outlined, on: recording, color: const Color(0xFFE05A4F), tooltip: recording ? 'Recording' : 'Paused', onTap: () => setState(() => recording = !recording)),
          GButton('Clear', height: 20, onTap: () => setState(() { samples.clear(); picked = null; })),
          const SizedBox(width: 8),
          Expanded(child: Text(cur == null ? 'Waiting for samples… press Play to profile your game.' : '${cur['playing'] == true ? 'Play mode' : 'Editor'}   ${n(cur, 'fps').toStringAsFixed(0)} FPS   CPU ${n(cur, 'cpu').toStringAsFixed(2)} ms', style: G.t(size: 11.5, color: G.textDim), overflow: TextOverflow.ellipsis)),
        ]),
        Expanded(
          child: LayoutBuilder(builder: (lctx, bc) {
            final listW = bc.maxWidth < 360 ? 86.0 : 120.0; // narrow panel (Tall layout): smaller module list
            return Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Container(
              width: listW,
              color: G.list,
              child: ListView(children: [
                for (var i = 0; i < modules.length; i++)
                  InkWell(
                    onTap: () => setState(() => module = i),
                    child: Container(height: 26, color: module == i ? G.sel : null, padding: const EdgeInsets.symmetric(horizontal: 8), alignment: Alignment.centerLeft, child: Text(modules[i], style: G.t(color: module == i ? G.textHi : G.text))),
                  ),
              ]),
            ),
            const VerticalDivider(width: 1, color: G.border),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Expanded(
                  child: GestureDetector(
                    onTapDown: (d) {
                      final box = context.findRenderObject() as RenderBox?;
                      if (box == null || samples.isEmpty) return;
                      final w = box.size.width - listW - 1;
                      final i = ((d.localPosition.dx / math.max(1, w)) * 180).floor() - (180 - samples.length);
                      setState(() => picked = i < 0 || i >= samples.length ? null : i);
                    },
                    child: CustomPaint(painter: _Chart(samples, module, picked), child: const SizedBox.expand()),
                  ),
                ),
                Container(height: 1, color: G.border),
                SizedBox(height: 58, child: cur == null ? const SizedBox() : _details(cur)),
              ]),
            ),
          ]);
          }),
        ),
      ]),
    );
  }

  Widget _details(Map<String, dynamic> m) {
    Widget item(Color c, String l, String v) => Padding(
          padding: const EdgeInsets.only(right: 14, bottom: 2),
          child: Row(mainAxisSize: MainAxisSize.min, children: [Container(width: 9, height: 9, color: c), const SizedBox(width: 5), Text('$l: ', style: G.t(size: 11.5, color: G.textDim)), Text(v, style: G.t(size: 11.5, color: G.textHi))]),
        );
    final items = switch (module) {
      0 => [item(cScripts, 'Scripts', '${n(m, 'scripts').toStringAsFixed(2)} ms'), item(cPhysics, 'Physics', '${n(m, 'physics').toStringAsFixed(2)} ms'), item(cRender, 'Rendering', '${n(m, 'render').toStringAsFixed(2)} ms'), item(cOther, 'Frame', '${n(m, 'cpu').toStringAsFixed(2)} ms (${n(m, 'fps').toStringAsFixed(0)} FPS)')],
      1 => [item(cRender, 'Draw Calls', '${n(m, 'calls').toInt()}'), item(cScripts, 'Triangles', _k(n(m, 'tris'))), item(cPhysics, 'Textures', '${n(m, 'textures').toInt()}'), item(cOther, 'Meshes', '${n(m, 'geometries').toInt()}')],
      _ => [item(cScripts, 'Script Heap', n(m, 'heap') > 0 ? '${n(m, 'heap').toStringAsFixed(1)} MB' : 'n/a'), item(cRender, 'GameObjects', '${n(m, 'gos').toInt()}'), item(cPhysics, 'Textures', '${n(m, 'textures').toInt()}'), item(cOther, 'Meshes', '${n(m, 'geometries').toInt()}')],
    };
    return Padding(padding: const EdgeInsets.all(8), child: Wrap(children: items));
  }

  static String _k(double v) => v >= 1e6 ? '${(v / 1e6).toStringAsFixed(2)}M' : v >= 1e3 ? '${(v / 1e3).toStringAsFixed(1)}k' : '${v.toInt()}';
}

class _Chart extends CustomPainter {
  _Chart(this.s, this.module, this.picked);
  final List<Map<String, dynamic>> s;
  final int module;
  final int? picked;
  double n(Map<String, dynamic> m, String k) => (m[k] as num?)?.toDouble() ?? 0;
  @override
  void paint(Canvas c, Size size) {
    c.drawRect(Offset.zero & size, Paint()..color = const Color(0xFF262626));
    if (s.isEmpty) return;
    const slots = 180;
    final dx = size.width / slots;
    final off = slots - s.length;
    List<List<double>> series;
    List<Color> colors;
    switch (module) {
      case 0:
        series = [for (final m in s) [n(m, 'scripts'), n(m, 'physics'), n(m, 'render')]];
        colors = const [Color(0xFF4D8CF0), Color(0xFFE8A33D), Color(0xFF7FD136)];
        break;
      case 1:
        series = [for (final m in s) [n(m, 'calls')]];
        colors = const [Color(0xFF7FD136)];
        break;
      default:
        series = [for (final m in s) [n(m, 'heap') > 0 ? n(m, 'heap') : n(m, 'gos')]];
        colors = const [Color(0xFF4D8CF0)];
    }
    var top = 1.0;
    for (final r in series) { top = math.max(top, r.fold<double>(0, (a, b) => a + b)); }
    if (module == 0) {
      for (final target in [16.7, 33.3, 66.7]) { if (top < target * 1.2) { top = target * 1.2; break; } }
    }
    top *= 1.1;
    double y(double v) => size.height - v / top * size.height;
    // stacked areas
    for (var k = colors.length - 1; k >= 0; k--) {
      final path = Path()..moveTo(off * dx, size.height);
      for (var i = 0; i < series.length; i++) {
        var v = 0.0;
        for (var j = 0; j <= k; j++) { v += series[i][j]; }
        path.lineTo((off + i) * dx, y(v));
      }
      path.lineTo((off + series.length - 1) * dx, size.height);
      path.close();
      c.drawPath(path, Paint()..color = colors[k].withValues(alpha: 0.85));
    }
    // budget lines (60 / 30 FPS) for the CPU module
    final tp = Paint()..color = const Color(0xFF555555);
    void label(double v, String t) {
      if (v > top) return;
      c.drawLine(Offset(0, y(v)), Offset(size.width, y(v)), tp);
      final p = TextPainter(text: TextSpan(text: t, style: const TextStyle(fontSize: 9, color: Color(0xFF9A9A9A))), textDirection: TextDirection.ltr)..layout();
      p.paint(c, Offset(3, y(v) - 11));
    }
    if (module == 0) { label(16.7, '16ms (60 FPS)'); label(33.3, '33ms (30 FPS)'); } else { label(top / 1.1, top / 1.1 >= 100 ? (top / 1.1).toStringAsFixed(0) : (top / 1.1).toStringAsFixed(1)); }
    final pk = picked;
    if (pk != null) {
      final x = (off + pk) * dx;
      c.drawLine(Offset(x, 0), Offset(x, size.height), Paint()..color = Colors.white..strokeWidth = 1);
    }
  }

  @override
  bool shouldRepaint(_Chart o) => true;
}
