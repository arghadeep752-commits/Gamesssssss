import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'core.dart';
import 'dialogs.dart';
import 'theme.dart';
import 'widgets.dart';

/// Unity's Animation window: clip selector, Preview / Record, playback, the property list with
/// values and key buttons, and a Dopesheet / Curves timeline. Edits go to the .anim clip.
class AnimationPanel extends StatefulWidget {
  const AnimationPanel({super.key});
  @override
  State<AnimationPanel> createState() => _AnimationPanelState();
}

const _rowH = 20.0;
const _keyRed = Color(0xFFE05A4F);
const _recordTint = Color(0x22E05A4F);

class _Group {
  _Group(this.label, this.props);
  final String label;
  final List<Map<String, dynamic>> props;
}

class _AnimationPanelState extends State<AnimationPanel> {
  double pps = 200; // pixels per second
  double viewStart = 0; // seconds at the left edge
  bool curves = false;
  final open = <String>{};
  final sel = <String>{}; // selected keys: "<bindingKey>@<t>"
  double dragDt = 0; // live offset while dragging keys
  bool draggingKeys = false;
  String? curveGroup; // the group shown in the Curves view
  double lastW = 0;
  bool fitted = false;
  double _zPps = 200, _zView = 0, _zFocus = 0; // pinch / pan start

  @override
  void initState() {
    super.initState();
    Core.I.call('anim', {'op': 'open'});
  }

  @override
  void dispose() {
    Core.I.send('anim', {'op': 'close'});
    super.dispose();
  }

  void op(String o, [Map<String, dynamic> a = const {}]) => Core.I.send('anim', {'op': o, ...a});

  static String keyId(String k, double t) => '$k@${t.toStringAsFixed(4)}';
  static (String, double) parseKey(String s) {
    final i = s.lastIndexOf('@');
    return (s.substring(0, i), double.parse(s.substring(i + 1)));
  }

  List<_Group> groups(List<Map<String, dynamic>> props) {
    final out = <_Group>[];
    for (final p in props) {
      final g = '${p['group']}';
      if (out.isNotEmpty && out.last.label == g) {
        out.last.props.add(p);
      } else {
        out.add(_Group(g, [p]));
      }
    }
    return out;
  }

  String fmtTime(double t, int fr) {
    final f = (t * fr).round();
    return '${f ~/ fr}:${(f % fr).toString().padLeft(fr >= 100 ? 3 : 2, '0')}';
  }

  Future<void> createClip(Map<String, dynamic> a) async {
    final sel = a['sel'] as Map?;
    final base = a['root'] != null ? '${(a['root'] as Map)['name']}' : (sel != null ? '${sel['name']}' : 'New Animation');
    final n = await promptDialog(context, 'Create New Animation', value: base, hint: 'Clip name (saved in Assets/Animations)');
    if (n != null && n.trim().isNotEmpty) op('createClip', {'name': n.trim()});
  }

  Future<void> addProperty() async {
    final r = await Core.I.call('anim', {'op': 'propList'});
    if (!mounted || r is! List) return;
    final rows = <(String, String, String, String)>[]; // path, type, base, label
    final items = <PickItem>[];
    for (final o in r) {
      final m = Map<String, dynamic>.from(o as Map);
      final path = '${m['path']}';
      final owner = path.isEmpty ? '' : '${m['name']} : ';
      for (final it in (m['items'] as List)) {
        final x = Map<String, dynamic>.from(it as Map);
        if (x['added'] == true) continue;
        rows.add((path, '${x['type']}', '${x['base']}', '${x['label']}'));
        items.add(PickItem('$owner${x['label']}', sub: path.isEmpty ? 'this object' : path, icon: x['type'] == 'Transform' || x['type'] == 'RectTransform' ? 'transform' : x['type'] == 'GameObject' ? 'cube' : 'script'));
      }
    }
    if (items.isEmpty) { showToast('All properties are already animated'); return; }
    final i = await pickDialog(context, 'Add Property', items);
    if (i != null) op('addProp', {'path': rows[i].$1, 'type': rows[i].$2, 'base': rows[i].$3});
  }

  Future<void> editEvent(Map<String, dynamic> a, int index) async {
    final ev = Map<String, dynamic>.from(((a['events'] as List)[index]) as Map);
    final methods = await Core.I.call('anim', {'op': 'methods'});
    if (!mounted) return;
    final fn = TextEditingController(text: '${ev['fn'] ?? ''}');
    final param = TextEditingController(text: '${ev['p'] ?? ''}');
    final names = methods is List ? methods.map((x) => '$x').toList() : <String>[];
    await showWin<void>(context, StatefulBuilder(builder: (ctx, setS) => GWindow(
      title: 'Animation Event',
      width: 380,
      icon: Icons.flag_outlined,
      actions: [
        GButton('Delete', onTap: () { op('delEvent', {'i': index}); Navigator.of(ctx).pop(); }),
        GButton('OK', primary: true, onTap: () { op('setEvent', {'i': index, 'fn': fn.text.trim(), 'p': param.text}); Navigator.of(ctx).pop(); }),
      ],
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text('Calls the function on every script of the animated object (SendMessage) at ${(ev['t'] as num).toStringAsFixed(3)} s.', style: G.t(size: 11.5, color: G.textDim)),
        const SizedBox(height: 8),
        Row(children: [SizedBox(width: 80, child: Text('Function', style: G.t())), Expanded(child: TextField(controller: fn, style: G.m(size: 12), decoration: const InputDecoration(isDense: true)))]),
        if (names.isNotEmpty) Wrap(spacing: 4, runSpacing: 4, children: [for (final n in names) InkWell(onTap: () => setS(() => fn.text = n), child: Container(padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2), decoration: BoxDecoration(color: const Color(0xFF3F3F3F), borderRadius: BorderRadius.circular(3)), child: Text(n, style: G.m(size: 11))))]),
        const SizedBox(height: 6),
        Row(children: [SizedBox(width: 80, child: Text('Parameter', style: G.t())), Expanded(child: TextField(controller: param, style: G.m(size: 12), decoration: const InputDecoration(isDense: true, hintText: 'optional')))]),
      ]),
    )));
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<Map<String, dynamic>?>(
      valueListenable: Core.I.anim,
      builder: (ctx, a, _) {
        if (a == null) return Container(color: G.panel, alignment: Alignment.center, child: Text('Loading…', style: G.t(color: G.textDim)));
        if (a['playMode'] == true) return _message('Animation editing is off in Play mode.', null);
        final root = a['root'] as Map?;
        final clips = ((a['clips'] as List?) ?? const []).map((x) => Map<String, dynamic>.from(x as Map)).toList();
        final selObj = a['sel'] as Map?;
        if (root == null || clips.isEmpty) {
          if (selObj == null) return _message('Select a GameObject in the Hierarchy or the Scene to animate it.', null);
          final who = root != null ? '${root['name']}' : '${selObj['name']}';
          return _message('To begin animating $who, create an Animation Clip${root == null ? ' and an Animator' : ''}.', GButton('Create', primary: true, icon: Icons.add, onTap: () => createClip(a)));
        }
        return LayoutBuilder(builder: (ctx, bc) {
          final leftW = (bc.maxWidth * 0.38).clamp(190.0, 300.0);
          return Container(
            color: a['record'] == true ? const Color(0xFF3A2A2A) : G.panel,
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              SizedBox(width: leftW, child: _left(a, clips, leftW < 250)),
              const VerticalDivider(width: 1, color: G.border),
              Expanded(child: _right(a)),
            ]),
          );
        });
      },
    );
  }

  Widget _message(String text, Widget? action) => Container(
        color: G.panel,
        padding: const EdgeInsets.all(12),
        alignment: Alignment.center,
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text(text, style: G.t(color: G.textDim), textAlign: TextAlign.center),
          if (action != null) ...[const SizedBox(height: 10), action],
        ]),
      );

  /* ------------------------------------------------------------------ left: toolbar + properties */
  Widget _left(Map<String, dynamic> a, List<Map<String, dynamic>> clips, bool narrow) {
    final fr = (a['frameRate'] as num?)?.toInt() ?? 60;
    final preview = a['preview'] == true, record = a['record'] == true, playing = a['playing'] == true;
    final clipIdx = clips.indexWhere((c) => c['guid'] == a['clip']);
    final props = ((a['props'] as List?) ?? const []).map((x) => Map<String, dynamic>.from(x as Map)).toList();
    final gs = groups(props);
    Widget btn(IconData ic, String tip, VoidCallback onTap, {bool on = false, Color? color}) => GIconButton(ic, tooltip: tip, on: on, color: color, width: narrow ? 22 : 24, height: 22, size: 15, onTap: onTap);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Container(
        height: 24,
        color: G.tabStrip,
        padding: const EdgeInsets.symmetric(horizontal: 2),
        child: Row(children: [
          InkWell(
            onTap: () => op('preview', {'on': !preview}),
            child: Container(height: 20, padding: EdgeInsets.symmetric(horizontal: narrow ? 4 : 6), alignment: Alignment.center, decoration: BoxDecoration(color: preview ? const Color(0xFF4F6E8E) : const Color(0xFF3F3F3F), borderRadius: BorderRadius.circular(3)), child: Text('Preview', style: G.t(size: 11.5, color: preview ? G.textHi : G.text))),
          ),
          btn(Icons.fiber_manual_record, record ? 'Recording: changes become keys' : 'Record mode', () => op('record', {'on': !record}), on: record, color: _keyRed),
          if (!narrow) btn(Icons.skip_previous, 'First frame', () => op('step', {'to': 'start'})),
          btn(Icons.keyboard_double_arrow_left, 'Previous keyframe', () => op('step', {'to': 'prevKey'})),
          btn(playing ? Icons.pause : Icons.play_arrow, playing ? 'Pause' : 'Play', () => op('play', {'on': !playing}), on: playing),
          btn(Icons.keyboard_double_arrow_right, 'Next keyframe', () => op('step', {'to': 'nextKey'})),
          if (!narrow) btn(Icons.skip_next, 'Last frame', () => op('step', {'to': 'end'})),
          const SizedBox(width: 2),
          Expanded(
            child: ValueListenableBuilder<double>(
              valueListenable: Core.I.animTime,
              builder: (ctx, t, _) => GTextField(value: '${(t * fr).round()}', numeric: true, height: 20, fontSize: 11.5, onCommit: (v) { final f = int.tryParse(v.trim()); if (f != null) op('time', {'t': f / fr}); }),
            ),
          ),
        ]),
      ),
      Container(
        height: 24,
        padding: const EdgeInsets.symmetric(horizontal: 2),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: G.border))),
        child: Row(children: [
          Expanded(
            child: GDropdown(
              height: 20,
              options: [...clips.map((c) => '${c['name']}'), 'Create New Clip...'],
              index: clipIdx < 0 ? 0 : clipIdx,
              onSelect: (i) { if (i >= clips.length) { createClip(a); } else { op('setClip', {'guid': clips[i]['guid']}); sel.clear(); } },
            ),
          ),
          btn(Icons.add_box_outlined, 'Add Keyframe (all properties)', () => op('addKey')),
          btn(Icons.flag_outlined, 'Add Event', () => op('addEvent')),
          btn(Icons.undo, 'Undo clip edit', a['canUndo'] == true ? () => op('undo') : () {}),
          MenuButton(
            tooltip: 'Clip settings',
            items: () => [
              MI('Loop Time', checked: a['loop'] == true, onTap: () => op('settings', {'loop': a['loop'] != true})),
              MI('Sample Rate: $fr', children: [for (final r in [12, 24, 25, 30, 48, 50, 60]) MI('$r', checked: fr == r, onTap: () => op('settings', {'frameRate': r}))]),
              MI('Redo', enabled: a['canRedo'] == true, onTap: () => op('redo')),
            ],
            child: const SizedBox(width: 22, height: 22, child: Icon(Icons.more_vert, size: 15, color: G.textDim)),
          ),
        ]),
      ),
      Expanded(
        child: ListView(padding: EdgeInsets.zero, children: [
          _summaryLabel(),
          for (final g in gs) ...[
            _groupRow(g, a),
            if (open.contains(g.label)) for (final p in g.props) _propRow(p, a, fr),
          ],
          Padding(
            padding: const EdgeInsets.all(6),
            child: Center(child: GButton('Add Property', icon: Icons.add, height: 22, onTap: addProperty)),
          ),
        ]),
      ),
    ]);
  }

  Widget _summaryLabel() => Container(height: _rowH, color: const Color(0xFF353535));

  bool keyAt(Map<String, dynamic> p, double t) => (p['keys'] as List).any((k) => (((k as List)[0] as num).toDouble() - t).abs() < 1e-4);

  Widget _diamondBtn(bool on, VoidCallback onTap, {double size = 11}) => InkWell(
        onTap: onTap,
        child: SizedBox(width: 22, height: _rowH, child: Center(child: Transform.rotate(angle: math.pi / 4, child: Container(width: size * 0.72, height: size * 0.72, decoration: BoxDecoration(color: on ? _keyRed : Colors.transparent, border: Border.all(color: on ? _keyRed : G.textDim, width: 1.2)))))),
      );

  Widget _groupRow(_Group g, Map<String, dynamic> a) {
    final t = Core.I.animTime.value;
    final any = g.props.any((p) => keyAt(p, t));
    final missing = g.props.any((p) => p['missing'] == true);
    final isOpen = open.contains(g.label);
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () => setState(() { curveGroup = g.label; isOpen ? open.remove(g.label) : open.add(g.label); }),
      onLongPress: () => _groupMenu(g),
      child: Container(
        height: _rowH,
        color: curveGroup == g.label && curves ? const Color(0xFF2F4A66) : null,
        child: Row(children: [
          Icon(isOpen ? Icons.arrow_drop_down : Icons.arrow_right, size: 16, color: G.textDim),
          Icon(g.props.first['type'] == 'GameObject' ? Icons.check_box_outlined : g.props.first['type'] == 'Transform' || g.props.first['type'] == 'RectTransform' ? Icons.open_with : Icons.tune, size: 12, color: G.textDim),
          const SizedBox(width: 4),
          Expanded(child: Text(missing ? '${g.label} (Missing!)' : g.label, style: G.t(size: 11.5, color: missing ? G.warn : G.text), overflow: TextOverflow.ellipsis)),
          _diamondBtn(any, () => any ? op('delKeys', {'sel': [for (final p in g.props) [p['key'], t]]}) : op('addKey', {'keys': [for (final p in g.props) p['key']]})),
        ]),
      ),
    );
  }

  Future<void> _groupMenu(_Group g) async {
    final ok = await confirmDialog(context, 'Remove Properties', 'Remove ${g.label} and all of its keys from the clip?', ok: 'Remove', danger: true);
    if (ok) op('removeProp', {'keys': [for (final p in g.props) p['key']]});
  }

  Widget _propRow(Map<String, dynamic> p, Map<String, dynamic> a, int fr) {
    final t = Core.I.animTime.value;
    final has = keyAt(p, t);
    final v = (p['value'] as num?)?.toDouble();
    final isBool = p['bool'] == true;
    final record = a['record'] == true;
    return Container(
      height: _rowH,
      color: has ? const Color(0x22E05A4F) : (record ? _recordTint : null),
      padding: const EdgeInsets.only(left: 30),
      child: Row(children: [
        Expanded(child: Text('${p['sub'].toString().isEmpty ? p['prop'] : '${p['group'].toString().split(' : ').last}.${p['sub']}'}', style: G.t(size: 11.5, color: G.textDim), overflow: TextOverflow.ellipsis)),
        SizedBox(
          width: 62,
          child: isBool
              ? Align(alignment: Alignment.centerLeft, child: GCheck((v ?? 0) >= 0.5, onChanged: (on) => op('setValue', {'key': p['key'], 'v': on ? 1 : 0})))
              : GTextField(key: ValueKey('${p['key']}'), value: v == null ? '' : fmtNum(v), numeric: true, height: 18, onCommit: (s) { final x = double.tryParse(s.trim()); if (x != null) op('setValue', {'key': p['key'], 'v': x}); }),
        ),
        _diamondBtn(has, () => has ? op('delKeys', {'sel': [[p['key'], t]]}) : op('addKey', {'keys': [p['key']]})),
      ]),
    );
  }

  /* ------------------------------------------------------------------ right: ruler + dopesheet / curves */
  Widget _right(Map<String, dynamic> a) {
    final fr = (a['frameRate'] as num?)?.toInt() ?? 60;
    final len = math.max(((a['length'] as num?) ?? 1).toDouble(), 1 / fr);
    final props = ((a['props'] as List?) ?? const []).map((x) => Map<String, dynamic>.from(x as Map)).toList();
    final gs = groups(props);
    final events = ((a['events'] as List?) ?? const []).map((x) => Map<String, dynamic>.from(x as Map)).toList();
    return LayoutBuilder(builder: (ctx, bc) {
      final w = bc.maxWidth;
      if (!fitted || (w - lastW).abs() > 40) {
        fitted = true;
        lastW = w;
        pps = (w - 30) / math.max(1.0, len * 1.1);
        viewStart = -10 / pps;
      }
      double x(double t) => (t - viewStart) * pps;
      double tAt(double px) => viewStart + px / pps;
      void scrubTo(double px) => op('time', {'t': math.max(0.0, tAt(px))});
      return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        // ruler: tap or drag to move the playhead
        GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTapDown: (d) => scrubTo(d.localPosition.dx),
          onHorizontalDragUpdate: (d) => scrubTo(d.localPosition.dx),
          child: SizedBox(height: 24, child: ValueListenableBuilder<double>(valueListenable: Core.I.animTime, builder: (ctx, t, _) => CustomPaint(painter: _RulerPainter(viewStart, pps, fr, t, len, fmtTime)))),
        ),
        // events
        SizedBox(
          height: 14,
          child: Stack(clipBehavior: Clip.hardEdge, children: [
            Positioned.fill(child: Container(color: const Color(0xFF2E2E2E))),
            for (var i = 0; i < events.length; i++)
              Positioned(
                left: x((events[i]['t'] as num).toDouble()) - 5,
                top: 0,
                child: GestureDetector(onTap: () => editEvent(a, i), child: Tooltip(message: '${events[i]['fn']}', child: const Icon(Icons.flag, size: 13, color: Color(0xFFD9D9D9)))),
              ),
          ]),
        ),
        Expanded(
          child: Stack(children: [
            Positioned.fill(child: curves ? _curves(gs, a, fr, x, tAt) : _dopesheet(gs, a, fr, x, tAt)),
            // playhead
            Positioned.fill(child: IgnorePointer(child: ValueListenableBuilder<double>(valueListenable: Core.I.animTime, builder: (ctx, t, _) => CustomPaint(painter: _PlayheadPainter(x(t), a['record'] == true))))),
          ]),
        ),
        Container(
          height: 22,
          decoration: const BoxDecoration(color: G.tabStrip, border: Border(top: BorderSide(color: G.border))),
          child: Row(children: [
            _tab('Dopesheet', !curves, () => setState(() => curves = false)),
            _tab('Curves', curves, () => setState(() => curves = true)),
            const Spacer(),
            GIconButton(Icons.zoom_out, width: 24, height: 20, size: 14, tooltip: 'Zoom out', onTap: () => setState(() => pps = math.max(20, pps / 1.4))),
            GIconButton(Icons.zoom_in, width: 24, height: 20, size: 14, tooltip: 'Zoom in', onTap: () => setState(() => pps = math.min(4000, pps * 1.4))),
            GIconButton(Icons.fit_screen, width: 24, height: 20, size: 14, tooltip: 'Frame all', onTap: () => setState(() { pps = (w - 30) / math.max(1.0, len * 1.1); viewStart = -10 / pps; })),
          ]),
        ),
      ]);
    });
  }

  Widget _tab(String l, bool on, VoidCallback onTap) => InkWell(
        onTap: onTap,
        child: Container(padding: const EdgeInsets.symmetric(horizontal: 10), alignment: Alignment.center, color: on ? G.panel : null, child: Text(l, style: G.t(size: 11.5, color: on ? G.textHi : G.textDim))),
      );

  /// Panning (drag on empty space) and pinch zoom for the timeline.
  Widget _timelineGestures({required Widget child, required double Function(double) tAt}) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onScaleStart: (d) { _zPps = pps; _zView = viewStart; _zFocus = d.localFocalPoint.dx; },
      onScaleUpdate: (d) {
        if (draggingKeys) return;
        setState(() {
          final np = (_zPps * d.horizontalScale).clamp(20.0, 4000.0);
          final tf = _zView + _zFocus / _zPps; // time under the first focal point
          viewStart = tf - d.localFocalPoint.dx / np;
          pps = np;
        });
      },
      onTapUp: (d) { setState(() => sel.clear()); op('time', {'t': math.max(0.0, tAt(d.localPosition.dx))}); },
      child: child,
    );
  }

  Widget _dopesheet(List<_Group> gs, Map<String, dynamic> a, int fr, double Function(double) x, double Function(double) tAt) {
    final rows = <Widget>[];
    // summary row: every key of the clip
    final allTimes = <double>{};
    for (final g in gs) {
      for (final p in g.props) {
        for (final k in (p['keys'] as List)) {
          allTimes.add(((k as List)[0] as num).toDouble());
        }
      }
    }
    rows.add(_keyRow(allTimes.toList(), (t) => [for (final g in gs) for (final p in g.props) if (keyAt(p, t)) keyId('${p['key']}', t)], x, const Color(0xFF353535)));
    for (final g in gs) {
      final times = <double>{for (final p in g.props) for (final k in (p['keys'] as List)) ((k as List)[0] as num).toDouble()};
      rows.add(_keyRow(times.toList(), (t) => [for (final p in g.props) if (keyAt(p, t)) keyId('${p['key']}', t)], x, null));
      if (open.contains(g.label)) {
        for (final p in g.props) {
          rows.add(_keyRow([for (final k in (p['keys'] as List)) ((k as List)[0] as num).toDouble()], (t) => [keyId('${p['key']}', t)], x, null, sub: true));
        }
      }
    }
    rows.add(const SizedBox(height: 36));
    return _timelineGestures(tAt: tAt, child: Container(color: const Color(0xFF2B2B2B), child: ClipRect(child: ListView(padding: EdgeInsets.zero, physics: const ClampingScrollPhysics(), children: rows))));
  }

  /// One row of key diamonds. Tapping one selects its keys, dragging moves the selection, long-press opens the key menu.
  Widget _keyRow(List<double> times, List<String> Function(double t) idsAt, double Function(double) x, Color? bg, {bool sub = false}) {
    return Container(
      height: _rowH,
      decoration: BoxDecoration(color: bg, border: const Border(bottom: BorderSide(color: Color(0xFF262626)))),
      child: Stack(clipBehavior: Clip.hardEdge, children: [
        for (final t in times)
          Builder(builder: (ctx) {
            final ids = idsAt(t);
            final selected = ids.isNotEmpty && ids.every(sel.contains);
            final px = x(t) + (selected && draggingKeys ? dragDt * pps : 0);
            return Positioned(
              left: px - 10,
              top: 0,
              width: 20,
              height: _rowH,
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: () => setState(() { sel..clear()..addAll(ids); }),
                onLongPress: () { setState(() { if (!selected) { sel..clear()..addAll(ids); } }); _keyMenu(); },
                onHorizontalDragStart: (_) => setState(() { if (!selected) { sel..clear()..addAll(ids); } draggingKeys = true; dragDt = 0; }),
                onHorizontalDragUpdate: (d) => setState(() => dragDt += d.delta.dx / pps),
                onHorizontalDragEnd: (_) {
                  final fr = (Core.I.anim.value?['frameRate'] as num?)?.toInt() ?? 60;
                  final dt = (dragDt * fr).round() / fr;
                  setState(() { draggingKeys = false; dragDt = 0; });
                  if (dt != 0 && sel.isNotEmpty) {
                    final list = sel.map(parseKey).map((e) => [e.$1, e.$2]).toList();
                    op('moveKeys', {'sel': list, 'dt': dt});
                    final moved = sel.map(parseKey).map((e) => keyId(e.$1, double.parse((e.$2 + dt).toStringAsFixed(4)))).toList();
                    sel..clear()..addAll(moved);
                  }
                },
                child: Center(child: Transform.rotate(angle: math.pi / 4, child: Container(width: sub ? 7 : 8, height: sub ? 7 : 8, decoration: BoxDecoration(color: selected ? const Color(0xFF5FA2FF) : const Color(0xFFBDBDBD), border: Border.all(color: Colors.black54, width: 0.8))))),
              ),
            );
          }),
      ]),
    );
  }

  Future<void> _keyMenu() async {
    if (sel.isEmpty) return;
    final list = sel.map(parseKey).map((e) => [e.$1, e.$2]).toList();
    final i = await chooseDialog(context, 'Keyframes', '${sel.length} key${sel.length == 1 ? '' : 's'} selected', [
      {'label': 'Delete', 'danger': true},
      {'label': 'Auto'},
      {'label': 'Linear'},
      {'label': 'Constant'},
    ]);
    if (i == null || i < 0) return;
    if (i == 0) { op('delKeys', {'sel': list}); sel.clear(); } else { op('tangent', {'sel': list, 'mode': ['auto', 'linear', 'constant'][i - 1]}); }
  }

  Widget _curves(List<_Group> gs, Map<String, dynamic> a, int fr, double Function(double) x, double Function(double) tAt) {
    final g = gs.firstWhere((e) => e.label == curveGroup, orElse: () => gs.isNotEmpty ? gs.first : _Group('', []));
    if (g.props.isEmpty) return Center(child: Text('Add a property to see its curves', style: G.t(color: G.textDim)));
    return _timelineGestures(tAt: tAt, child: Container(color: const Color(0xFF2B2B2B), child: ClipRect(child: CustomPaint(painter: _CurvePainter(g, viewStart, pps), child: const SizedBox.expand()))));
  }
}

/* ------------------------------------------------------------------ painting */
class _RulerPainter extends CustomPainter {
  _RulerPainter(this.start, this.pps, this.fr, this.t, this.len, this.fmt);
  final double start, pps, t, len;
  final int fr;
  final String Function(double, int) fmt;
  @override
  void paint(Canvas c, Size s) {
    c.drawRect(Offset.zero & s, Paint()..color = const Color(0xFF353535));
    // clip range
    final x0 = (0 - start) * pps, x1 = (len - start) * pps;
    c.drawRect(Rect.fromLTRB(x0, s.height - 3, x1, s.height), Paint()..color = const Color(0xFF4F6E8E));
    // ticks: pick a frame step that keeps labels apart
    final fpx = pps / fr;
    var step = 1;
    for (final st in [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200]) { step = st; if (st * fpx >= 56) break; }
    final minor = math.max(1, step ~/ 5);
    final f0 = (start * fr).floor();
    final f1 = ((start + s.width / pps) * fr).ceil();
    final p = Paint()..color = const Color(0xFF8A8A8A)..strokeWidth = 1;
    for (var f = (f0 ~/ minor) * minor; f <= f1; f += minor) {
      final x = (f / fr - start) * pps;
      final major = f % step == 0;
      c.drawLine(Offset(x, major ? 10 : 17), Offset(x, s.height), p);
      if (major && f >= 0) {
        final tp = TextPainter(text: TextSpan(text: fmt(f / fr, fr), style: const TextStyle(fontSize: 9.5, color: Color(0xFFC8C8C8))), textDirection: TextDirection.ltr)..layout();
        tp.paint(c, Offset(x + 2, 0));
      }
    }
  }

  @override
  bool shouldRepaint(_RulerPainter o) => o.start != start || o.pps != pps || o.t != t || o.len != len || o.fr != fr;
}

class _PlayheadPainter extends CustomPainter {
  _PlayheadPainter(this.x, this.record);
  final double x;
  final bool record;
  @override
  void paint(Canvas c, Size s) {
    c.drawLine(Offset(x, 0), Offset(x, s.height), Paint()..color = record ? _keyRed : Colors.white..strokeWidth = 1.2);
  }

  @override
  bool shouldRepaint(_PlayheadPainter o) => o.x != x || o.record != record;
}

/// Evaluates a curve like the engine (clamped-auto tangents, linear / constant keys).
double evalKeys(List<List<double>> k, List<String> modes, double t, bool step) {
  final n = k.length;
  if (n == 0) return 0;
  if (n == 1 || t <= k[0][0]) return k[0][1];
  if (t >= k[n - 1][0]) return k[n - 1][1];
  var i = 0;
  while (i < n - 2 && k[i + 1][0] <= t) {
    i++;
  }
  final a = k[i], b = k[i + 1];
  final dt = b[0] - a[0];
  if (dt <= 0) return b[1];
  if (step || modes[i] == 'constant' || modes[i + 1] == 'constant') return a[1];
  double slope(int j, bool out) {
    final m = modes[j];
    double sl(int p, int q) => (p < 0 || q >= n || k[q][0] == k[p][0]) ? 0 : (k[q][1] - k[p][1]) / (k[q][0] - k[p][0]);
    if (m == 'linear') return out ? sl(j, j + 1) : sl(j - 1, j);
    if (j == 0 || j == n - 1) return 0;
    final v = k[j][1], pv = k[j - 1][1], nv = k[j + 1][1];
    if ((v >= pv && v >= nv) || (v <= pv && v <= nv)) return 0;
    return sl(j - 1, j + 1);
  }
  final s = (t - a[0]) / dt, s2 = s * s, s3 = s2 * s;
  final m0 = slope(i, true) * dt, m1 = slope(i + 1, false) * dt;
  return (2 * s3 - 3 * s2 + 1) * a[1] + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * b[1] + (s3 - s2) * m1;
}

class _CurvePainter extends CustomPainter {
  _CurvePainter(this.g, this.start, this.pps);
  final _Group g;
  final double start, pps;
  static const colors = [Color(0xFFE2584D), Color(0xFF7FD136), Color(0xFF4D8CF0), Color(0xFFD9D9D9)];
  @override
  void paint(Canvas c, Size s) {
    final curves = g.props.map((p) => (p, (p['keys'] as List).map((k) => [((k as List)[0] as num).toDouble(), (k[1] as num).toDouble()]).toList(), (p['keys'] as List).map((k) => '${(k as List)[2]}').toList())).toList();
    var lo = double.infinity, hi = -double.infinity;
    for (final cv in curves) {
      for (final k in cv.$2) { lo = math.min(lo, k[1]); hi = math.max(hi, k[1]); }
    }
    if (!lo.isFinite) return;
    if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
    final pad = (hi - lo) * 0.15; lo -= pad; hi += pad;
    double y(double v) => s.height - (v - lo) / (hi - lo) * s.height;
    // zero line and value labels
    final grid = Paint()..color = const Color(0xFF3A3A3A);
    for (var i = 0; i <= 4; i++) {
      final v = lo + (hi - lo) * i / 4;
      c.drawLine(Offset(0, y(v)), Offset(s.width, y(v)), grid);
      final tp = TextPainter(text: TextSpan(text: v.toStringAsFixed(2), style: const TextStyle(fontSize: 9, color: Color(0xFF8A8A8A))), textDirection: TextDirection.ltr)..layout();
      tp.paint(c, Offset(2, y(v) - 11));
    }
    for (var ci = 0; ci < curves.length; ci++) {
      final cv = curves[ci];
      final col = colors[g.props.length >= 3 ? ci % colors.length : 3];
      final path = Path();
      final step = cv.$1['bool'] == true;
      for (var px = 0.0; px <= s.width; px += 2) {
        final t = start + px / pps;
        final v = evalKeys(cv.$2, cv.$3, t, step);
        if (px == 0) { path.moveTo(px, y(v)); } else { path.lineTo(px, y(v)); }
      }
      c.drawPath(path, Paint()..color = col..style = PaintingStyle.stroke..strokeWidth = 1.5);
      for (final k in cv.$2) {
        c.drawCircle(Offset((k[0] - start) * pps, y(k[1])), 3.5, Paint()..color = col);
      }
    }
  }

  @override
  bool shouldRepaint(_CurvePainter o) => true;
}
