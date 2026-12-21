import 'package:flutter/material.dart';

import 'core.dart';
import 'theme.dart';
import 'widgets.dart';

class ConsolePanel extends StatefulWidget {
  const ConsolePanel({super.key, required this.openScript});
  final void Function(String path, int line) openScript;
  @override
  State<ConsolePanel> createState() => _ConsolePanelState();
}

class _ConsolePanelState extends State<ConsolePanel> {
  bool collapse = false, clearOnPlay = true, clearOnBuild = false, clearOnRecompile = false, errorPause = false;
  bool showLog = true, showWarn = true, showErr = true;
  int sel = -1;
  String query = '';
  final scroll = ScrollController();

  void opts() => Core.I.send('consoleOpts', {'clearOnPlay': clearOnPlay, 'clearOnBuild': clearOnBuild, 'clearOnRecompile': clearOnRecompile, 'errorPause': errorPause});

  Widget toggle(String label, bool on, VoidCallback onTap) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 2),
        child: InkWell(
          onTap: onTap,
          child: Container(
            height: 20,
            padding: const EdgeInsets.symmetric(horizontal: 7),
            decoration: BoxDecoration(color: on ? const Color(0xFF4F6E8E) : const Color(0xFF4A4A4A), borderRadius: BorderRadius.circular(3)),
            alignment: Alignment.center,
            child: Text(label, style: G.t(size: 11.5, color: on ? G.textHi : G.text)),
          ),
        ),
      );

  Widget counter(IconData ic, Color c, int n, bool on, VoidCallback onTap) => InkWell(
        onTap: onTap,
        child: Opacity(
          opacity: on ? 1 : 0.4,
          child: Padding(padding: const EdgeInsets.symmetric(horizontal: 5), child: Row(children: [Icon(ic, size: 14, color: c), const SizedBox(width: 3), Text(n > 999 ? '999+' : '$n', style: G.t(size: 11.5))])),
        ),
      );

  static (String, int)? location(LogEntry e) {
    if (e.file != null && e.file!.isNotEmpty) return (e.file!, e.line);
    final m = RegExp(r'(Assets/[^:()\s]+\.cs):(\d+)').firstMatch('${e.msg}\n${e.stack}');
    if (m != null) return (m.group(1)!, int.parse(m.group(2)!));
    return null;
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: Core.I.console,
      builder: (ctx, _) {
        final con = Core.I.console;
        final q = query.toLowerCase();
        var list = con.entries.where((e) => (e.type == 'error' ? showErr : e.type == 'warning' ? showWarn : showLog) && (q.isEmpty || e.msg.toLowerCase().contains(q))).toList();
        final counts = <String, int>{};
        if (collapse) {
          final seen = <String, LogEntry>{};
          for (final e in list) {
            final k = '${e.type}|${e.msg}';
            counts[k] = (counts[k] ?? 0) + 1;
            seen.putIfAbsent(k, () => e);
          }
          list = seen.values.toList();
        }
        if (sel >= list.length) sel = -1;
        final selected = sel >= 0 ? list[sel] : null;
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          PanelBar(children: [
            // Unity's split "Clear" button: the arrow holds Clear on Play / Build / Recompile
            toggle('Clear', false, () { Core.I.send('clearConsole'); setState(() => sel = -1); }),
            MenuButton(
              tooltip: 'Clear options',
              items: () => [
                MI('Clear on Play', checked: clearOnPlay, onTap: () { setState(() => clearOnPlay = !clearOnPlay); opts(); }),
                MI('Clear on Build', checked: clearOnBuild, onTap: () { setState(() => clearOnBuild = !clearOnBuild); opts(); }),
                MI('Clear on Recompile', checked: clearOnRecompile, onTap: () { setState(() => clearOnRecompile = !clearOnRecompile); opts(); }),
              ],
              child: const SizedBox(width: 16, height: 22, child: Icon(Icons.arrow_drop_down, size: 15, color: G.textDim)),
            ),
            toggle('Collapse', collapse, () => setState(() => collapse = !collapse)),
            toggle('Error Pause', errorPause, () { setState(() => errorPause = !errorPause); opts(); }),
            const SizedBox(width: 4),
            Expanded(child: SearchBox(onChanged: (v) => setState(() { query = v.trim(); sel = -1; }))),
            const SizedBox(width: 2),
            counter(Icons.info_outline, G.text, con.logs, showLog, () => setState(() => showLog = !showLog)),
            counter(Icons.warning_amber_rounded, G.warn, con.warnings, showWarn, () => setState(() => showWarn = !showWarn)),
            counter(Icons.error_outline, G.error, con.errors, showErr, () => setState(() => showErr = !showErr)),
          ]),
          Expanded(
            child: Container(
              color: G.list,
              child: list.isEmpty
                  ? const SizedBox.expand()
                  : ListView.builder(
                      controller: scroll,
                      itemCount: list.length,
                      itemExtent: 34,
                      itemBuilder: (ctx, i) {
                        final e = list[i];
                        final loc = location(e);
                        final n = collapse ? counts['${e.type}|${e.msg}'] ?? 1 : 1;
                        return GestureDetector(
                          behavior: HitTestBehavior.opaque,
                          onTap: () => setState(() => sel = i),
                          onDoubleTap: loc == null ? null : () => widget.openScript(loc.$1, loc.$2),
                          child: Container(
                            color: i == sel ? G.sel : (i.isOdd ? G.rowAlt : null),
                            padding: const EdgeInsets.symmetric(horizontal: 6),
                            child: Row(children: [
                              Icon(e.type == 'error' ? Icons.error_outline : e.type == 'warning' ? Icons.warning_amber_rounded : Icons.info_outline, size: 17, color: e.type == 'error' ? G.error : e.type == 'warning' ? G.warn : G.textDim),
                              const SizedBox(width: 6),
                              Expanded(child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
                                Text(e.msg.split('\n').first, style: G.t(size: 11.5, color: G.text), maxLines: 1, overflow: TextOverflow.ellipsis),
                                if (e.stack.isNotEmpty || e.msg.contains('\n')) Text((e.msg.contains('\n') ? e.msg.split('\n').skip(1).join(' ') : e.stack.split('\n').first).trim(), style: G.t(size: 10.5, color: G.textDim), maxLines: 1, overflow: TextOverflow.ellipsis),
                              ])),
                              if (n > 1) Container(padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1), decoration: BoxDecoration(color: const Color(0xFF555555), borderRadius: BorderRadius.circular(8)), child: Text('$n', style: G.t(size: 10.5))),
                            ]),
                          ),
                        );
                      },
                    ),
            ),
          ),
          if (selected != null)
            Container(
              height: 70,
              decoration: const BoxDecoration(color: Color(0xFF2E2E2E), border: Border(top: BorderSide(color: G.border))),
              padding: const EdgeInsets.all(6),
              child: SingleChildScrollView(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  SelectableText('${selected.msg}${selected.stack.isEmpty ? '' : '\n${selected.stack}'}', style: G.m(size: 11)),
                  if (location(selected) != null)
                    InkWell(onTap: () { final l = location(selected)!; widget.openScript(l.$1, l.$2); }, child: Padding(padding: const EdgeInsets.only(top: 3), child: Text('Open ${location(selected)!.$1}:${location(selected)!.$2}', style: G.t(size: 11, color: G.accentHi)))),
                ]),
              ),
            ),
        ]);
      },
    );
  }
}
