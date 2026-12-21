import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';

import 'core.dart';
import 'theme.dart';
import 'widgets.dart';

/// Animator window: parameters, a state graph you can drag around, and properties of the
/// selected state or transition. Saves into the .controller asset.
Future<void> openAnimator(BuildContext context, String path) async {
  final text = await Core.I.call('readText', {'path': path});
  Map<String, dynamic> d;
  try {
    d = Map<String, dynamic>.from(jsonDecode('${text ?? '{}'}') as Map);
  } catch (_) {
    d = {};
  }
  List<dynamic> clips = const [];
  List<dynamic> anims = const [];
  try {
    final c = await Core.I.call('modelClips');
    if (c is List) clips = c;
    final a = await Core.I.call('animClips');
    if (a is List) anims = a;
  } catch (_) {}
  if (!context.mounted) return;
  await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AnimatorScreen(path: path, data: d, clips: clips.map((x) => '$x').toList(), anims: anims.map((x) => Map<String, dynamic>.from(x as Map)).toList())));
}

class AnimatorScreen extends StatefulWidget {
  const AnimatorScreen({super.key, required this.path, required this.data, required this.clips, this.anims = const []});
  final String path;
  final Map<String, dynamic> data;
  final List<String> clips;
  final List<Map<String, dynamic>> anims; // .anim clips: {guid, name, path}
  @override
  State<AnimatorScreen> createState() => _AnimatorScreenState();
}

class _AnimatorScreenState extends State<AnimatorScreen> {
  late final Map<String, dynamic> d = widget.data;
  List<Map<String, dynamic>> get params => (d['parameters'] as List).cast<Map<String, dynamic>>();
  List<Map<String, dynamic>> get states => (d['states'] as List).cast<Map<String, dynamic>>();
  List<Map<String, dynamic>> get trans => (d['transitions'] as List).cast<Map<String, dynamic>>();
  String? selState;
  int? selTrans;
  String? linkFrom;
  Offset pan = const Offset(40, 40);
  Timer? saveTimer;
  static const nodeW = 140.0, nodeH = 36.0;

  @override
  void initState() {
    super.initState();
    d['parameters'] = ((d['parameters'] as List?) ?? []).map((x) => Map<String, dynamic>.from(x as Map)).toList();
    d['states'] = ((d['states'] as List?) ?? []).map((x) => Map<String, dynamic>.from(x as Map)).toList();
    d['transitions'] = ((d['transitions'] as List?) ?? []).map((x) {
      final t = Map<String, dynamic>.from(x as Map);
      t['conditions'] = ((t['conditions'] as List?) ?? []).map((c) => Map<String, dynamic>.from(c as Map)).toList();
      return t;
    }).toList();
    d['defaultState'] ??= '';
    var i = 0;
    for (final s in states) {
      if (s['pos'] is! List) s['pos'] = [260.0 + (i % 3) * 180, 40.0 + (i ~/ 3) * 90];
      i++;
    }
    d['entryPos'] ??= [40.0, 60.0];
    d['anyPos'] ??= [40.0, 160.0];
  }

  void changed() {
    setState(() {});
    saveTimer?.cancel();
    saveTimer = Timer(const Duration(milliseconds: 400), save);
  }

  Future<void> save() async {
    saveTimer?.cancel();
    await Core.I.call('writeAsset', {'path': widget.path, 'text': const JsonEncoder.withIndent('  ').convert(d)});
  }

  Offset posOf(String name) {
    if (name == 'Entry') return Offset(((d['entryPos'] as List)[0] as num).toDouble(), ((d['entryPos'] as List)[1] as num).toDouble());
    if (name == 'Any') return Offset(((d['anyPos'] as List)[0] as num).toDouble(), ((d['anyPos'] as List)[1] as num).toDouble());
    final s = states.firstWhere((x) => x['name'] == name, orElse: () => <String, dynamic>{});
    final p = s['pos'] as List? ?? const [0, 0];
    return Offset((p[0] as num).toDouble(), (p[1] as num).toDouble());
  }

  void setPos(String name, Offset p) {
    if (name == 'Entry') { d['entryPos'] = [p.dx, p.dy]; return; }
    if (name == 'Any') { d['anyPos'] = [p.dx, p.dy]; return; }
    final s = states.firstWhere((x) => x['name'] == name);
    s['pos'] = [p.dx, p.dy];
  }

  void addState() {
    var n = 'New State';
    for (var i = 1; states.any((s) => s['name'] == n); i++) { n = 'New State $i'; }
    final c = Offset(-pan.dx + 260, -pan.dy + 120);
    states.add({'name': n, 'clip': '', 'speed': 1.0, 'loop': true, 'pos': [c.dx, c.dy]});
    if ((d['defaultState'] as String).isEmpty) d['defaultState'] = n;
    selState = n; selTrans = null;
    changed();
  }

  void tapNode(String name) {
    if (linkFrom != null) {
      if (name != 'Entry' && name != 'Any' && name != linkFrom) {
        if (linkFrom == 'Entry') {
          d['defaultState'] = name;
        } else {
          trans.add({'from': linkFrom, 'to': name, 'conditions': <Map<String, dynamic>>[], 'duration': 0.25, 'hasExitTime': linkFrom != 'Any', 'exitTime': 0.9});
          selTrans = trans.length - 1; selState = null;
        }
      }
      linkFrom = null;
      changed();
      return;
    }
    setState(() { selState = (name == 'Entry' || name == 'Any') ? null : name; selTrans = null; });
  }

  void deleteSelected() {
    if (selState != null) {
      final n = selState!;
      states.removeWhere((s) => s['name'] == n);
      trans.removeWhere((t) => t['from'] == n || t['to'] == n);
      if (d['defaultState'] == n) d['defaultState'] = states.isEmpty ? '' : states.first['name'];
      selState = null;
    } else if (selTrans != null) {
      trans.removeAt(selTrans!);
      selTrans = null;
    }
    changed();
  }

  void renameState(Map<String, dynamic> s, String n) {
    n = n.trim();
    if (n.isEmpty || states.any((x) => x != s && x['name'] == n)) return;
    final old = s['name'];
    for (final t in trans) {
      if (t['from'] == old) t['from'] = n;
      if (t['to'] == old) t['to'] = n;
    }
    if (d['defaultState'] == old) d['defaultState'] = n;
    s['name'] = n;
    selState = n;
    changed();
  }

  @override
  void dispose() {
    if (saveTimer?.isActive ?? false) save();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final nodes = ['Entry', 'Any', ...states.map((s) => '${s['name']}')];
    return Scaffold(
      backgroundColor: G.panel,
      body: SafeArea(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Container(
            height: 32,
            color: G.bar,
            child: Row(children: [
              GIconButton(Icons.arrow_back, height: 32, width: 40, onTap: () async { await save(); if (context.mounted) Navigator.of(context).pop(); }),
              const Icon(Icons.account_tree_outlined, size: 15, color: Color(0xFFB59BF0)),
              const SizedBox(width: 6),
              Text('Animator — ${widget.path.split('/').last}', style: G.t(size: 13, color: G.textHi, weight: FontWeight.w500)),
              const Spacer(),
              GButton('Create State', icon: Icons.add, height: 24, onTap: addState),
              const SizedBox(width: 6),
              GButton(linkFrom == null ? 'Make Transition' : 'Tap target state…', icon: Icons.trending_flat, primary: linkFrom != null, height: 24, onTap: () => setState(() => linkFrom = linkFrom != null ? null : (selState ?? 'Any'))),
              const SizedBox(width: 6),
              GButton('Delete', icon: Icons.delete_outline, height: 24, onTap: selState == null && selTrans == null ? null : deleteSelected),
              const SizedBox(width: 8),
            ]),
          ),
          Expanded(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              SizedBox(width: 190, child: _params()),
              const VerticalDivider(width: 1, color: G.border),
              Expanded(
                child: ClipRect(
                  child: GestureDetector(
                    onPanUpdate: (dd) => setState(() => pan += dd.delta),
                    onTapUp: (dd) {
                      final i = transitionAt(dd.localPosition);
                      setState(() { selState = null; selTrans = i; linkFrom = null; });
                    },
                    child: Container(
                      color: const Color(0xFF2B2B2B),
                      child: Stack(children: [
                        Positioned.fill(child: CustomPaint(painter: _GraphPainter(this, nodes))),
                        for (final n in nodes) _node(n),
                        Positioned(left: 8, bottom: 6, child: Text(linkFrom != null ? 'Make Transition: tap the state to connect from "$linkFrom"' : 'Drag states to arrange. Tap an arrow to edit a transition.', style: G.t(size: 11, color: G.textDim))),
                      ]),
                    ),
                  ),
                ),
              ),
              const VerticalDivider(width: 1, color: G.border),
              SizedBox(width: 240, child: _inspector()),
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _node(String name) {
    final p = posOf(name) + pan;
    final special = name == 'Entry' || name == 'Any';
    final isDefault = d['defaultState'] == name;
    final sel = selState == name;
    final color = name == 'Entry' ? const Color(0xFF2E7D32) : name == 'Any' ? const Color(0xFF00897B) : isDefault ? const Color(0xFFD9822B) : const Color(0xFF5A5A5A);
    return Positioned(
      left: p.dx,
      top: p.dy,
      child: GestureDetector(
        onTap: () => tapNode(name),
        onPanUpdate: (dd) => setState(() => setPos(name, posOf(name) + dd.delta)),
        onPanEnd: (_) => changed(),
        child: Container(
          width: special ? 110 : nodeW,
          height: nodeH,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: color,
            borderRadius: BorderRadius.circular(5),
            border: Border.all(color: sel ? const Color(0xFF7FB2F0) : (linkFrom == name ? Colors.white : Colors.black54), width: sel || linkFrom == name ? 2 : 1),
            boxShadow: const [BoxShadow(color: Colors.black45, blurRadius: 4, offset: Offset(0, 2))],
          ),
          child: Text(name == 'Any' ? 'Any State' : name, style: G.t(color: Colors.white, weight: FontWeight.w500), overflow: TextOverflow.ellipsis),
        ),
      ),
    );
  }

  Offset centerOf(String n) => posOf(n) + pan + Offset((n == 'Entry' || n == 'Any' ? 110 : nodeW) / 2, nodeH / 2);

  Widget _params() {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      PanelBar(children: [
        Text('Parameters', style: G.t(weight: FontWeight.w600)),
        const Spacer(),
        MenuButton(
          items: () => [for (final t in ['Float', 'Int', 'Bool', 'Trigger']) MI(t, onTap: () {
            var n = 'New $t';
            for (var i = 1; params.any((p) => p['name'] == n); i++) { n = 'New $t $i'; }
            params.add({'name': n, 'type': t, 'default': t == 'Bool' ? false : 0});
            changed();
          })],
          child: const SizedBox(width: 30, height: 22, child: Icon(Icons.add, size: 16, color: G.text)),
        ),
      ]),
      Expanded(
        child: Container(
          color: G.list,
          child: params.isEmpty
              ? Padding(padding: const EdgeInsets.all(10), child: Text('No parameters. Scripts use them with animator.SetBool / SetFloat / SetInteger / SetTrigger.', style: G.t(size: 11, color: G.textDim)))
              : ListView(children: [
                  for (final p in params)
                    Container(
                      padding: const EdgeInsets.fromLTRB(6, 3, 2, 3),
                      decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: G.line))),
                      child: Row(children: [
                        Expanded(child: GTextField(value: '${p['name']}', onCommit: (v) { if (v.trim().isNotEmpty) { p['name'] = v.trim(); changed(); } })),
                        const SizedBox(width: 4),
                        if (p['type'] == 'Bool')
                          GCheck(p['default'] == true, onChanged: (v) { p['default'] = v; changed(); })
                        else if (p['type'] == 'Trigger')
                          const SizedBox(width: 25, child: Icon(Icons.radio_button_unchecked, size: 13, color: G.textDim))
                        else
                          SizedBox(width: 44, child: GTextField(value: '${p['default'] ?? 0}', numeric: true, onCommit: (v) { p['default'] = num.tryParse(v) ?? 0; changed(); })),
                        GIconButton(Icons.close, size: 13, width: 22, onTap: () { params.remove(p); changed(); }),
                      ]),
                    ),
                ]),
        ),
      ),
    ]);
  }

  Widget _row(String label, Widget w) => Padding(padding: const EdgeInsets.symmetric(vertical: 2), child: Row(children: [SizedBox(width: 82, child: Text(label, style: G.t())), Expanded(child: w)]));

  Widget _inspector() {
    Widget body;
    if (selState != null && states.any((s) => s['name'] == selState)) {
      final s = states.firstWhere((x) => x['name'] == selState);
      final clipOpts = {...widget.clips, if ('${s['clip'] ?? ''}'.isNotEmpty) '${s['clip']}'}.toList();
      final anims = widget.anims;
      final motion = s['motion'] is Map ? '${(s['motion'] as Map)['asset'] ?? ''}' : '';
      final ai = anims.indexWhere((a) => a['guid'] == motion);
      final motionIndex = motion.isNotEmpty ? (ai >= 0 ? ai + 1 : -1) : ('${s['clip'] ?? ''}'.isEmpty ? 0 : 1 + anims.length + clipOpts.indexOf('${s['clip']}'));
      body = ListView(padding: const EdgeInsets.all(8), children: [
        _row('Name', GTextField(value: '${s['name']}', onCommit: (v) => renameState(s, v))),
        _row('Motion', GDropdown(
          options: ['None', ...anims.map((a) => '${a['name']}  (Animation Clip)'), ...clipOpts.map((c) => '$c  (Model)')],
          index: motionIndex,
          label: motionIndex < 0 ? 'Missing clip' : null,
          onSelect: (i) {
            if (i == 0) { s['clip'] = ''; s.remove('motion'); }
            else if (i <= anims.length) { s['motion'] = {'asset': anims[i - 1]['guid']}; s['clip'] = ''; }
            else { s['clip'] = clipOpts[i - 1 - anims.length]; s.remove('motion'); }
            changed();
          })),
        _row('Speed', GTextField(value: '${s['speed'] ?? 1}', numeric: true, onCommit: (v) { s['speed'] = num.tryParse(v) ?? 1; changed(); })),
        _row('Loop Time', Align(alignment: Alignment.centerLeft, child: GCheck(s['loop'] != false, onChanged: (v) { s['loop'] = v; changed(); }))),
        const SizedBox(height: 8),
        if (d['defaultState'] != s['name']) GButton('Set as Layer Default State', onTap: () { d['defaultState'] = s['name']; changed(); }) else Text('Default state', style: G.t(color: const Color(0xFFD9822B))),
        const SizedBox(height: 10),
        Text('Transitions', style: G.t(weight: FontWeight.w600)),
        for (var i = 0; i < trans.length; i++)
          if (trans[i]['from'] == s['name'])
            InkWell(onTap: () => setState(() { selTrans = i; selState = null; }), child: Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text('→ ${trans[i]['to']}', style: G.t(color: G.accentHi)))),
        if (widget.clips.isEmpty && widget.anims.isEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Text('Create an Animation Clip (Window > Animation > Animation) or import a model with animations (.glb/.fbx) to pick its clips here.', style: G.t(size: 11, color: G.textDim))),
      ]);
    } else if (selTrans != null && selTrans! < trans.length) {
      final t = trans[selTrans!];
      final conds = (t['conditions'] as List).cast<Map<String, dynamic>>();
      final pnames = params.map((p) => '${p['name']}').toList();
      body = ListView(padding: const EdgeInsets.all(8), children: [
        Text('${t['from'] == 'Any' ? 'Any State' : t['from']}  →  ${t['to']}', style: G.t(weight: FontWeight.w600, color: G.textHi)),
        const SizedBox(height: 6),
        _row('Has Exit Time', Align(alignment: Alignment.centerLeft, child: GCheck(t['hasExitTime'] == true, onChanged: (v) { t['hasExitTime'] = v; changed(); }))),
        _row('Exit Time', GTextField(value: '${t['exitTime'] ?? 0.9}', numeric: true, onCommit: (v) { t['exitTime'] = num.tryParse(v) ?? 0.9; changed(); })),
        _row('Duration (s)', GTextField(value: '${t['duration'] ?? 0.25}', numeric: true, onCommit: (v) { t['duration'] = num.tryParse(v) ?? 0.25; changed(); })),
        const SizedBox(height: 8),
        Text('Conditions', style: G.t(weight: FontWeight.w600)),
        if (conds.isEmpty) Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text('No conditions (uses exit time).', style: G.t(size: 11, color: G.textDim))),
        for (final c in conds)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 2),
            child: Row(children: [
              Expanded(child: GDropdown(options: pnames.isEmpty ? ['(none)'] : pnames, index: pnames.indexOf('${c['param']}'), onSelect: (i) { if (pnames.isNotEmpty) { c['param'] = pnames[i]; changed(); } })),
              const SizedBox(width: 3),
              SizedBox(width: 66, child: GDropdown(options: const ['If', 'IfNot', 'Greater', 'Less', 'Equals', 'NotEqual'], index: const ['If', 'IfNot', 'Greater', 'Less', 'Equals', 'NotEqual'].indexOf('${c['mode']}'), onSelect: (i) { c['mode'] = const ['If', 'IfNot', 'Greater', 'Less', 'Equals', 'NotEqual'][i]; changed(); })),
              const SizedBox(width: 3),
              SizedBox(width: 38, child: GTextField(value: '${c['threshold'] ?? 0}', numeric: true, onCommit: (v) { c['threshold'] = num.tryParse(v) ?? 0; changed(); })),
              GIconButton(Icons.close, size: 13, width: 20, onTap: () { conds.remove(c); changed(); }),
            ]),
          ),
        Align(alignment: Alignment.centerLeft, child: GButton('Add Condition', icon: Icons.add, onTap: () { conds.add({'param': pnames.isEmpty ? '' : pnames.first, 'mode': 'If', 'threshold': 0}); changed(); })),
      ]);
    } else {
      body = Padding(padding: const EdgeInsets.all(10), child: Text('Select a state or a transition to edit it.\n\n"Entry" points at the default state. "Any State" transitions can fire from every state.', style: G.t(size: 11.5, color: G.textDim)));
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      PanelBar(children: [Text('Inspector', style: G.t(weight: FontWeight.w600))]),
      Expanded(child: body),
    ]);
  }

  // hit test transitions on tap in the painter area
  int? transitionAt(Offset p) {
    for (var i = 0; i < trans.length; i++) {
      final a = centerOf('${trans[i]['from']}'), b = centerOf('${trans[i]['to']}');
      final mid = Offset.lerp(a, b, 0.5)!;
      if ((mid - p).distance < 18) return i;
    }
    return null;
  }
}

class _GraphPainter extends CustomPainter {
  _GraphPainter(this.s, this.nodes);
  final _AnimatorScreenState s;
  final List<String> nodes;
  @override
  void paint(Canvas canvas, Size size) {
    final grid = Paint()..color = const Color(0xFF323232);
    const step = 24.0;
    final ox = s.pan.dx % step, oy = s.pan.dy % step;
    for (var x = ox; x < size.width; x += step) { canvas.drawLine(Offset(x, 0), Offset(x, size.height), grid); }
    for (var y = oy; y < size.height; y += step) { canvas.drawLine(Offset(0, y), Offset(size.width, y), grid); }
    void arrow(Offset a, Offset b, Color c, {bool selected = false}) {
      final p = Paint()..color = c..strokeWidth = selected ? 3 : 2;
      final dir = b - a;
      final len = dir.distance;
      if (len < 1) return;
      final n = Offset(-dir.dy / len, dir.dx / len) * 5; // offset so A→B and B→A don't overlap
      final a2 = a + n, b2 = b + n;
      canvas.drawLine(a2, b2, p);
      final mid = Offset.lerp(a2, b2, 0.5)!;
      final u = dir / len;
      final path = Path()
        ..moveTo(mid.dx + u.dx * 7, mid.dy + u.dy * 7)
        ..lineTo(mid.dx - u.dx * 5 + u.dy * 6, mid.dy - u.dy * 5 - u.dx * 6)
        ..lineTo(mid.dx - u.dx * 5 - u.dy * 6, mid.dy - u.dy * 5 + u.dx * 6)
        ..close();
      canvas.drawPath(path, Paint()..color = c);
    }
    final def = '${s.d['defaultState'] ?? ''}';
    if (def.isNotEmpty && nodes.contains(def)) arrow(s.centerOf('Entry'), s.centerOf(def), const Color(0xFFD9822B));
    for (var i = 0; i < s.trans.length; i++) {
      final t = s.trans[i];
      if (!nodes.contains('${t['from']}') && t['from'] != 'Any') continue;
      if (!nodes.contains('${t['to']}')) continue;
      arrow(s.centerOf('${t['from']}'), s.centerOf('${t['to']}'), s.selTrans == i ? const Color(0xFF7FB2F0) : const Color(0xFFD0D0D0), selected: s.selTrans == i);
    }
  }

  @override
  bool shouldRepaint(_GraphPainter old) => true;

}

