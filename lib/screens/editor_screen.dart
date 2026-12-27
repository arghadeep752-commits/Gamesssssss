import 'dart:math' as math;
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import '../core/editor.dart';
import '../core/library.dart';
import '../core/native.dart';
import '../core/recipe.dart';
import '../ui/icons.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';
import 'crop_view.dart';
import 'export_sheet.dart';
import 'library_screen.dart' show clipSections, pickSections;
import 'panels.dart';
import 'viewer.dart';

enum Mode { adjust, crop, masks, retouch, looks }

/// What one finger does on the photo right now.
enum Touch { none, brush, handles, white, point, colourRange, mixer, guides, retouch, focus, object }

class EditorState extends ChangeNotifier {
  Mode mode = Mode.adjust; Touch touch = Touch.none; int tab = 0; bool open = true, holding = false, split = false; double splitAt = .5;
  int mixView = 1; double brushSize = .12, brushFeather = .6, brushFlow = .7; bool erase = false, autoMask = false; Retouch tool = Retouch.remove; double spot = .035, spotFeather = .4, spotOpacity = 1; int spotSel = -1; List<Offset> guides = [];
  void set(void Function() f) { f(); notifyListeners(); }
}

class EditorScreen extends StatefulWidget { final Photo photo; final List<Photo> around; const EditorScreen(this.photo, this.around, {super.key}); @override State<EditorScreen> createState() => _EditorScreenState(); }
class _EditorScreenState extends State<EditorScreen> with WidgetsBindingObserver {
  late final Editor e = Editor(widget.photo); final s = EditorState(); bool _leaving = false;
  @override void initState() { super.initState(); WidgetsBinding.instance.addObserver(this); e.open(); }
  @override void didChangeAppLifecycleState(AppLifecycleState st) { if (st == AppLifecycleState.paused && e.ready) { Catalog.i.saveRecipe(widget.photo, e.r); Catalog.i.flush(); } }
  @override void dispose() { WidgetsBinding.instance.removeObserver(this); super.dispose(); }
  Future<void> _leave() async { if (_leaving) return; _leaving = true; if (s.mode == Mode.crop) e.view = null; Navigator.of(context).pop(); await e.close(); }
  Future<void> guard(Future<void> Function() f) async { try { await f(); } catch (x) { if (mounted) toast(context, nativeMessage(x)); } }

  void setMode(Mode m) { if (m == s.mode) { s.set(() => s.open = !s.open); return; } e.view = null; e.overlay = m == Mode.masks && e.mask >= 0 && s.touch != Touch.none; e.sharpView = e.depthView = false; s.set(() { s.mode = m; s.open = true; s.touch = m == Mode.retouch ? Touch.retouch : m == Mode.masks && e.mask >= 0 ? Touch.handles : Touch.none; s.split = false; }); if (m == Mode.crop) e.view = CropView.fullFrame(e.r); e.touch(); }

  Future<void> _more() async {
    final i = await choose(context, widget.photo.title.isEmpty ? widget.photo.name : widget.photo.title, const [(Ic.info, 'Details', 'Title, caption, keywords, rating, camera data'), (Ic.history, 'History', 'Go back to any step'), (Ic.versions, 'Versions', 'Keep different edits of the same photo'), (Ic.copy, 'Copy edits', null), (Ic.paste, 'Paste edits', null), (Ic.compare, 'Split before and after', null), (Ic.gallery, 'Enhance', 'AI noise removal, or double the resolution'), (Ic.reset, 'Reset all edits', null)]); if (i == null || !mounted) return; final cat = Catalog.i;
    switch (i) {
      case 0: await showSheet(context, (_) => DetailsSheet(widget.photo));
      case 1: await showSheet(context, (x) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [const Heading('History'), for (var k = e.steps.length - 1; k >= 0; k--) RowItem(e.steps[k].name, () { e.jump(k); Navigator.pop(x); }, trailing: k == e.at ? const Icon(Ic.check, size: 18, color: C.text) : null)]));
      case 2: await _versions();
      case 3: final p = await pickSections(context, e.r); if (p != null) { clipSections = p; cat.clipboard = e.r.copy(); if (mounted) toast(context, 'Edits copied'); }
      case 4: if (cat.clipboard == null) { toast(context, 'Copy edits from a photo first'); } else { await e.replace(e.r.copy()..take(cat.clipboard!, clipSections), 'Paste edits'); }
      case 5: await e.makeBefore(); s.set(() => s.split = !s.split);
      case 6: await _enhance();
      case 7: if (await confirm(context, 'Reset all edits?', 'You can still undo this until you leave the photo.', 'Reset')) await e.replace(Recipe(), 'Reset');
    }
  }
  Future<void> _versions() async { final cat = Catalog.i, v = cat.versionsOf(widget.photo); await showSheet(context, (x) => StatefulBuilder(builder: (x, set) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [const Heading('Versions'), if (v.isEmpty) Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 8), child: Text('Save the current edit as a version, then try something else. You can switch back any time.', style: T.body.copyWith(color: C.dim))), for (final q in v) RowItem(q.name, () { e.replace(q.recipe.copy(), 'Version: ${q.name}'); Navigator.pop(x); }, note: '${q.at.day}/${q.at.month}/${q.at.year}, ${q.at.hour}:${q.at.minute.toString().padLeft(2, '0')}', trailing: IconBtn(Ic.trash, 'Delete version', () { set(() => v.remove(q)); cat.saveVersions(widget.photo, v); })), Padding(padding: const EdgeInsets.all(16), child: Btn('Save this edit as a version', () async { final n = await askText(x, 'Name this version', initial: 'Version ${v.length + 1}'); if (n != null && n.trim().isNotEmpty) { set(() => v.add(Version(n.trim(), DateTime.now(), e.r.copy()))); cat.saveVersions(widget.photo, v); } }, solid: true))]))); }
  Future<void> _enhance() async {
    final i = await choose(context, 'Enhance', const [(null, 'Remove noise', 'Light: for daylight shots with a little grain'), (null, 'Remove noise, strong', 'For night and high ISO shots'), (null, 'Double the resolution', 'Makes a photo with four times the pixels')]); if (i == null || !mounted) return;
    await guard(() async { await e.job(i == 2 ? 'Doubling the resolution' : 'Removing noise', () async {
      final big = i == 2, w = PhotoEngine.create(), en = await w; try { await en.load(widget.photo.path, raw: widget.photo.raw, maxPixels: 26000000); if (big && en.w * en.h > 16000000) throw StateError('This photo already has plenty of pixels. Doubling works up to 16 megapixels.');
        final id = Catalog.newId(), out = '${Catalog.i.photosDir}/$id.jpg'; bool ok;
        if (big) { ok = await Native.tracked<bool>('upscale', 'ai.upscale', {'ptr': en.ptr, 'out': out}, e.progress) ?? false; }
        else { ok = await Native.tracked<bool>('denoise', 'ai.denoise', {'ptr': en.ptr, 'sigma': i == 0 ? .06 : .13, 'amount': 1.0}, e.progress) ?? false; if (ok) { await en.run('recipe', [Recipe().floats()]); final m = await Native.call<Map>('export', {'ptr': en.ptr, 'w': en.w, 'h': en.h, 'format': 'jpg', 'quality': 98, 'space': 0, 'sharp': 0.0, 'name': '$id.jpg', 'share': true, 'metadata': 'all', 'location': true, 'source': widget.photo.path}); await Native.call('saveCopy', {'from': m!['path'], 'to': out}); } }
        if (!ok) return; final p = await Catalog.i.addFile(out, '${widget.photo.name.split('.').first}-${big ? '2x' : 'Clean'}'); p.exif = {...widget.photo.exif}; p.taken = widget.photo.taken; Catalog.i.changed(); if (mounted) toast(context, 'Saved as a new photo in your library');
      } finally { en.close(); } }); }); await Native.call('ai.release');
  }

  @override Widget build(BuildContext c) => PopScope(canPop: false, onPopInvokedWithResult: (d, _) { if (!d) { if (s.split) { s.set(() => s.split = false); } else { _leave(); } } }, child: ListenableBuilder(listenable: Listenable.merge([e, s]), builder: (c, _) {
    final pad = MediaQuery.paddingOf(c), size = MediaQuery.sizeOf(c), side = size.width > size.height && size.width > 700; final dpr = MediaQuery.devicePixelRatioOf(c); e.viewDim = (math.max(size.width, size.height * .62) * dpr).round().clamp(960, 2048);
    if (e.error != null && !e.ready) return ColoredBox(color: C.canvas, child: Center(child: Padding(padding: const EdgeInsets.all(32), child: Column(mainAxisSize: MainAxisSize.min, children: [Text('This photo did not open', style: T.head), const SizedBox(height: 6), Text(e.error!, textAlign: TextAlign.center, style: T.body.copyWith(color: C.dim)), const SizedBox(height: 16), Btn('Back to library', () => Navigator.of(c).pop(), solid: true)]))));
    final image = s.mode == Mode.crop ? CropView(e, s) : Viewer(e, s, guard);
    final panel = AnimatedSize(duration: const Duration(milliseconds: 160), curve: Curves.easeOutCubic, alignment: Alignment.bottomCenter, child: s.open && e.ready ? SizedBox(height: side ? null : math.min(318, size.height * .40), child: Panel(e, s, guard)) : const SizedBox(width: double.infinity));
    final dock = Container(color: C.panel, padding: EdgeInsets.only(bottom: side ? 0 : pad.bottom), child: SizedBox(height: 58, child: Row(children: [for (final m in Mode.values) Expanded(child: Tap(onTap: e.ready ? () => setMode(m) : null, child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [Icon(const [Ic.adjust, Ic.crop, Ic.mask, Ic.heal, Ic.looks][m.index], size: 21, color: s.mode == m ? C.text : C.dim), const SizedBox(height: 3), Text(const ['Adjust', 'Crop', 'Masks', 'Retouch', 'Looks'][m.index], style: T.small.copyWith(color: s.mode == m ? C.text : C.dim, fontWeight: s.mode == m ? FontWeight.w600 : FontWeight.w400))])))])));
    final top = SizedBox(height: 52, child: Row(children: [IconBtn(Ic.back, 'Back', _leave), IconBtn(Ic.undo, 'Undo', e.canUndo && e.busy == null ? e.undo : null), IconBtn(Ic.redo, 'Redo', e.canRedo && e.busy == null ? e.redo : null), const Spacer(), if (e.ready && s.mode != Mode.crop) Listener(onPointerDown: (_) async { await e.makeBefore(); s.set(() => s.holding = true); }, onPointerUp: (_) => s.set(() => s.holding = false), onPointerCancel: (_) => s.set(() => s.holding = false), child: IconBtn(Ic.compare, 'Hold to see the original', () {}, on: s.holding)), IconBtn(Ic.more, 'More', e.ready && e.busy == null ? _more : null), Btn('Export', e.ready && e.busy == null ? () => exportOne(context, e) : null, solid: true), const SizedBox(width: 10)]));
    final job = e.busy == null ? const SizedBox() : Container(color: C.panel, child: Column(children: [Bar(e.busyValue), Padding(padding: const EdgeInsets.fromLTRB(16, 4, 6, 4), child: Row(children: [Expanded(child: Text(e.busyValue == null ? e.busy! : '${e.busy!}, ${(e.busyValue! * 100).round()}%', style: T.label)), if (e.busyValue != null) Btn('Stop', () => Native.call('ai.cancel'))]))]));
    return ColoredBox(color: C.canvas, child: Padding(padding: EdgeInsets.only(top: pad.top, left: pad.left, right: pad.right), child: side ? Row(children: [Expanded(child: Column(children: [top, Expanded(child: image), job])), SizedBox(width: 360, child: ColoredBox(color: C.panel, child: Column(children: [Expanded(child: panel), dock])))]) : Column(children: [top, Expanded(child: image), job, panel, dock])));
  }));
}

class DetailsSheet extends StatefulWidget { final Photo p; const DetailsSheet(this.p, {super.key}); @override State<DetailsSheet> createState() => _DetailsState(); }
class _DetailsState extends State<DetailsSheet> {
  late final t = TextEditingController(text: widget.p.title), cap = TextEditingController(text: widget.p.caption), k = TextEditingController(text: widget.p.keywords.join(', '));
  @override void dispose() { final p = widget.p; p.title = t.text.trim(); p.caption = cap.text.trim(); p.keywords = [for (final w in k.text.split(',')) if (w.trim().isNotEmpty) w.trim()]; Catalog.i.changed(); super.dispose(); }
  @override Widget build(BuildContext c) { final p = widget.p, x = p.exif; String n(num? v, [int d = 1]) => v == null ? '' : v.toStringAsFixed(v == v.roundToDouble() ? 0 : d); final sh = (x['shutter'] as num?)?.toDouble() ?? 0; final cam = <(String, String)>[('File', '${p.name}, ${(p.bytes / 1048576).toStringAsFixed(1)} MB'), if (p.w > 0) ('Size', '${p.w} x ${p.h}, ${(p.w * p.h / 1e6).toStringAsFixed(1)} megapixels'), if (x['model'] != null) ('Camera', '${x['make'] ?? ''} ${x['model']}'.trim()), if (x['lens'] != null) ('Lens', '${x['lens']}'), if (sh > 0) ('Exposure', '${sh >= .4 ? '${n(sh)} s' : '1/${(1 / sh).round()} s'}${x['aperture'] != null ? ', f/${n(x['aperture'])}' : ''}${x['iso'] != null ? ', ISO ${x['iso']}' : ''}'), if (x['focal'] != null) ('Focal length', '${n(x['focal'])} mm'), ('Taken', '${p.date.day}/${p.date.month}/${p.date.year}'), if (x['lat'] != null) ('Place', '${(x['lat'] as num).toStringAsFixed(4)}, ${(x['lon'] as num).toStringAsFixed(4)}')];
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [const Heading('Details'), Padding(padding: const EdgeInsets.symmetric(horizontal: 10), child: Row(children: [for (var i = 1; i <= 5; i++) IconBtn(i <= p.rating ? Ic.starOn : Ic.star, '$i stars', () => setState(() => p.rating = p.rating == i ? 0 : i)), const Spacer(), IconBtn(Ic.pick, 'Pick', () => setState(() => p.flag = p.flag == Flag.pick ? Flag.none : Flag.pick), on: p.flag == Flag.pick), IconBtn(Ic.reject, 'Reject', () => setState(() => p.flag = p.flag == Flag.reject ? Flag.none : Flag.reject), on: p.flag == Flag.reject)])), for (final (h, q) in [('Title', t), ('Caption', cap), ('Keywords, separated by commas', k)]) Padding(padding: const EdgeInsets.fromLTRB(16, 8, 16, 0), child: Field(q, h)), const SizedBox(height: 14), for (final (a, b) in cam) Padding(padding: const EdgeInsets.fromLTRB(16, 4, 16, 4), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [SizedBox(width: 110, child: Text(a, style: T.label.copyWith(color: C.dim))), Expanded(child: Text(b, style: T.label))])), const SizedBox(height: 18)]); }
}
