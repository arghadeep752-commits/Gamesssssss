import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'core.dart';
import 'theme.dart';
import 'widgets.dart';

/// Editor window frame used by all dialogs: title bar, body, buttons.
class GWindow extends StatelessWidget {
  const GWindow({super.key, required this.title, required this.child, this.actions = const [], this.width = 460, this.height, this.padding = const EdgeInsets.all(10), this.icon});
  final String title;
  final Widget child;
  final List<Widget> actions;
  final double width;
  final double? height;
  final EdgeInsets padding;
  final IconData? icon;
  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final inset = MediaQuery.viewInsetsOf(context).bottom;
    final maxH = size.height - inset - 16;
    return Dialog(
      insetPadding: const EdgeInsets.all(8),
      backgroundColor: G.panel,
      clipBehavior: Clip.antiAlias,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: math.min(width, size.width - 16), maxHeight: math.max(120.0, maxH)),
        child: SizedBox(
          width: math.min(width, size.width - 16),
          height: height == null ? null : math.min(height!, math.max(120.0, maxH)),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Container(
              height: 28,
              padding: const EdgeInsets.only(left: 10),
              color: G.tabStrip,
              child: Row(children: [
                if (icon != null) ...[Icon(icon, size: 14, color: G.textDim), const SizedBox(width: 6)],
                Expanded(child: Text(title, style: G.t(weight: FontWeight.w600, color: G.textHi), overflow: TextOverflow.ellipsis)),
                GIconButton(Icons.close, size: 15, onTap: () => Navigator.of(context).maybePop(), height: 28, width: 34),
              ]),
            ),
            if (height != null) Expanded(child: Padding(padding: padding, child: child)) else Flexible(child: Padding(padding: padding, child: child)),
            if (actions.isNotEmpty)
              Container(
                padding: const EdgeInsets.fromLTRB(10, 6, 10, 8),
                decoration: const BoxDecoration(border: Border(top: BorderSide(color: G.border))),
                child: Wrap(alignment: WrapAlignment.end, spacing: 6, runSpacing: 6, children: actions),
              ),
          ]),
        ),
      ),
    );
  }
}

Future<T?> showWin<T>(BuildContext context, Widget w) => showDialog<T>(context: context, barrierColor: Colors.black45, builder: (_) => w);

Future<String?> promptDialog(BuildContext context, String title, {String value = '', String hint = '', String ok = 'OK'}) {
  final c = TextEditingController(text: value)..selection = TextSelection(baseOffset: 0, extentOffset: value.length);
  return showWin<String>(context, Builder(builder: (ctx) {
    void done() => Navigator.of(ctx).pop(c.text);
    return GWindow(title: title, width: 380, actions: [
      GButton('Cancel', onTap: () => Navigator.of(ctx).pop()),
      GButton(ok, primary: true, onTap: done),
    ], child: Container(
      height: 30,
      decoration: BoxDecoration(color: G.field, border: Border.all(color: G.accent), borderRadius: BorderRadius.circular(2)),
      child: TextField(controller: c, autofocus: true, style: G.t(size: 13), cursorWidth: 1.2, onSubmitted: (_) => done(),
          decoration: InputDecoration(isCollapsed: true, border: InputBorder.none, hintText: hint, hintStyle: G.t(color: G.textOff), contentPadding: const EdgeInsets.fromLTRB(8, 7, 8, 7))),
    ));
  }));
}

Future<bool> confirmDialog(BuildContext context, String title, String text, {String ok = 'OK', bool danger = false}) async {
  final r = await showWin<bool>(context, Builder(builder: (ctx) => GWindow(title: title, width: 420, actions: [
        GButton('Cancel', onTap: () => Navigator.of(ctx).pop(false)),
        GButton(ok, primary: !danger, danger: danger, onTap: () => Navigator.of(ctx).pop(true)),
      ], child: SingleChildScrollView(child: Text(text, style: G.t(size: 12.5))))));
  return r == true;
}

Future<int?> chooseDialog(BuildContext context, String title, String text, List<Map<String, dynamic>> buttons) {
  return showWin<int>(context, Builder(builder: (ctx) => GWindow(title: title, width: 440, actions: [
        for (var i = 0; i < buttons.length; i++)
          GButton('${buttons[i]['label']}', primary: buttons[i]['primary'] == true, danger: buttons[i]['danger'] == true, onTap: () => Navigator.of(ctx).pop(i)),
      ], child: SingleChildScrollView(child: Text(text, style: G.t(size: 12.5))))));
}

class PickItem {
  PickItem(this.label, {this.sub = '', this.icon = ''});
  final String label;
  final String sub;
  final String icon;
  static PickItem from(dynamic j) {
    final m = Map<String, dynamic>.from(j as Map);
    return PickItem('${m['label'] ?? ''}', sub: '${m['sub'] ?? ''}', icon: '${m['icon'] ?? ''}');
  }
}

/// Searchable list (object picker, open scene...). Returns the chosen index.
Future<int?> pickDialog(BuildContext context, String title, List<PickItem> items) {
  return showWin<int>(context, _PickList(title: title, items: items));
}

class _PickList extends StatefulWidget {
  const _PickList({required this.title, required this.items});
  final String title;
  final List<PickItem> items;
  @override
  State<_PickList> createState() => _PickListState();
}

class _PickListState extends State<_PickList> {
  String q = '';
  @override
  Widget build(BuildContext context) {
    final shown = <int>[];
    for (var i = 0; i < widget.items.length; i++) {
      final it = widget.items[i];
      if (q.isEmpty || it.label.toLowerCase().contains(q) || it.sub.toLowerCase().contains(q)) shown.add(i);
    }
    return GWindow(title: widget.title, width: 480, height: 420, padding: EdgeInsets.zero, child: Column(children: [
      Padding(padding: const EdgeInsets.all(8), child: SearchBox(height: 26, onChanged: (v) => setState(() => q = v.toLowerCase()))),
      Expanded(
        child: Container(
          color: G.list,
          child: shown.isEmpty
              ? Center(child: Text('Nothing found', style: G.t(color: G.textDim)))
              : ListView.builder(
                  itemExtent: 30,
                  itemCount: shown.length,
                  itemBuilder: (_, k) {
                    final i = shown[k];
                    final it = widget.items[i];
                    return InkWell(
                      onTap: () => Navigator.of(context).pop(i),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10),
                        decoration: BoxDecoration(color: k.isOdd ? G.rowAlt : null),
                        child: Row(children: [
                          Icon(gIcon(it.icon), size: 15, color: gIconColor(it.icon)),
                          const SizedBox(width: 8),
                          Expanded(child: Text(it.label, style: G.t(size: 12.5), overflow: TextOverflow.ellipsis)),
                          if (it.sub.isNotEmpty) Flexible(child: Text(it.sub, style: G.t(size: 11, color: G.textDim), overflow: TextOverflow.ellipsis)),
                        ]),
                      ),
                    );
                  },
                ),
        ),
      ),
    ]));
  }
}

/* ------------------------------------------------------------------ color picker */
Future<void> colorDialog(BuildContext context, List<double> start, ValueChanged<List<double>> onChange) {
  return showWin<void>(context, _ColorPicker(start: start, onChange: onChange));
}

class _ColorPicker extends StatefulWidget {
  const _ColorPicker({required this.start, required this.onChange});
  final List<double> start;
  final ValueChanged<List<double>> onChange;
  @override
  State<_ColorPicker> createState() => _ColorPickerState();
}

class _ColorPickerState extends State<_ColorPicker> {
  late HSVColor hsv;
  late double a;
  late final hex = TextEditingController();
  @override
  void initState() {
    super.initState();
    final s = widget.start;
    hsv = HSVColor.fromColor(Color.from(alpha: 1, red: s[0].clamp(0.0, 1.0), green: s[1].clamp(0.0, 1.0), blue: s[2].clamp(0.0, 1.0)));
    a = s.length > 3 ? s[3].clamp(0.0, 1.0).toDouble() : 1.0;
    hex.text = _hex();
  }

  Color get rgb => hsv.toColor();
  String _hex() {
    final c = rgb;
    String h(double v) => (v * 255).round().clamp(0, 255).toRadixString(16).padLeft(2, '0');
    return (h(c.r) + h(c.g) + h(c.b)).toUpperCase();
  }

  void emit({bool updateHex = true}) {
    final c = rgb;
    widget.onChange([c.r, c.g, c.b, a]);
    if (updateHex) hex.text = _hex();
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final c = rgb;
    return GWindow(title: 'Color', width: 420, actions: [GButton('Done', primary: true, onTap: () => Navigator.of(context).pop())], child: SingleChildScrollView(child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      SizedBox(
        width: 170,
        height: 150,
        child: LayoutBuilder(builder: (ctx, bc) {
          void at(Offset p) {
            hsv = hsv.withSaturation((p.dx / bc.maxWidth).clamp(0.0, 1.0)).withValue(1 - (p.dy / bc.maxHeight).clamp(0.0, 1.0));
            emit();
          }
          return GestureDetector(
            onPanDown: (d) => at(d.localPosition),
            onPanUpdate: (d) => at(d.localPosition),
            child: CustomPaint(size: Size(bc.maxWidth, bc.maxHeight), painter: _SVPainter(hsv)),
          );
        }),
      ),
      const SizedBox(width: 12),
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Expanded(child: Container(height: 26, decoration: BoxDecoration(color: c.withValues(alpha: a), border: Border.all(color: G.border), borderRadius: BorderRadius.circular(2)))),
          ]),
          const SizedBox(height: 6),
          _label('Hue'),
          SizedBox(height: 18, child: _GradientSlider(value: hsv.hue / 360, colors: const [Color(0xFFFF0000), Color(0xFFFFFF00), Color(0xFF00FF00), Color(0xFF00FFFF), Color(0xFF0000FF), Color(0xFFFF00FF), Color(0xFFFF0000)], onChanged: (v) { hsv = hsv.withHue((v * 360).clamp(0.0, 359.9)); emit(); })),
          _label('Alpha'),
          SizedBox(height: 18, child: _GradientSlider(value: a, colors: [c.withValues(alpha: 0), c.withValues(alpha: 1)], onChanged: (v) { a = v; emit(updateHex: false); })),
          const SizedBox(height: 6),
          Row(children: [
            Text('Hex #', style: G.t(color: G.textDim)),
            const SizedBox(width: 6),
            Expanded(child: SizedBox(height: 24, child: TextField(controller: hex, style: G.m(size: 12), decoration: InputDecoration(isCollapsed: true, filled: true, fillColor: G.field, border: const OutlineInputBorder(borderSide: BorderSide(color: G.fieldBorder)), contentPadding: const EdgeInsets.fromLTRB(6, 5, 6, 5)),
                onSubmitted: (v) {
                  final s = v.replaceAll('#', '').trim();
                  if (s.length == 6) {
                    final n = int.tryParse(s, radix: 16);
                    if (n != null) {
                      hsv = HSVColor.fromColor(Color(0xFF000000 | n));
                      emit();
                    }
                  }
                }))),
          ]),
          const SizedBox(height: 6),
          Text('R ${(c.r * 255).round()}   G ${(c.g * 255).round()}   B ${(c.b * 255).round()}   A ${(a * 255).round()}', style: G.t(size: 11, color: G.textDim)),
        ]),
      ),
    ])));
  }

  Widget _label(String s) => Padding(padding: const EdgeInsets.only(top: 4, bottom: 2), child: Text(s, style: G.t(size: 11, color: G.textDim)));
}

class _SVPainter extends CustomPainter {
  _SVPainter(this.hsv);
  final HSVColor hsv;
  @override
  void paint(Canvas canvas, Size size) {
    final r = Offset.zero & size;
    final hue = HSVColor.fromAHSV(1, hsv.hue, 1, 1).toColor();
    canvas.drawRect(r, Paint()..shader = LinearGradient(colors: [Colors.white, hue]).createShader(r));
    canvas.drawRect(r, Paint()..shader = const LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Colors.transparent, Colors.black]).createShader(r));
    final p = Offset(hsv.saturation * size.width, (1 - hsv.value) * size.height);
    canvas.drawCircle(p, 6, Paint()..style = PaintingStyle.stroke..strokeWidth = 2..color = hsv.value > 0.5 ? Colors.black : Colors.white);
  }

  @override
  bool shouldRepaint(_SVPainter old) => old.hsv != hsv;
}

class _GradientSlider extends StatelessWidget {
  const _GradientSlider({required this.value, required this.colors, required this.onChanged});
  final double value;
  final List<Color> colors;
  final ValueChanged<double> onChanged;
  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(builder: (ctx, bc) {
      void at(double x) => onChanged((x / bc.maxWidth).clamp(0.0, 1.0));
      return GestureDetector(
        onPanDown: (d) => at(d.localPosition.dx),
        onPanUpdate: (d) => at(d.localPosition.dx),
        child: Stack(clipBehavior: Clip.none, children: [
          Positioned.fill(child: Container(margin: const EdgeInsets.symmetric(vertical: 3), decoration: BoxDecoration(gradient: LinearGradient(colors: colors), border: Border.all(color: G.border), borderRadius: BorderRadius.circular(2)))),
          Positioned(left: value * bc.maxWidth - 3, top: 0, bottom: 0, child: Container(width: 6, decoration: BoxDecoration(color: Colors.white, border: Border.all(color: Colors.black54), borderRadius: BorderRadius.circular(2)))),
        ]),
      );
    });
  }
}

/* ------------------------------------------------------------------ anchor presets */
const _anchorH = [0.0, 0.5, 1.0, -1.0];
const _anchorV = [1.0, 0.5, 0.0, -1.0];

Future<int?> anchorDialog(BuildContext context) {
  return showWin<int>(context, Builder(builder: (ctx) => GWindow(title: 'Anchor Presets', width: 300, child: Column(mainAxisSize: MainAxisSize.min, children: [
        Text('Columns: left, center, right, stretch.  Rows: top, middle, bottom, stretch.', style: G.t(size: 11, color: G.textDim)),
        const SizedBox(height: 8),
        for (var r = 0; r < 4; r++)
          Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            for (var c = 0; c < 4; c++)
              InkWell(
                onTap: () => Navigator.of(ctx).pop(r * 4 + c),
                child: Container(width: 52, height: 52, margin: const EdgeInsets.all(3), color: G.field, child: CustomPaint(painter: _AnchorCell(_anchorH[c], _anchorV[r]))),
              ),
          ]),
      ]))));
}

class _AnchorCell extends CustomPainter {
  _AnchorCell(this.h, this.v);
  final double h, v;
  @override
  void paint(Canvas canvas, Size s) {
    final box = Rect.fromLTWH(14, 14, s.width - 28, s.height - 28);
    canvas.drawRect(box, Paint()..style = PaintingStyle.stroke..color = const Color(0xFF9A9A9A));
    final red = Paint()..color = const Color(0xFFE04848)..strokeWidth = 2;
    if (h < 0) canvas.drawLine(Offset(6, s.height / 2), Offset(s.width - 6, s.height / 2), red);
    if (v < 0) canvas.drawLine(Offset(s.width / 2, 6), Offset(s.width / 2, s.height - 6), red);
    if (h >= 0 && v >= 0) canvas.drawCircle(Offset(box.left + h * box.width, box.top + (1 - v) * box.height), 3.5, red);
  }

  @override
  bool shouldRepaint(_AnchorCell o) => false;
}

/* ------------------------------------------------------------------ add component */
Future<void> addComponentDialog(BuildContext context) async {
  final cats = await Core.I.call('addComponentList');
  if (!context.mounted || cats is! List) return;
  final v = await showWin<String>(context, _AddComponent(cats: cats.map((c) => Map<String, dynamic>.from(c as Map)).toList()));
  if (v != null) Core.I.send('addComponent', {'value': v});
}

class _AddComponent extends StatefulWidget {
  const _AddComponent({required this.cats});
  final List<Map<String, dynamic>> cats;
  @override
  State<_AddComponent> createState() => _AddComponentState();
}

class _AddComponentState extends State<_AddComponent> {
  String q = '';
  String? cat;
  List<Map<String, dynamic>> itemsOf(Map<String, dynamic> c) => ((c['items'] as List?) ?? const []).map((x) => Map<String, dynamic>.from(x as Map)).toList();
  IconData catIcon(String n) => n == 'Scripts' ? Icons.code : n.startsWith('Physics') ? Icons.fitness_center : n == 'UI' ? Icons.web_asset : n == 'Audio' ? Icons.volume_up_outlined : n == 'Effects' ? Icons.auto_awesome : n == 'Rendering' ? Icons.videocam_outlined : n == 'Mesh' ? Icons.grid_on : Icons.extension_outlined;

  Widget row(IconData ic, String label, VoidCallback onTap, {bool arrow = false, Color? color}) => InkWell(
        onTap: onTap,
        child: Container(
          height: 30,
          padding: const EdgeInsets.symmetric(horizontal: 10),
          child: Row(children: [
            Icon(ic, size: 15, color: color ?? G.textDim),
            const SizedBox(width: 8),
            Expanded(child: Text(label, style: G.t(size: 12.5), overflow: TextOverflow.ellipsis)),
            if (arrow) const Icon(Icons.chevron_right, size: 16, color: G.textDim),
          ]),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final rows = <Widget>[];
    if (q.isNotEmpty) {
      for (final c in widget.cats) {
        for (final it in itemsOf(c)) {
          if ('${it['label']}'.toLowerCase().contains(q)) rows.add(row(c['name'] == 'Scripts' ? Icons.code : Icons.extension_outlined, '${it['label']}', () => Navigator.of(context).pop('${it['value']}')));
        }
      }
      final clean = q.replaceAll(RegExp(r'\W'), '');
      rows.add(row(Icons.add, 'New script "${clean.isEmpty ? 'NewBehaviourScript' : clean}"', () => Navigator.of(context).pop('new:$clean'), color: G.ok));
    } else if (cat != null) {
      rows.add(InkWell(onTap: () => setState(() => cat = null), child: Container(height: 30, color: G.header, padding: const EdgeInsets.symmetric(horizontal: 6), child: Row(children: [const Icon(Icons.chevron_left, size: 18, color: G.text), Text(cat!, style: G.t(weight: FontWeight.w600))]))));
      final c = widget.cats.firstWhere((x) => x['name'] == cat, orElse: () => <String, dynamic>{});
      final list = itemsOf(c);
      if (list.isEmpty) rows.add(Padding(padding: const EdgeInsets.all(12), child: Text(cat == 'Scripts' ? 'No scripts yet. Create one with "New script".' : 'Empty', style: G.t(color: G.textDim))));
      for (final it in list) {
        rows.add(row(cat == 'Scripts' ? Icons.code : catIcon(cat!), '${it['label']}', () => Navigator.of(context).pop('${it['value']}'), color: cat == 'Scripts' ? const Color(0xFF8FD36B) : null));
      }
    } else {
      for (final c in widget.cats) {
        rows.add(row(catIcon('${c['name']}'), '${c['name']}', () => setState(() => cat = '${c['name']}'), arrow: true));
      }
      rows.add(row(Icons.add, 'New script', () => Navigator.of(context).pop('new:'), color: G.ok));
    }
    return GWindow(title: 'Add Component', width: 340, height: 420, padding: EdgeInsets.zero, child: Column(children: [
      Padding(padding: const EdgeInsets.all(8), child: SearchBox(height: 26, onChanged: (v) => setState(() => q = v.trim().toLowerCase()))),
      Expanded(child: Container(color: G.list, child: ListView(children: rows))),
    ]));
  }
}
