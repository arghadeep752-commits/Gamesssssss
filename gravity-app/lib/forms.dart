import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'core.dart';
import 'dialogs.dart';
import 'theme.dart';
import 'widgets.dart';

typedef J = Map<String, dynamic>;
J _j(dynamic x) => Map<String, dynamic>.from(x as Map);
List<dynamic> _l(dynamic x) => (x as List?) ?? const [];

/// Draws a list of field descriptors produced by the editor core (forms.js) and sends edits back.
class FormView extends StatelessWidget {
  const FormView({super.key, required this.form, required this.items, this.padding = const EdgeInsets.only(bottom: 24)});
  final String form;
  final List<dynamic> items;
  final EdgeInsets padding;
  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(builder: (ctx, bc) {
      final lw = (bc.maxWidth * 0.36).clamp(80.0, 165.0);
      return ListView(padding: padding, children: [for (final it in items) FieldItem(form: form, d: _j(it), labelWidth: lw, depth: 0)]);
    });
  }
}

void act(String form, String id, String op, [Object? v]) => Core.I.formAction(form, id, op, v);

class FieldItem extends StatelessWidget {
  const FieldItem({super.key, required this.form, required this.d, required this.labelWidth, this.depth = 0});
  final String form;
  final J d;
  final double labelWidth;
  final int depth;

  String get id => '${d['id'] ?? ''}';
  String get label => '${d['l'] ?? ''}';

  Widget row(Widget value, {Widget? labelW}) => Padding(
        padding: EdgeInsets.only(left: 6.0 + depth * 12, right: 6, top: 1.5, bottom: 1.5),
        child: Row(children: [
          SizedBox(width: math.max(60.0, labelWidth - depth * 12), child: labelW ?? Text(label, style: G.t(), overflow: TextOverflow.ellipsis, maxLines: 1)),
          Expanded(child: value),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    switch (d['k']) {
      case 'gohead': return _GoHead(form: form, d: d);
      case 'comp': return _CompBlock(form: form, d: d, labelWidth: labelWidth);
      case 'assethead':
        return Container(
          padding: const EdgeInsets.fromLTRB(8, 8, 8, 8),
          decoration: const BoxDecoration(color: G.header, border: Border(bottom: BorderSide(color: G.border))),
          child: Row(children: [
            Icon(gIcon('${d['icon']}'), size: 30, color: gIconColor('${d['icon']}')),
            const SizedBox(width: 10),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(label, style: G.t(size: 13, weight: FontWeight.w600, color: G.textHi), overflow: TextOverflow.ellipsis),
              Text('${d['sub'] ?? ''}', style: G.t(size: 11, color: G.textDim)),
            ])),
          ]),
        );
      case 'addcomp':
        // drop a script (adds it) or a material (assigns it) here, like on Unity's Inspector
        return DragTarget<DragPayload>(
          onWillAcceptWithDetails: (dd) => dd.data.isAsset && (dd.data.type == 'MonoScript' || dd.data.type == 'Material'),
          onAcceptWithDetails: (dd) => Core.I.send('dropOnInspector', {'payload': dd.data.toJson()}),
          builder: (ctx, cand, rej) => Container(
            margin: const EdgeInsets.symmetric(horizontal: 8),
            padding: const EdgeInsets.symmetric(vertical: 14),
            decoration: BoxDecoration(border: Border.all(color: cand.isNotEmpty ? G.accentHi : Colors.transparent), borderRadius: BorderRadius.circular(3)),
            child: Center(child: SizedBox(width: 220, child: GButton(cand.isNotEmpty ? 'Drop to add' : 'Add Component', expand: true, height: 28, onTap: () => addComponentDialog(context)))),
          ),
        );
      case 'matrix': return _MatrixField(form: form, d: d);
      case 'header':
        return Padding(padding: EdgeInsets.fromLTRB(6.0 + depth * 12, 8, 6, 3), child: Text(label, style: G.t(weight: FontWeight.w600, color: G.textHi)));
      case 'note':
        final warn = d['warn'] == true;
        return Container(
          margin: EdgeInsets.fromLTRB(6.0 + depth * 12, 4, 6, 4),
          padding: const EdgeInsets.all(7),
          decoration: BoxDecoration(color: warn ? const Color(0xFF4A3A2A) : const Color(0xFF303030), borderRadius: BorderRadius.circular(3), border: Border.all(color: G.border)),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(warn ? Icons.warning_amber_rounded : Icons.info_outline, size: 15, color: warn ? G.warn : G.textDim),
            const SizedBox(width: 6),
            Expanded(child: Text(label, style: G.t(size: 11.5, color: G.text))),
          ]),
        );
      case 'buttons':
        return Padding(
          padding: EdgeInsets.fromLTRB(6.0 + depth * 12, 6, 6, 6),
          child: Wrap(spacing: 6, runSpacing: 6, children: [
            for (final b in _l(d['items']).map(_j))
              GButton('${b['l']}', primary: b['primary'] == true, icon: '${b['icon'] ?? ''}'.isEmpty ? null : gIcon('${b['icon']}'), onTap: () => act(form, '${b['id']}', 'click')),
          ]),
        );
      case 'image':
        return Padding(
          padding: const EdgeInsets.all(8),
          child: Center(child: Container(
            constraints: const BoxConstraints(maxHeight: 180),
            decoration: BoxDecoration(border: Border.all(color: G.border), color: const Color(0xFF202020)),
            child: Image.network('${Core.I.server.origin}${d['url']}', fit: BoxFit.contain, errorBuilder: (_, __, ___) => const SizedBox(height: 40, child: Icon(Icons.broken_image_outlined, color: G.textDim))),
          )),
        );
      case 'swatch':
        final c = _l(d['color']).map((x) => (x as num).toDouble()).toList();
        final col = Color.from(alpha: 1, red: c[0].clamp(0.0, 1.0), green: c[1].clamp(0.0, 1.0), blue: c[2].clamp(0.0, 1.0));
        return Padding(
          padding: const EdgeInsets.all(10),
          child: Center(child: Container(
            width: 84,
            height: 84,
            decoration: BoxDecoration(shape: BoxShape.circle, gradient: RadialGradient(center: const Alignment(-0.35, -0.4), colors: [Color.lerp(col, Colors.white, 0.45)!, col, Color.lerp(col, Colors.black, 0.6)!], stops: const [0, 0.55, 1])),
            child: d['url'] != null ? ClipOval(child: Opacity(opacity: 0.85, child: Image.network('${Core.I.server.origin}${d['url']}', fit: BoxFit.cover, color: col, colorBlendMode: BlendMode.modulate))) : null,
          )),
        );
      case 'code':
        return Container(
          margin: const EdgeInsets.all(6),
          padding: const EdgeInsets.all(8),
          constraints: const BoxConstraints(maxHeight: 320),
          decoration: BoxDecoration(color: const Color(0xFF232323), border: Border.all(color: G.border), borderRadius: BorderRadius.circular(3)),
          child: SingleChildScrollView(child: SelectableText('${d['text'] ?? ''}', style: G.m(size: 11.5))),
        );
      case 'tabs':
        final opts = _l(d['o']).map((x) => '$x').toList();
        return Padding(
          padding: const EdgeInsets.all(6),
          child: Wrap(spacing: 4, runSpacing: 4, children: [
            for (var i = 0; i < opts.length; i++)
              GButton(opts[i], primary: i == d['v'], onTap: () => act(form, id, 'set', i)),
          ]),
        );
      case 'icon':
        return row(Row(children: [
          Container(
            width: 48, height: 48,
            decoration: BoxDecoration(color: G.field, border: Border.all(color: G.border), borderRadius: BorderRadius.circular(8)),
            clipBehavior: Clip.antiAlias,
            child: d['url'] != null ? Image.network('${Core.I.server.origin}${d['url']}', fit: BoxFit.cover) : Image.asset('assets/images/logo.png', fit: BoxFit.cover),
          ),
          const SizedBox(width: 8),
          Flexible(child: GButton('Select...', onTap: () async {
            final items = await Core.I.call('formAction', {'form': form, 'id': id, 'op': 'pick'});
            if (!context.mounted || items is! List) return;
            final i = await pickDialog(context, 'Select Icon', items.map(PickItem.from).toList());
            if (i != null) act(form, id, 'pickSet', i);
          })),
        ]), labelW: Text('Default Icon', style: G.t()));
      case 'anchors':
        return row(Align(alignment: Alignment.centerLeft, child: GButton('Anchor Presets', icon: Icons.crop_free, onTap: () async {
          final i = await anchorDialog(context);
          if (i != null) act(form, id, 'set', i);
        })), labelW: Text('Anchors', style: G.t()));
      case 'num': return _NumField(form: form, d: d, labelWidth: labelWidth, depth: depth);
      case 'bool':
        return row(Align(alignment: Alignment.centerLeft, child: GCheck(d['v'] == true, onChanged: (v) => act(form, id, 'set', v))));
      case 'str':
        return d['multi'] == true
            ? Padding(
                padding: EdgeInsets.fromLTRB(6.0 + depth * 12, 2, 6, 2),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Text(label, style: G.t()),
                  const SizedBox(height: 2),
                  GTextField(value: '${d['v'] ?? ''}', maxLines: 5, height: 48, onCommit: (v) => act(form, id, 'set', v)),
                ]),
              )
            : row(GTextField(value: '${d['v'] ?? ''}', onCommit: (v) => act(form, id, 'set', v)));
      case 'enum':
        final opts = _l(d['o']).map((x) => '$x').toList();
        return row(GDropdown(options: opts, index: (d['v'] as num?)?.toInt() ?? -1, onSelect: (i) => act(form, id, 'set', i)));
      case 'mask':
        final o = _l(d['o']).map(_j).toList();
        return row(GDropdown(options: o.map((x) => '${x['l']}').toList(), index: -1, label: '${d['v']}', checks: o.map((x) => x['on'] == true).toList(), onSelect: (i) => act(form, id, 'set', i)));
      case 'vec': return _VecField(form: form, d: d, labelWidth: labelWidth, depth: depth);
      case 'color': return row(_ColorSwatch(form: form, d: d));
      case 'obj': return row(_ObjField(form: form, d: d));
      case 'flags':
        final o = _l(d['o']).map((x) => '$x').toList();
        final v = _l(d['v']).map((x) => x == true).toList();
        return row(Row(children: [
          for (var i = 0; i < o.length; i++) ...[
            GCheck(v[i], onChanged: (b) => act(form, id, 'set', [i, b])),
            Text(o[i], style: G.t(color: G.textDim)),
            const SizedBox(width: 8),
          ],
        ]));
      case 'list': return _ListField(form: form, d: d, labelWidth: labelWidth, depth: depth);
      case 'group':
        final open = d['open'] == true;
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          _Foldout(label: label, open: open, depth: depth, onTap: () => act(form, id, 'toggle')),
          if (open) for (final it in _l(d['items'])) FieldItem(form: form, d: _j(it), labelWidth: labelWidth, depth: depth + 1),
        ]);
      case 'event': return _EventField(form: form, d: d, labelWidth: labelWidth, depth: depth);
      default:
        return const SizedBox.shrink();
    }
  }
}

class _Foldout extends StatelessWidget {
  const _Foldout({required this.label, required this.open, required this.depth, required this.onTap, this.trailing});
  final String label;
  final bool open;
  final int depth;
  final VoidCallback onTap;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => InkWell(
        onTap: onTap,
        child: Padding(
          padding: EdgeInsets.only(left: 2.0 + depth * 12, right: 6, top: 2, bottom: 2),
          child: Row(children: [
            Icon(open ? Icons.arrow_drop_down : Icons.arrow_right, size: 18, color: G.textDim),
            Expanded(child: Text(label, style: G.t(), overflow: TextOverflow.ellipsis)),
            if (trailing != null) trailing!,
          ]),
        ),
      );
}

/* ------------------------------------------------------------------ GameObject header */
class _GoHead extends StatelessWidget {
  const _GoHead({required this.form, required this.d});
  final String form;
  final J d;
  @override
  Widget build(BuildContext context) {
    final id = '${d['id']}';
    final tags = _l(d['tags']).map((x) => '$x').toList();
    final layers = _l(d['layers']).map(_j).toList();
    final layerIdx = layers.indexWhere((l) => l['i'] == d['layer']);
    return Container(
      padding: const EdgeInsets.fromLTRB(6, 6, 6, 6),
      decoration: const BoxDecoration(color: G.header, border: Border(bottom: BorderSide(color: G.border))),
      child: Column(children: [
        Row(children: [
          Icon(gIcon('${d['icon']}'), size: 26, color: d['prefab'] == true ? G.prefab : G.text),
          GCheck(d['active'] == true, onChanged: (v) => act(form, id, 'active', v)),
          Expanded(child: GTextField(value: '${d['name']}', onCommit: (v) => act(form, id, 'name', v))),
          const SizedBox(width: 6),
          Text('Static', style: G.t(color: G.textDim)),
          GCheck(d['static'] == true, onChanged: (v) => act(form, id, 'static', v)),
        ]),
        const SizedBox(height: 4),
        Row(children: [
          const SizedBox(width: 4),
          Text('Tag', style: G.t(color: G.textDim)),
          const SizedBox(width: 6),
          Expanded(child: GDropdown(options: [...tags, 'Add Tag...'], index: (d['tag'] as num?)?.toInt() ?? 0, onSelect: (i) => act(form, id, 'tag', i >= tags.length ? -1 : i))),
          const SizedBox(width: 10),
          Text('Layer', style: G.t(color: G.textDim)),
          const SizedBox(width: 6),
          Expanded(child: GDropdown(options: layers.map((l) => '${l['l']}').toList(), index: layerIdx, onSelect: (i) => act(form, id, 'layer', layers[i]['i']))),
        ]),
        if (d['prefab'] == true) ...[
          const SizedBox(height: 5),
          Row(children: [
            const SizedBox(width: 4),
            Text('Prefab', style: G.t(color: G.prefab)),
            const Spacer(),
            GButton('Open', height: 22, onTap: () => act(form, id, 'prefab', 'open')),
            const SizedBox(width: 4),
            GButton('Select', height: 22, onTap: () => act(form, id, 'prefab', 'select')),
            const SizedBox(width: 4),
            MenuButton(
              items: () => [
                MI('Apply All', onTap: () => act(form, id, 'prefab', 'apply')),
                MI('Revert All', onTap: () => act(form, id, 'prefab', 'revert')),
                const MI.sep(),
                MI('Unpack Prefab', onTap: () => act(form, id, 'prefab', 'unpack')),
              ],
              child: Container(
                height: 22,
                padding: const EdgeInsets.symmetric(horizontal: 8),
                decoration: BoxDecoration(color: G.button, borderRadius: BorderRadius.circular(3)),
                child: Row(children: [Text('Overrides', style: G.t(size: 12, color: G.textHi)), const Icon(Icons.arrow_drop_down, size: 16, color: G.textHi)]),
              ),
            ),
          ]),
        ],
      ]),
    );
  }
}

/* ------------------------------------------------------------------ component block */
class _CompBlock extends StatelessWidget {
  const _CompBlock({required this.form, required this.d, required this.labelWidth});
  final String form;
  final J d;
  final double labelWidth;
  @override
  Widget build(BuildContext context) {
    final id = '${d['id']}';
    final open = d['open'] == true;
    final menu = _l(d['menu']).map(_j).toList();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Container(
        height: 26,
        decoration: const BoxDecoration(color: G.header, border: Border(top: BorderSide(color: Color(0xFF4A4A4A)), bottom: BorderSide(color: G.border))),
        child: Row(children: [
          Expanded(
            child: InkWell(
              onTap: () => act(form, id, 'toggle'),
              child: Row(children: [
                Icon(open ? Icons.arrow_drop_down : Icons.arrow_right, size: 18, color: G.textDim),
                Icon(gIcon('${d['icon']}'), size: 15, color: gIconColor('${d['icon']}')),
                if (d['en'] != null) GCheck(d['en'] == true, onChanged: (v) => act(form, id, 'enable', v)) else const SizedBox(width: 6),
                Expanded(child: Text('${d['l']}', style: G.t(weight: FontWeight.w600, color: G.textHi), overflow: TextOverflow.ellipsis)),
              ]),
            ),
          ),
          if (menu.isNotEmpty)
            MenuButton(
              items: () => [for (var i = 0; i < menu.length; i++) MI('${menu[i]['l']}', enabled: menu[i]['disabled'] != true, onTap: () => act(form, id, 'menu', i))],
              child: const SizedBox(width: 30, height: 26, child: Icon(Icons.more_vert, size: 16, color: G.textDim)),
            ),
        ]),
      ),
      if (open)
        Padding(
          padding: const EdgeInsets.only(top: 3, bottom: 6),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [for (final it in _l(d['items'])) FieldItem(form: form, d: _j(it), labelWidth: labelWidth)]),
        ),
    ]);
  }
}

/* ------------------------------------------------------------------ numbers */
class _ScrubLabel extends StatelessWidget {
  const _ScrubLabel({required this.child, required this.onStart, required this.onDelta, required this.onEnd});
  final Widget child;
  final VoidCallback onStart;
  final ValueChanged<double> onDelta;
  final VoidCallback onEnd;
  @override
  Widget build(BuildContext context) => GestureDetector(
        behavior: HitTestBehavior.opaque,
        onHorizontalDragStart: (_) => onStart(),
        onHorizontalDragUpdate: (dd) => onDelta(dd.delta.dx),
        onHorizontalDragEnd: (_) => onEnd(),
        onHorizontalDragCancel: onEnd,
        child: child,
      );
}

class _NumField extends StatefulWidget {
  const _NumField({required this.form, required this.d, required this.labelWidth, required this.depth});
  final String form;
  final J d;
  final double labelWidth;
  final int depth;
  @override
  State<_NumField> createState() => _NumFieldState();
}

class _NumFieldState extends State<_NumField> {
  double? scrubVal;
  late final throttle = Throttle<double>(40, (v) => act(widget.form, id, 'scrub', v));
  String get id => '${widget.d['id']}';
  bool get isInt => widget.d['int'] == true;
  double get value => (widget.d['v'] as num?)?.toDouble() ?? 0;

  @override
  Widget build(BuildContext context) {
    final range = widget.d['range'] is List ? (widget.d['range'] as List).map((x) => (x as num).toDouble()).toList() : null;
    final shown = scrubVal ?? value;
    final field = GTextField(value: fmtNum(shown, isInt: isInt), numeric: true, onCommit: (v) => act(widget.form, id, 'set', v));
    final labelW = _ScrubLabel(
      onStart: () { scrubVal = value; act(widget.form, id, 'scrubStart'); },
      onDelta: (dx) {
        final base = scrubVal ?? value;
        final step = isInt ? 0.1 : math.max(0.01, base.abs() * 0.01);
        var nv = base + dx * step;
        if (range != null) nv = nv.clamp(range[0], range[1]);
        setState(() => scrubVal = nv);
        throttle(isInt ? nv.roundToDouble() : nv);
      },
      onEnd: () { throttle.flush(); setState(() => scrubVal = null); act(widget.form, id, 'scrubEnd'); },
      child: Text('${widget.d['l']}', style: G.t(), overflow: TextOverflow.ellipsis, maxLines: 1),
    );
    final valueW = range == null
        ? field
        : Row(children: [
            Expanded(
              child: SizedBox(
                height: 22,
                child: Slider(
                  value: shown.clamp(range[0], range[1]),
                  min: range[0],
                  max: range[1],
                  onChangeStart: (_) => act(widget.form, id, 'scrubStart'),
                  onChanged: (v) { setState(() => scrubVal = v); throttle(isInt ? v.roundToDouble() : v); },
                  onChangeEnd: (_) { throttle.flush(); setState(() => scrubVal = null); },
                ),
              ),
            ),
            SizedBox(width: 56, child: field),
          ]);
    return Padding(
      padding: EdgeInsets.only(left: 6.0 + widget.depth * 12, right: 6, top: 1.5, bottom: 1.5),
      child: Row(children: [SizedBox(width: math.max(60.0, widget.labelWidth - widget.depth * 12), child: labelW), Expanded(child: valueW)]),
    );
  }
}

class _VecField extends StatefulWidget {
  const _VecField({required this.form, required this.d, required this.labelWidth, required this.depth});
  final String form;
  final J d;
  final double labelWidth;
  final int depth;
  @override
  State<_VecField> createState() => _VecFieldState();
}

class _VecFieldState extends State<_VecField> {
  List<double>? scrub;
  late final throttle = Throttle<List<double>>(40, (v) => act(widget.form, id, 'scrub', v));
  String get id => '${widget.d['id']}';
  List<double> get vals => _l(widget.d['v']).map((x) => (x as num).toDouble()).toList();
  bool get isInt => widget.d['int'] == true;
  static const _axisColors = [G.axisX, G.axisY, G.axisZ, Color(0xFFB0B0B0)];

  @override
  Widget build(BuildContext context) {
    final names = _l(widget.d['names']).map((x) => '$x').toList();
    final v = scrub ?? vals;
    final anim = widget.d['anim'];
    final fill = anim == 'rec' ? const Color(0xFF6A3535) : anim == 'prev' ? const Color(0xFF2F4B6E) : null;
    return Padding(
      padding: EdgeInsets.only(left: 6.0 + widget.depth * 12, right: 6, top: 1.5, bottom: 1.5),
      child: Row(children: [
        SizedBox(width: math.max(60.0, widget.labelWidth - widget.depth * 12), child: Text('${widget.d['l']}', style: G.t(), overflow: TextOverflow.ellipsis, maxLines: 1)),
        for (var i = 0; i < v.length; i++) ...[
          _ScrubLabel(
            onStart: () { scrub = List.of(vals); act(widget.form, id, 'scrubStart'); },
            onDelta: (dx) {
              final cur = scrub ?? List.of(vals);
              final step = isInt ? 0.1 : math.max(0.01, cur[i].abs() * 0.01);
              cur[i] = cur[i] + dx * step;
              setState(() => scrub = cur);
              throttle(cur.map((x) => isInt ? x.roundToDouble() : x).toList());
            },
            onEnd: () { throttle.flush(); setState(() => scrub = null); act(widget.form, id, 'scrubEnd'); },
            child: Container(
              width: 13,
              height: 22,
              alignment: Alignment.center,
              child: Text(i < names.length ? names[i] : '', style: G.t(size: 11.5, color: names.length >= 3 && i < 3 && names[0] == 'X' ? _axisColors[i] : G.textDim, weight: FontWeight.w600)),
            ),
          ),
          Expanded(
            child: LayoutBuilder(builder: (ctx, bc) {
              // Narrow inspector (phone): smaller text and fewer decimals so the number fits.
              final fs = bc.maxWidth < 52 ? 11.5 : G.fs;
              final cap = math.max(3, ((bc.maxWidth - 7) / (fs * 0.6)).floor());
              return GTextField(
                key: ValueKey('$id/$i'),
                value: fmtNum(v[i], isInt: isInt),
                display: fitNum(v[i], cap, isInt: isInt),
                fontSize: fs,
                fill: fill,
                numeric: true,
                onCommit: (s) {
                  final arr = vals.map((x) => fmtNum(x) as Object).toList();
                  arr[i] = s;
                  act(widget.form, id, 'set', arr);
                },
              );
            }),
          ),
          if (i < v.length - 1) const SizedBox(width: 3),
        ],
      ]),
    );
  }
}

/* ------------------------------------------------------------------ colour / object */
class _ColorSwatch extends StatelessWidget {
  const _ColorSwatch({required this.form, required this.d});
  final String form;
  final J d;
  @override
  Widget build(BuildContext context) {
    final v = _l(d['v']).map((x) => (x as num).toDouble()).toList();
    final col = Color.from(alpha: 1, red: v[0].clamp(0.0, 1.0), green: v[1].clamp(0.0, 1.0), blue: v[2].clamp(0.0, 1.0));
    final a = v.length > 3 ? v[3].clamp(0.0, 1.0) : 1.0;
    final id = '${d['id']}';
    return GestureDetector(
      onTap: () async {
        act(form, id, 'scrubStart');
        final th = Throttle<List<double>>(50, (c) => act(form, id, 'scrub', c));
        await colorDialog(context, v, (c) => th(c));
        th.flush();
      },
      child: Container(
        height: 20,
        decoration: BoxDecoration(border: Border.all(color: const Color(0xFF1A1A1A)), borderRadius: BorderRadius.circular(2)),
        child: Column(children: [
          Expanded(child: Container(color: col)),
          Container(height: 3, color: Colors.black, alignment: Alignment.centerLeft, child: FractionallySizedBox(widthFactor: a, child: Container(color: Colors.white))),
        ]),
      ),
    );
  }
}

class _ObjField extends StatelessWidget {
  const _ObjField({required this.form, required this.d});
  final String form;
  final J d;
  @override
  Widget build(BuildContext context) {
    final id = '${d['id']}';
    final none = d['none'] == true;
    final locked = d['locked'] == true;
    // drag a GameObject from the Hierarchy or an asset from the Project window onto the field
    return DragTarget<DragPayload>(
      onWillAcceptWithDetails: (dd) => !locked,
      onAcceptWithDetails: (dd) => act(form, id, 'drop', dd.data.toJson()),
      builder: (ctx, cand, rej) => _box(context, id, none, locked, cand.isNotEmpty),
    );
  }

  Widget _box(BuildContext context, String id, bool none, bool locked, bool hover) {
    return Container(
      height: 22,
      decoration: BoxDecoration(color: locked ? const Color(0xFF333333) : hover ? const Color(0xFF2C4F73) : G.field, border: Border.all(color: hover ? G.accentHi : G.fieldBorder), borderRadius: BorderRadius.circular(2)),
      child: Row(children: [
        Expanded(
          child: InkWell(
            onTap: () async {
              if (!none || locked) {
                act(form, id, 'click');
              } else {
                await _pick(context, id);
              }
            },
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4),
              child: Row(children: [
                if (!none) ...[Icon(gIcon('${d['icon']}'), size: 13, color: gIconColor('${d['icon']}')), const SizedBox(width: 4)],
                Expanded(child: Text('${d['v']}', style: G.t(color: none ? G.textDim : G.text), overflow: TextOverflow.ellipsis, maxLines: 1)),
              ]),
            ),
          ),
        ),
        if (!locked)
          InkWell(
            onTap: () => _pick(context, id),
            child: Container(
              width: 22,
              alignment: Alignment.center,
              decoration: const BoxDecoration(border: Border(left: BorderSide(color: G.fieldBorder))),
              child: const Icon(Icons.adjust, size: 13, color: G.textDim),
            ),
          ),
      ]),
    );
  }

  Future<void> _pick(BuildContext context, String id) async {
    final items = await Core.I.call('formAction', {'form': form, 'id': id, 'op': 'pick'});
    if (!context.mounted || items is! List) return;
    final i = await pickDialog(context, 'Select ${d['type'] ?? 'Object'}', items.map(PickItem.from).toList());
    if (i != null) act(form, id, 'pickSet', i);
  }
}

/* ------------------------------------------------------------------ lists & events */
class _ListField extends StatelessWidget {
  const _ListField({required this.form, required this.d, required this.labelWidth, required this.depth});
  final String form;
  final J d;
  final double labelWidth;
  final int depth;
  @override
  Widget build(BuildContext context) {
    final id = '${d['id']}';
    final open = d['open'] == true;
    final items = _l(d['items']);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      _Foldout(
        label: '${d['l']}',
        open: open,
        depth: depth,
        onTap: () => act(form, id, 'toggle'),
        trailing: SizedBox(width: 56, child: GTextField(value: '${d['size']}', numeric: true, align: TextAlign.right, onCommit: (v) => act(form, id, 'resize', v))),
      ),
      if (open) ...[
        for (final it in items) FieldItem(form: form, d: _j(it), labelWidth: labelWidth, depth: depth + 1),
        Padding(
          padding: const EdgeInsets.only(right: 6),
          child: Row(mainAxisAlignment: MainAxisAlignment.end, children: [
            GIconButton(Icons.add, size: 15, height: 20, onTap: () => act(form, id, 'add')),
            GIconButton(Icons.remove, size: 15, height: 20, onTap: items.isEmpty ? null : () => act(form, id, 'remove')),
          ]),
        ),
      ],
    ]);
  }
}

class _EventField extends StatelessWidget {
  const _EventField({required this.form, required this.d, required this.labelWidth, required this.depth});
  final String form;
  final J d;
  final double labelWidth;
  final int depth;
  @override
  Widget build(BuildContext context) {
    final id = '${d['id']}';
    final entries = _l(d['entries']).map(_j).toList();
    return Container(
      margin: EdgeInsets.fromLTRB(6.0 + depth * 12, 4, 6, 4),
      decoration: BoxDecoration(border: Border.all(color: G.border), borderRadius: BorderRadius.circular(3), color: const Color(0xFF333333)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Container(padding: const EdgeInsets.fromLTRB(6, 4, 6, 4), color: G.header, child: Text('${d['l']} ()', style: G.t(weight: FontWeight.w500))),
        if (entries.isEmpty) Padding(padding: const EdgeInsets.all(6), child: Text('List is Empty', style: G.t(color: G.textDim))),
        for (final e in entries)
          Container(
            padding: const EdgeInsets.symmetric(vertical: 3),
            decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: G.line))),
            child: Column(children: [
              FieldItem(form: form, d: _j(e['obj']), labelWidth: 64),
              FieldItem(form: form, d: _j(e['fn']), labelWidth: 64),
              if (e['arg'] != null) FieldItem(form: form, d: _j(e['arg']), labelWidth: 64),
            ]),
          ),
        Row(mainAxisAlignment: MainAxisAlignment.end, children: [
          GIconButton(Icons.add, size: 15, height: 20, onTap: () => act(form, id, 'add')),
          GIconButton(Icons.remove, size: 15, height: 20, onTap: entries.isEmpty ? null : () => act(form, id, 'remove')),
        ]),
      ]),
    );
  }
}


/// Physics Layer Collision Matrix: a triangle of toggles, one per pair of named layers.
class _MatrixField extends StatelessWidget {
  const _MatrixField({required this.form, required this.d});
  final String form;
  final J d;
  @override
  Widget build(BuildContext context) {
    final labels = _l(d['labels']).map((x) => '$x').toList();
    final idx = _l(d['idx']).map((x) => (x as num).toInt()).toList();
    final v = _l(d['v']).map((r) => _l(r).map((x) => x == true).toList()).toList();
    final n = labels.length;
    const cell = 22.0;
    const labelW = 110.0;
    final id = '${d['id']}';
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.fromLTRB(8, 4, 8, 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        // column headers, written vertically like Unity (last layer first)
        Row(children: [
          const SizedBox(width: labelW),
          for (var c = n - 1; c >= 0; c--)
            SizedBox(
              width: cell,
              height: 84,
              child: RotatedBox(quarterTurns: 3, child: Align(alignment: Alignment.centerLeft, child: Text(labels[c], style: G.t(size: 11), overflow: TextOverflow.ellipsis))),
            ),
        ]),
        for (var r = 0; r < n; r++)
          Row(children: [
            SizedBox(width: labelW, child: Text(labels[r], style: G.t(size: 11.5), textAlign: TextAlign.right, overflow: TextOverflow.ellipsis)),
            const SizedBox(width: 4),
            for (var c = n - 1; c >= 0; c--)
              SizedBox(
                width: cell,
                height: cell,
                child: c < r
                    ? null
                    : Center(child: GCheck(v[r][c], onChanged: (on) => act(form, id, 'set', [idx[r], idx[c], on]))),
              ),
          ]),
      ]),
    );
  }
}
