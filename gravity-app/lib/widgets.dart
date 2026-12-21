import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'theme.dart';

final messengerKey = GlobalKey<ScaffoldMessengerState>();
final navKey = GlobalKey<NavigatorState>();

void showToast(String msg, [String kind = '']) {
  final m = messengerKey.currentState;
  if (m == null) return;
  m.hideCurrentSnackBar();
  m.showSnackBar(SnackBar(
    duration: Duration(milliseconds: kind == 'err' ? 3500 : 1800),
    width: 420,
    content: Row(children: [
      Icon(kind == 'err' ? Icons.error_outline : kind == 'ok' ? Icons.check_circle_outline : Icons.info_outline, size: 16, color: kind == 'err' ? G.error : kind == 'ok' ? G.ok : G.textDim),
      const SizedBox(width: 8),
      Expanded(child: Text(msg, style: G.t(color: G.textHi), maxLines: 3, overflow: TextOverflow.ellipsis)),
    ]),
  ));
}

/// A number shortened to fit [maxChars] characters (fewer decimals), for narrow fields.
String fitNum(num v, int maxChars, {bool isInt = false}) {
  final full = fmtNum(v, isInt: isInt);
  if (full.length <= maxChars || isInt) return full;
  for (var d = 4; d >= 0; d--) {
    var s = v.toStringAsFixed(d);
    if (s.contains('.')) {
      s = s.replaceFirst(RegExp(r'0+$'), '');
      if (s.endsWith('.')) s = s.substring(0, s.length - 1);
    }
    if (s == '-0') s = '0';
    if (s.length <= maxChars) return s;
  }
  return v.toStringAsExponential(0);
}

String fmtNum(num? v, {bool isInt = false}) {
  if (v == null) return '0';
  if (isInt || v == v.roundToDouble() && v.abs() < 1e12) return v.round().toString();
  var s = v.toStringAsFixed(5);
  s = s.replaceFirst(RegExp(r'0+$'), '');
  if (s.endsWith('.')) s = s.substring(0, s.length - 1);
  return s == '-0' ? '0' : s;
}

/* ------------------------------------------------------------------ menus */
class MI {
  const MI(this.label, {this.onTap, this.children, this.enabled = true, this.shortcut, this.icon, this.checked})
      : sep = false;
  const MI.sep()
      : label = '', onTap = null, children = null, enabled = false, shortcut = null, icon = null, checked = null, sep = true;
  final String label;
  final VoidCallback? onTap;
  final List<MI>? children;
  final bool enabled;
  final String? shortcut;
  final IconData? icon;
  final bool? checked;
  final bool sep;
}

/// Top-level items of the editor's menu bar (File, Edit...): compact like a desktop menu bar.
List<Widget> buildMenuBar(List<MI> items, {bool compact = false}) => [
      for (final m in items)
        SubmenuButton(
          style: ButtonStyle(padding: WidgetStatePropertyAll(EdgeInsets.symmetric(horizontal: compact ? 6 : 8)), minimumSize: const WidgetStatePropertyAll(Size(0, 32))),
          menuChildren: buildMenu(m.children ?? const []),
          child: Text(m.label, style: G.t(size: compact ? 12 : 12.5)),
        ),
    ];

List<Widget> buildMenu(List<MI> items) {
  final out = <Widget>[];
  for (final m in items) {
    if (m.sep) {
      out.add(const Padding(padding: EdgeInsets.symmetric(vertical: 3), child: Divider(height: 1, color: Color(0xFF3A3A3A))));
      continue;
    }
    final lead = m.checked != null
        ? SizedBox(width: 16, child: m.checked! ? const Icon(Icons.check, size: 14, color: G.textHi) : null)
        : (m.icon != null ? Icon(m.icon, size: 15, color: G.textDim) : null);
    if (m.children != null) {
      out.add(SubmenuButton(
        leadingIcon: lead,
        menuChildren: buildMenu(m.children!),
        child: Text(m.label, style: G.t(size: 12.5)),
      ));
    } else {
      out.add(MenuItemButton(
        onPressed: m.enabled ? m.onTap : null,
        leadingIcon: lead,
        trailingIcon: m.shortcut == null ? null : Padding(padding: const EdgeInsets.only(left: 24), child: Text(m.shortcut!, style: G.t(size: 11.5, color: G.textOff))),
        child: Text(m.label, style: G.t(size: 12.5, color: m.enabled ? G.text : G.textOff)),
      ));
    }
  }
  return out;
}

/// Long-press (or right-click) opens a context menu at the finger.
class ContextMenuArea extends StatefulWidget {
  const ContextMenuArea({super.key, required this.child, required this.items, this.onTap, this.onDoubleTap, this.onLongPressStart});
  final Widget child;
  final List<MI> Function() items;
  final VoidCallback? onTap;
  final VoidCallback? onDoubleTap;
  final VoidCallback? onLongPressStart;
  @override
  State<ContextMenuArea> createState() => _ContextMenuAreaState();
}

class _ContextMenuAreaState extends State<ContextMenuArea> {
  final ctl = MenuController();
  List<MI> items = const [];
  void open(Offset p) {
    widget.onLongPressStart?.call();
    setState(() => items = widget.items());
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && items.isNotEmpty) ctl.open(position: p);
    });
  }

  @override
  Widget build(BuildContext context) {
    return MenuAnchor(
      controller: ctl,
      menuChildren: buildMenu(items),
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: widget.onTap,
        onDoubleTap: widget.onDoubleTap,
        onLongPressStart: (d) => open(d.localPosition),
        onSecondaryTapDown: (d) => open(d.localPosition),
        child: widget.child,
      ),
    );
  }
}

/// A button that opens a dropdown menu.
class MenuButton extends StatelessWidget {
  const MenuButton({super.key, required this.items, required this.child, this.tooltip});
  final List<MI> Function() items;
  final Widget child;
  final String? tooltip;
  @override
  Widget build(BuildContext context) {
    return MenuAnchor(
      menuChildren: buildMenu(items()),
      builder: (ctx, ctl, _) => InkWell(
        onTap: () => ctl.isOpen ? ctl.close() : ctl.open(),
        child: tooltip == null ? child : Tooltip(message: tooltip!, child: child),
      ),
    );
  }
}

/* ------------------------------------------------------------------ basic controls */
class GButton extends StatelessWidget {
  const GButton(this.label, {super.key, this.onTap, this.primary = false, this.icon, this.height = 24, this.danger = false, this.expand = false});
  final String label;
  final VoidCallback? onTap;
  final bool primary;
  final bool danger;
  final IconData? icon;
  final double height;
  final bool expand;
  @override
  Widget build(BuildContext context) {
    final bg = onTap == null ? const Color(0xFF4A4A4A) : danger ? const Color(0xFF9A3B3B) : primary ? G.accent : G.button;
    final fg = onTap == null ? G.textOff : G.textHi;
    return Material(
      color: bg,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(3), side: const BorderSide(color: Color(0xFF2A2A2A))),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(3),
        child: Container(
          height: height,
          padding: const EdgeInsets.symmetric(horizontal: 10),
          child: Row(mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min, mainAxisAlignment: MainAxisAlignment.center, children: [
            if (icon != null) ...[Icon(icon, size: 15, color: fg), if (label.isNotEmpty) const SizedBox(width: 5)],
            if (label.isNotEmpty) Flexible(child: Text(label, style: G.t(color: fg, size: 12), overflow: TextOverflow.ellipsis, maxLines: 1)),
          ]),
        ),
      ),
    );
  }
}

class GIconButton extends StatelessWidget {
  const GIconButton(this.icon, {super.key, this.onTap, this.on = false, this.tooltip, this.size = 16, this.width = 28, this.height = 24, this.color});
  final IconData icon;
  final VoidCallback? onTap;
  final bool on;
  final String? tooltip;
  final double size;
  final double width;
  final double height;
  final Color? color;
  @override
  Widget build(BuildContext context) {
    final w = InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(3),
      child: Container(
        width: width,
        height: height,
        decoration: BoxDecoration(color: on ? const Color(0xFF4F6E8E) : null, borderRadius: BorderRadius.circular(3)),
        alignment: Alignment.center,
        child: Icon(icon, size: size, color: onTap == null ? G.textOff : (color ?? (on ? G.textHi : G.text))),
      ),
    );
    return tooltip == null ? w : Tooltip(message: tooltip!, child: w);
  }
}

class GCheck extends StatelessWidget {
  const GCheck(this.value, {super.key, this.onChanged, this.size = 15});
  final bool value;
  final ValueChanged<bool>? onChanged;
  final double size;
  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onChanged == null ? null : () => onChanged!(!value),
      child: SizedBox(
        width: size + 10,
        height: 22,
        child: Center(
          child: Container(
            width: size,
            height: size,
            decoration: BoxDecoration(color: G.field, border: Border.all(color: const Color(0xFF191919)), borderRadius: BorderRadius.circular(2)),
            child: value ? Icon(Icons.check, size: size - 2, color: onChanged == null ? G.textOff : G.textHi) : null,
          ),
        ),
      ),
    );
  }
}

/// Single-line text field that commits on Enter or when it loses focus, and follows outside
/// changes while it is not being edited.
class GTextField extends StatefulWidget {
  const GTextField({super.key, required this.value, required this.onCommit, this.numeric = false, this.hint, this.mono = false, this.height = 22, this.autofocus = false, this.onChanged, this.maxLines = 1, this.align = TextAlign.left, this.enabled = true, this.selectAllOnFocus = false, this.display, this.fontSize, this.fill});
  final String value;
  /// Shown instead of [value] while the field is not being edited (e.g. a shortened number).
  final String? display;
  final double? fontSize;
  /// Background override (Unity tints animated fields red while recording, blue in preview).
  final Color? fill;
  final ValueChanged<String> onCommit;
  final ValueChanged<String>? onChanged;
  final bool numeric;
  final String? hint;
  final bool mono;
  final double height;
  final bool autofocus;
  final int maxLines;
  final TextAlign align;
  final bool enabled;
  final bool selectAllOnFocus;
  @override
  State<GTextField> createState() => _GTextFieldState();
}

class _GTextFieldState extends State<GTextField> {
  late final TextEditingController c = TextEditingController(text: widget.display ?? widget.value);
  final f = FocusNode();
  bool focused = false;
  String get shown => widget.display ?? widget.value;
  @override
  void initState() {
    super.initState();
    f.addListener(() {
      if (!mounted) return;
      if (f.hasFocus && !focused && widget.display != null && c.text != widget.value) {
        c.text = widget.value; // edit the full value, not the shortened one
        c.selection = TextSelection(baseOffset: 0, extentOffset: c.text.length);
      }
      if (f.hasFocus && widget.selectAllOnFocus) c.selection = TextSelection(baseOffset: 0, extentOffset: c.text.length);
      if (!f.hasFocus && focused) {
        _commit();
        if (c.text == widget.value) c.text = shown;
      }
      setState(() => focused = f.hasFocus);
    });
  }

  @override
  void didUpdateWidget(GTextField old) {
    super.didUpdateWidget(old);
    if (!f.hasFocus && c.text != shown) c.text = shown;
  }

  void _commit() {
    if (c.text != widget.value) widget.onCommit(c.text);
  }

  @override
  void dispose() {
    c.dispose();
    f.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final multi = widget.maxLines > 1;
    return Container(
      height: multi ? null : widget.height,
      constraints: multi ? BoxConstraints(minHeight: widget.height) : null,
      decoration: BoxDecoration(color: widget.fill ?? G.field, border: Border.all(color: focused ? G.accent : G.fieldBorder), borderRadius: BorderRadius.circular(2)),
      alignment: multi ? Alignment.topLeft : Alignment.centerLeft,
      child: TextField(
        controller: c,
        focusNode: f,
        enabled: widget.enabled,
        autofocus: widget.autofocus,
        maxLines: widget.maxLines,
        minLines: 1,
        textAlign: widget.align,
        style: widget.mono ? G.m(size: widget.fontSize ?? 12) : G.t(size: widget.fontSize ?? G.fs, color: widget.enabled ? G.text : G.textOff),
        cursorWidth: 1.2,
        cursorColor: G.textHi,
        keyboardType: widget.numeric ? const TextInputType.numberWithOptions(signed: true, decimal: true) : (multi ? TextInputType.multiline : TextInputType.text),
        textInputAction: multi ? TextInputAction.newline : TextInputAction.done,
        decoration: InputDecoration(isCollapsed: true, border: InputBorder.none, hintText: widget.hint, hintStyle: G.t(color: G.textOff), contentPadding: EdgeInsets.fromLTRB(widget.fontSize != null && widget.fontSize! < G.fs ? 3 : 5, 4, 3, 4)),
        onChanged: widget.onChanged,
        onSubmitted: (_) => _commit(),
        onTapOutside: (_) => f.unfocus(),
      ),
    );
  }
}

class SearchBox extends StatelessWidget {
  const SearchBox({super.key, required this.onChanged, this.hint = 'Search', this.height = 20});
  final ValueChanged<String> onChanged;
  final String hint;
  final double height;
  @override
  Widget build(BuildContext context) {
    return Container(
      height: height,
      decoration: BoxDecoration(color: G.field, borderRadius: BorderRadius.circular(height / 2), border: Border.all(color: G.fieldBorder)),
      child: Row(children: [
        const SizedBox(width: 6),
        const Icon(Icons.search, size: 13, color: G.textDim),
        Expanded(
          child: TextField(
            style: G.t(),
            cursorWidth: 1.2,
            onChanged: onChanged,
            onTapOutside: (_) => FocusManager.instance.primaryFocus?.unfocus(),
            decoration: InputDecoration(isCollapsed: true, border: InputBorder.none, hintText: hint, hintStyle: G.t(color: G.textOff), contentPadding: const EdgeInsets.fromLTRB(4, 3, 6, 3)),
          ),
        ),
      ]),
    );
  }
}

/// Dropdown showing one of [options].
class GDropdown extends StatelessWidget {
  const GDropdown({super.key, required this.options, required this.index, required this.onSelect, this.height = 22, this.checks, this.label});
  final List<String> options;
  final int index;
  final ValueChanged<int> onSelect;
  final double height;
  final List<bool>? checks; // multi-select style (layer masks)
  final String? label;
  @override
  Widget build(BuildContext context) {
    final text = label ?? (index >= 0 && index < options.length ? options[index] : (index < 0 ? '—' : '?'));
    return MenuAnchor(
      menuChildren: [
        for (var i = 0; i < options.length; i++)
          MenuItemButton(
            onPressed: () => onSelect(i),
            leadingIcon: SizedBox(width: 16, child: (checks != null ? checks![i] : i == index) ? const Icon(Icons.check, size: 14, color: G.textHi) : null),
            child: Text(options[i], style: G.t(size: 12.5)),
          ),
      ],
      builder: (ctx, ctl, _) => InkWell(
        onTap: () => ctl.isOpen ? ctl.close() : ctl.open(),
        child: Container(
          height: height,
          padding: const EdgeInsets.only(left: 6, right: 2),
          decoration: BoxDecoration(color: const Color(0xFF515151), border: Border.all(color: const Color(0xFF2A2A2A)), borderRadius: BorderRadius.circular(3)),
          child: Row(children: [
            Expanded(child: Text(text, style: G.t(), overflow: TextOverflow.ellipsis, maxLines: 1)),
            const Icon(Icons.arrow_drop_down, size: 16, color: G.textDim),
          ]),
        ),
      ),
    );
  }
}

/// Drag handle between panels.
class Splitter extends StatelessWidget {
  const Splitter({super.key, required this.vertical, required this.onDrag, this.onEnd});
  final bool vertical; // a vertical bar between columns (dragged horizontally)
  final ValueChanged<double> onDrag;
  final VoidCallback? onEnd;
  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onHorizontalDragUpdate: vertical ? (d) => onDrag(d.delta.dx) : null,
      onHorizontalDragEnd: vertical ? (_) => onEnd?.call() : null,
      onVerticalDragUpdate: vertical ? null : (d) => onDrag(d.delta.dy),
      onVerticalDragEnd: vertical ? null : (_) => onEnd?.call(),
      child: Container(
        width: vertical ? 6 : null,
        height: vertical ? null : 6,
        color: G.border,
        alignment: Alignment.center,
        child: Container(width: vertical ? 1 : 24, height: vertical ? 24 : 1, color: const Color(0xFF3A3A3A)),
      ),
    );
  }
}

/// Tab strip on top of a panel.
class PanelTabs extends StatefulWidget {
  const PanelTabs({super.key, required this.tabs, required this.active, required this.onTab, this.trailing = const [], this.onDoubleTap});
  final List<(String, IconData)> tabs;
  final int active;
  final ValueChanged<int> onTab;
  final List<Widget> trailing;
  final ValueChanged<int>? onDoubleTap;
  @override
  State<PanelTabs> createState() => _PanelTabsState();
}

Widget _maybeTip(String? tip, Widget child) => tip == null ? child : Tooltip(message: tip, child: child);

class _PanelTabsState extends State<PanelTabs> {
  final activeKey = GlobalKey();
  int shown = -1;

  @override
  Widget build(BuildContext context) {
    final tabs = widget.tabs, active = widget.active;
    if (shown != active) {
      shown = active;
      // keep the active tab in view when the strip is narrower than its tabs
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final c = activeKey.currentContext;
        if (c == null || !mounted) return;
        Scrollable.ensureVisible(c, alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtEnd);
        Scrollable.ensureVisible(c, alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtStart);
      });
    }
    return Container(
      height: 24,
      color: G.tabStrip,
      child: LayoutBuilder(builder: (ctx, bc) {
        // On a narrow strip the inactive tabs show only their icons (the active one keeps its name).
        var need = 0.0;
        for (final t in tabs) {
          need += 38 + t.$1.length * 6.9;
        }
        final compact = need > bc.maxWidth - widget.trailing.length * 24;
        return Row(children: [
          Expanded(
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(children: [
                for (var i = 0; i < tabs.length; i++)
                  GestureDetector(
                    key: i == active ? activeKey : null,
                    behavior: HitTestBehavior.opaque,
                    onTap: () => widget.onTab(i),
                    onDoubleTap: widget.onDoubleTap == null ? null : () => widget.onDoubleTap!(i),
                    child: _maybeTip(
                      compact && i != active ? tabs[i].$1 : null,
                      Container(
                        height: 24,
                        padding: EdgeInsets.symmetric(horizontal: compact && i != active ? 8 : 10),
                        decoration: BoxDecoration(
                          color: i == active ? G.panel : G.tabOff,
                          border: Border(top: BorderSide(color: i == active ? const Color(0xFF5A5A5A) : Colors.transparent, width: 1), right: const BorderSide(color: G.border)),
                        ),
                        child: Row(children: [
                          Icon(tabs[i].$2, size: 13, color: i == active ? G.text : G.textDim),
                          if (!compact || i == active) ...[
                            const SizedBox(width: 5),
                            Text(tabs[i].$1, style: G.t(size: 12, color: i == active ? G.textHi : G.textDim, weight: i == active ? FontWeight.w500 : FontWeight.w400)),
                          ],
                        ]),
                      ),
                    ),
                  ),
              ]),
            ),
          ),
          ...widget.trailing,
        ]);
      }),
    );
  }
}

/// Horizontal strip with small controls under a panel's tabs.
class PanelBar extends StatelessWidget {
  const PanelBar({super.key, required this.children, this.height = 26});
  final List<Widget> children;
  final double height;
  @override
  Widget build(BuildContext context) => Container(
        height: height,
        padding: const EdgeInsets.symmetric(horizontal: 4),
        decoration: const BoxDecoration(color: G.toolbar, border: Border(bottom: BorderSide(color: G.border))),
        child: Row(children: children),
      );
}

/// Calls [action] at most every [ms] milliseconds, always delivering the latest value.
class Throttle<T> {
  Throttle(this.ms, this.action);
  final int ms;
  final void Function(T v) action;
  Timer? _t;
  T? _pending;
  bool _has = false;
  int _last = 0;
  void call(T v) {
    final now = DateTime.now().millisecondsSinceEpoch;
    if (now - _last >= ms) {
      _last = now;
      action(v);
      return;
    }
    _pending = v;
    _has = true;
    _t ??= Timer(Duration(milliseconds: ms - (now - _last)), () {
      _t = null;
      if (_has) {
        _has = false;
        _last = DateTime.now().millisecondsSinceEpoch;
        action(_pending as T);
      }
    });
  }
  void flush() {
    _t?.cancel();
    _t = null;
    if (_has) {
      _has = false;
      action(_pending as T);
    }
  }
}

void unfocus() => FocusManager.instance.primaryFocus?.unfocus();
void haptic() => HapticFeedback.selectionClick();
