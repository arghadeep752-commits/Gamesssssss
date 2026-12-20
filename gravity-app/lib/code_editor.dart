import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'core.dart';
import 'dialogs.dart';
import 'theme.dart';
import 'widgets.dart';

const _kw = {'abstract', 'as', 'base', 'bool', 'byte', 'char', 'class', 'const', 'decimal', 'default', 'delegate', 'double', 'enum', 'event', 'explicit', 'extern', 'false', 'float', 'implicit', 'in', 'int', 'interface', 'internal', 'is', 'long', 'namespace', 'new', 'null', 'object', 'operator', 'out', 'override', 'params', 'private', 'protected', 'public', 'readonly', 'ref', 'sbyte', 'sealed', 'short', 'sizeof', 'static', 'string', 'struct', 'this', 'true', 'typeof', 'uint', 'ulong', 'unsafe', 'ushort', 'using', 'var', 'virtual', 'void', 'volatile', 'get', 'set', 'value', 'async', 'await', 'nameof', 'partial', 'where'};
const _ctl = {'if', 'else', 'for', 'foreach', 'while', 'do', 'switch', 'case', 'break', 'continue', 'return', 'yield', 'try', 'catch', 'finally', 'throw', 'goto', 'lock', 'checked', 'unchecked', 'fixed'};
const _cKeyword = Color(0xFF569CD6), _cControl = Color(0xFFC586C0), _cType = Color(0xFF4EC9B0), _cString = Color(0xFFCE9178), _cNumber = Color(0xFFB5CEA8), _cComment = Color(0xFF6A9955), _cMethod = Color(0xFFDCDCAA), _cText = Color(0xFFD4D4D4), _cPre = Color(0xFF9B9B9B);
final _tok = RegExp(r'''(//[^\n]*)|(/\*[\s\S]*?(?:\*/|$))|(\$?@?"(?:[^"\\\n]|\\.|"")*"?)|('(?:[^'\\\n]|\\.)*'?)|(\b\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?[fFdDmMlLuU]?\b)|(#[a-z]+[^\n]*)|([A-Za-z_]\w*)''');

class CodeController extends TextEditingController {
  CodeController(String text) : super(text: text);
  Set<int> errorLines = {};
  Set<String> types = {};
  double fontSize = 12.5;

  @override
  TextSpan buildTextSpan({required BuildContext context, TextStyle? style, required bool withComposing}) {
    final base = G.m(size: fontSize, color: _cText);
    final spans = <TextSpan>[];
    final t = text;
    var last = 0;
    for (final m in _tok.allMatches(t)) {
      if (m.start > last) spans.add(TextSpan(text: t.substring(last, m.start)));
      Color c = _cText;
      if (m.group(1) != null || m.group(2) != null) {
        c = _cComment;
      } else if (m.group(3) != null || m.group(4) != null) {
        c = _cString;
      } else if (m.group(5) != null) {
        c = _cNumber;
      } else if (m.group(6) != null) {
        c = _cPre;
      } else if (m.group(7) != null) {
        final w = m.group(7)!;
        if (_ctl.contains(w)) {
          c = _cControl;
        } else if (_kw.contains(w)) {
          c = _cKeyword;
        } else {
          var k = m.end;
          while (k < t.length && t.codeUnitAt(k) == 32) { k++; }
          if (k < t.length && t[k] == '(') {
            c = _cMethod;
          } else if (types.contains(w) || (w.isNotEmpty && w[0].toUpperCase() == w[0] && w[0] != '_' && types.isEmpty)) {
            c = _cType;
          }
        }
      }
      spans.add(TextSpan(text: m.group(0), style: TextStyle(color: c)));
      last = m.end;
    }
    if (last < t.length) spans.add(TextSpan(text: t.substring(last)));
    return TextSpan(style: base, children: spans);
  }
}

/// Keeps indentation when pressing Enter, adds a level after "{" and removes one for "}".
class _IndentFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldV, TextEditingValue newV) {
    if (newV.text.length == oldV.text.length + 1 && newV.selection.isCollapsed) {
      final pos = newV.selection.baseOffset;
      if (pos <= 0) return newV;
      final ch = newV.text[pos - 1];
      if (ch == '\n') {
        final before = newV.text.substring(0, pos - 1);
        final lineStart = before.lastIndexOf('\n') + 1;
        final line = before.substring(lineStart);
        var indent = RegExp(r'^[ \t]*').firstMatch(line)!.group(0)!;
        if (line.trimRight().endsWith('{')) indent += '    ';
        final text = newV.text.substring(0, pos) + indent + newV.text.substring(pos);
        return TextEditingValue(text: text, selection: TextSelection.collapsed(offset: pos + indent.length));
      }
      if (ch == '}') {
        final lineStart = newV.text.lastIndexOf('\n', pos - 2) + 1;
        final prefix = newV.text.substring(lineStart, pos - 1);
        if (prefix.trim().isEmpty && prefix.length >= 4) {
          final text = newV.text.substring(0, pos - 5) + newV.text.substring(pos - 1);
          return TextEditingValue(text: text, selection: TextSelection.collapsed(offset: pos - 4));
        }
      }
    }
    return newV;
  }
}

Future<void> openCodeEditor(BuildContext context, String path, {int line = 0}) async {
  final st = Core.I.state.value;
  final file = File('${Core.I.projectDir(st.project)}/$path');
  String text;
  try {
    text = await file.readAsString();
  } catch (_) {
    showToast('Could not open $path', 'err');
    return;
  }
  if (!context.mounted) return;
  await Navigator.of(context).push(PageRouteBuilder<void>(
    pageBuilder: (_, __, ___) => CodeEditorScreen(path: path, file: file, initial: text, line: line),
    transitionDuration: const Duration(milliseconds: 140),
    transitionsBuilder: (_, a, __, child) => FadeTransition(opacity: a, child: child),
  ));
}

class CodeEditorScreen extends StatefulWidget {
  const CodeEditorScreen({super.key, required this.path, required this.file, required this.initial, this.line = 0});
  final String path;
  final File file;
  final String initial;
  final int line;
  @override
  State<CodeEditorScreen> createState() => _CodeEditorScreenState();
}

class _CodeEditorScreenState extends State<CodeEditorScreen> {
  late final CodeController c = CodeController(widget.initial);
  final focus = FocusNode();
  final undo = UndoHistoryController();
  final v = ScrollController();
  final h = ScrollController();
  late String saved = widget.initial;
  List<Map<String, dynamic>> errors = [];
  List<String> words = [];
  List<String> suggestions = [];
  bool finding = false;
  final findC = TextEditingController();
  final replC = TextEditingController();
  double fs = 12.5;
  bool saving = false;

  double get lineH => (fs * 1.45).roundToDouble();
  StrutStyle get strut => StrutStyle(fontFamily: G.mono, fontSize: fs, height: lineH / fs, forceStrutHeight: true);
  bool get dirty => c.text != saved;

  @override
  void initState() {
    super.initState();
    c.fontSize = fs;
    c.addListener(_onChange);
    Core.I.call('completions').then((r) {
      if (r is Map) {
        final api = ((r['api'] as List?) ?? const []).map((x) => '$x');
        final cls = ((r['classes'] as List?) ?? const []).map((x) => '$x');
        c.types = {...api, ...cls, 'List', 'Dictionary', 'HashSet', 'Queue', 'Stack', 'IEnumerator', 'Action', 'Func', 'String', 'Math', 'Array', 'StringBuilder', 'Exception'};
        words = {...api, ...cls, ..._kw, ..._ctl, 'Start', 'Update', 'FixedUpdate', 'LateUpdate', 'Awake', 'OnEnable', 'OnDisable', 'OnDestroy', 'OnTriggerEnter', 'OnTriggerExit', 'OnTriggerStay', 'OnCollisionEnter', 'OnCollisionExit', 'OnCollisionStay', 'OnTriggerEnter2D', 'OnCollisionEnter2D', 'GetComponent', 'AddComponent', 'transform', 'gameObject', 'Instantiate', 'Destroy', 'StartCoroutine', 'WaitForSeconds', 'Debug', 'Log', 'position', 'rotation', 'localPosition', 'deltaTime', 'GetAxis', 'GetKey', 'GetKeyDown', 'GetButtonDown', 'SerializeField', 'Header', 'Range', 'Tooltip'}.toList()..sort();
        if (mounted) setState(() {});
      }
    }).catchError((Object _) {});
    _loadErrors();
    WidgetsBinding.instance.addPostFrameCallback((_) => goToLine(widget.line));
  }

  void _loadErrors() {
    final list = Core.I.console.entries.where((e) => e.compile && e.file == widget.path && e.type == 'error').toList();
    errors = list.map((e) => {'line': e.line, 'message': e.msg}).toList();
    c.errorLines = errors.map((e) => (e['line'] as num).toInt()).toSet();
  }

  void _onChange() {
    final sel = c.selection;
    if (!sel.isValid || !sel.isCollapsed) {
      if (suggestions.isNotEmpty) setState(() => suggestions = []);
      return;
    }
    final before = c.text.substring(0, math.min(sel.baseOffset, c.text.length));
    final m = RegExp(r'[A-Za-z_]\w*$').firstMatch(before);
    final prefix = m?.group(0) ?? '';
    List<String> s = [];
    if (prefix.length >= 2) {
      final lower = prefix.toLowerCase();
      final doc = RegExp(r'[A-Za-z_]\w{2,}').allMatches(c.text).map((x) => x.group(0)!).toSet();
      s = {...words, ...doc}.where((w) => w != prefix && w.toLowerCase().startsWith(lower)).take(14).toList();
    }
    setState(() => suggestions = s);
  }

  void insert(String s, {int back = 0}) {
    final sel = c.selection;
    final start = sel.isValid ? sel.start : c.text.length;
    final end = sel.isValid ? sel.end : c.text.length;
    final t = c.text.replaceRange(start, end, s);
    c.value = TextEditingValue(text: t, selection: TextSelection.collapsed(offset: start + s.length - back));
    focus.requestFocus();
  }

  void complete(String w) {
    final sel = c.selection;
    final before = c.text.substring(0, sel.baseOffset);
    final m = RegExp(r'[A-Za-z_]\w*$').firstMatch(before);
    final start = m == null ? sel.baseOffset : m.start;
    final t = c.text.replaceRange(start, sel.baseOffset, w);
    c.value = TextEditingValue(text: t, selection: TextSelection.collapsed(offset: start + w.length));
    focus.requestFocus();
  }

  void moveCaret(int d) {
    final o = (c.selection.baseOffset + d).clamp(0, c.text.length);
    c.selection = TextSelection.collapsed(offset: o);
    focus.requestFocus();
  }

  void goToLine(int line) {
    if (line <= 0) return;
    final lines = c.text.split('\n');
    var off = 0;
    for (var i = 0; i < math.min(line - 1, lines.length); i++) { off += lines[i].length + 1; }
    c.selection = TextSelection.collapsed(offset: math.min(off + (line - 1 < lines.length ? lines[line - 1].length - lines[line - 1].trimLeft().length : 0), c.text.length));
    if (v.hasClients) v.jumpTo(((line - 3) * lineH).clamp(0.0, v.position.maxScrollExtent));
  }

  Future<void> save() async {
    if (saving) return;
    saving = true;
    try {
      final text = c.text;
      await widget.file.writeAsString(text, flush: true);
      saved = text;
      final r = await Core.I.call('scriptSaved', {'path': widget.path});
      final errs = (r is Map ? (r['errors'] as List?) : null) ?? const [];
      setState(() {
        errors = errs.map((e) => Map<String, dynamic>.from(e as Map)).toList();
        c.errorLines = errors.map((e) => (e['line'] as num).toInt()).toSet();
      });
      showToast(errors.isEmpty ? 'Saved and compiled' : '${errors.length} compile error${errors.length > 1 ? 's' : ''}', errors.isEmpty ? 'ok' : 'err');
    } catch (e) {
      showToast('Save failed: $e', 'err');
    } finally {
      saving = false;
    }
  }

  Future<bool> close() async {
    if (!dirty) return true;
    final r = await chooseDialog(context, 'Unsaved changes', 'Save changes to ${widget.path.split('/').last}?', [
      {'label': "Don't Save", 'danger': true}, {'label': 'Cancel'}, {'label': 'Save', 'primary': true},
    ]);
    if (r == 2) { await save(); return true; }
    return r == 0;
  }

  void find(bool next) {
    final q = findC.text;
    if (q.isEmpty) return;
    final t = c.text.toLowerCase();
    final ql = q.toLowerCase();
    final from = c.selection.isValid ? (next ? c.selection.end : c.selection.start - 1) : 0;
    var i = next ? t.indexOf(ql, from) : t.lastIndexOf(ql, math.max(0, from));
    if (i < 0) i = next ? t.indexOf(ql) : t.lastIndexOf(ql);
    if (i < 0) { showToast('Not found'); return; }
    c.selection = TextSelection(baseOffset: i, extentOffset: i + q.length);
    final line = '\n'.allMatches(c.text.substring(0, i)).length;
    if (v.hasClients) v.animateTo(((line - 3) * lineH).clamp(0.0, v.position.maxScrollExtent), duration: const Duration(milliseconds: 150), curve: Curves.easeOut);
  }

  void replace(bool all) {
    final q = findC.text;
    if (q.isEmpty) return;
    if (all) {
      final n = q.allMatches(c.text).length;
      c.text = c.text.replaceAll(q, replC.text);
      showToast('Replaced $n');
    } else if (c.selection.isValid && c.selection.textInside(c.text) == q) {
      insert(replC.text);
      find(true);
    } else {
      find(true);
    }
  }

  @override
  void dispose() {
    c.dispose();
    focus.dispose();
    undo.dispose();
    v.dispose();
    h.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final lines = '\n'.allMatches(c.text).length + 1;
    final maxLen = c.text.split('\n').fold<int>(0, (m, l) => math.max(m, l.length));
    final charW = fs * 0.6;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        if (await close() && context.mounted) Navigator.of(context).pop();
      },
      child: Shortcuts(
        shortcuts: const {SingleActivator(LogicalKeyboardKey.keyS, control: true): _SaveIntent()},
        child: Actions(
          actions: {_SaveIntent: CallbackAction<_SaveIntent>(onInvoke: (_) { save(); return null; })},
          child: Scaffold(
            backgroundColor: const Color(0xFF1E1E1E),
            resizeToAvoidBottomInset: true,
            body: SafeArea(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Container(
                  height: 34,
                  color: G.bar,
                  child: Row(children: [
                    GIconButton(Icons.arrow_back, tooltip: 'Close', height: 34, width: 40, onTap: () async { if (await close() && context.mounted) Navigator.of(context).pop(); }),
                    const Icon(Icons.code, size: 15, color: Color(0xFF8FD36B)),
                    const SizedBox(width: 6),
                    Expanded(child: Text('${widget.path.split('/').last}${dirty ? ' •' : ''}', style: G.t(size: 13, color: G.textHi, weight: FontWeight.w500), overflow: TextOverflow.ellipsis)),
                    ValueListenableBuilder<UndoHistoryValue>(
                      valueListenable: undo,
                      builder: (_, uv, __) => Row(children: [
                        GIconButton(Icons.undo, tooltip: 'Undo', height: 30, onTap: uv.canUndo ? undo.undo : null),
                        GIconButton(Icons.redo, tooltip: 'Redo', height: 30, onTap: uv.canRedo ? undo.redo : null),
                      ]),
                    ),
                    GIconButton(Icons.search, tooltip: 'Find / Replace', height: 30, on: finding, onTap: () => setState(() => finding = !finding)),
                    GIconButton(Icons.text_decrease, tooltip: 'Smaller', height: 30, onTap: () => setState(() { fs = math.max(9.0, fs - 1); c.fontSize = fs; })),
                    GIconButton(Icons.text_increase, tooltip: 'Bigger', height: 30, onTap: () => setState(() { fs = math.min(20.0, fs + 1); c.fontSize = fs; })),
                    const SizedBox(width: 4),
                    GButton('Save', icon: Icons.save_outlined, primary: dirty, height: 26, onTap: save),
                    const SizedBox(width: 6),
                  ]),
                ),
                if (finding)
                  Container(
                    color: const Color(0xFF252526),
                    padding: const EdgeInsets.all(4),
                    child: Row(children: [
                      Expanded(child: _MiniField(controller: findC, hint: 'Find', onSubmit: () => find(true))),
                      GIconButton(Icons.keyboard_arrow_up, onTap: () => find(false)),
                      GIconButton(Icons.keyboard_arrow_down, onTap: () => find(true)),
                      const SizedBox(width: 6),
                      Expanded(child: _MiniField(controller: replC, hint: 'Replace', onSubmit: () => replace(false))),
                      GButton('Replace', height: 22, onTap: () => replace(false)),
                      const SizedBox(width: 4),
                      GButton('All', height: 22, onTap: () => replace(true)),
                    ]),
                  ),
                if (errors.isNotEmpty)
                  Container(
                    constraints: const BoxConstraints(maxHeight: 54),
                    color: const Color(0xFF3A2323),
                    child: ListView(shrinkWrap: true, children: [
                      for (final e in errors)
                        InkWell(
                          onTap: () => goToLine((e['line'] as num).toInt()),
                          child: Padding(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3), child: Text('Line ${e['line']}: ${e['message']}', style: G.t(size: 11.5, color: G.error), maxLines: 1, overflow: TextOverflow.ellipsis)),
                        ),
                    ]),
                  ),
                Expanded(
                  child: LayoutBuilder(builder: (ctx, bc) {
                    final gutterW = 14 + charW * math.max(3, '$lines'.length);
                    final width = math.max(bc.maxWidth - gutterW, maxLen * charW + 60);
                    return Scrollbar(
                      controller: v,
                      child: SingleChildScrollView(
                        controller: v,
                        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Container(
                            width: gutterW,
                            color: const Color(0xFF1E1E1E),
                            padding: const EdgeInsets.only(top: 6, right: 6, bottom: 200),
                            child: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                              for (var i = 1; i <= lines; i++)
                                SizedBox(
                                  height: lineH,
                                  child: Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                                    if (c.errorLines.contains(i)) const Padding(padding: EdgeInsets.only(right: 2), child: Icon(Icons.circle, size: 7, color: G.error)),
                                    Text('$i', style: G.m(size: fs - 1, color: c.errorLines.contains(i) ? G.error : const Color(0xFF6E7681)), strutStyle: strut),
                                  ]),
                                ),
                            ]),
                          ),
                          Expanded(
                            child: SingleChildScrollView(
                              controller: h,
                              scrollDirection: Axis.horizontal,
                              child: SizedBox(
                                width: width,
                                child: Padding(
                                  padding: const EdgeInsets.only(top: 6, bottom: 200),
                                  child: TextField(
                                    controller: c,
                                    focusNode: focus,
                                    undoController: undo,
                                    maxLines: null,
                                    keyboardType: TextInputType.multiline,
                                    textInputAction: TextInputAction.newline,
                                    autocorrect: false,
                                    enableSuggestions: false,
                                    smartDashesType: SmartDashesType.disabled,
                                    smartQuotesType: SmartQuotesType.disabled,
                                    inputFormatters: [_IndentFormatter()],
                                    style: G.m(size: fs, color: _cText),
                                    strutStyle: strut,
                                    cursorColor: Colors.white,
                                    cursorWidth: 1.6,
                                    scrollPhysics: const NeverScrollableScrollPhysics(),
                                    decoration: const InputDecoration(isCollapsed: true, border: InputBorder.none, contentPadding: EdgeInsets.only(left: 4)),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ]),
                      ),
                    );
                  }),
                ),
                if (suggestions.isNotEmpty)
                  Container(
                    height: 30,
                    color: const Color(0xFF252526),
                    child: ListView(scrollDirection: Axis.horizontal, children: [
                      for (final s in suggestions)
                        InkWell(onTap: () => complete(s), child: Container(padding: const EdgeInsets.symmetric(horizontal: 10), alignment: Alignment.center, child: Text(s, style: G.m(size: 12.5, color: c.types.contains(s) ? _cType : _kw.contains(s) || _ctl.contains(s) ? _cKeyword : _cText)))),
                    ]),
                  ),
                Container(
                  height: 34,
                  color: const Color(0xFF2D2D2D),
                  child: ListView(scrollDirection: Axis.horizontal, children: [
                    _Key('Tab', () => insert('    ')),
                    _Key('←', () => moveCaret(-1)),
                    _Key('→', () => moveCaret(1)),
                    for (final k in ['{', '}', '(', ')', '[', ']', ';', '=', '"', "'", '<', '>', '.', ',', '+', '-', '*', '/', '!', '&', '|', ':', '?', '_', '#'])
                      _Key(k, () {
                        if (k == '(' ) { insert('()', back: 1); } else if (k == '[') { insert('[]', back: 1); } else if (k == '"') { insert('""', back: 1); } else { insert(k); }
                      }),
                  ]),
                ),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

class _SaveIntent extends Intent {
  const _SaveIntent();
}

class _Key extends StatelessWidget {
  const _Key(this.label, this.onTap);
  final String label;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 3),
        child: Material(
          color: const Color(0xFF3C3C3C),
          borderRadius: BorderRadius.circular(4),
          child: InkWell(
            borderRadius: BorderRadius.circular(4),
            onTap: () { haptic(); onTap(); },
            child: Container(constraints: const BoxConstraints(minWidth: 36), padding: const EdgeInsets.symmetric(horizontal: 8), alignment: Alignment.center, child: Text(label, style: G.m(size: 14, color: G.textHi))),
          ),
        ),
      );
}

class _MiniField extends StatelessWidget {
  const _MiniField({required this.controller, required this.hint, required this.onSubmit});
  final TextEditingController controller;
  final String hint;
  final VoidCallback onSubmit;
  @override
  Widget build(BuildContext context) => Container(
        height: 24,
        decoration: BoxDecoration(color: G.field, border: Border.all(color: G.fieldBorder), borderRadius: BorderRadius.circular(2)),
        child: TextField(controller: controller, style: G.m(size: 12), onSubmitted: (_) => onSubmit(), decoration: InputDecoration(isCollapsed: true, border: InputBorder.none, hintText: hint, hintStyle: G.t(color: G.textOff), contentPadding: const EdgeInsets.fromLTRB(6, 5, 6, 5))),
      );
}
