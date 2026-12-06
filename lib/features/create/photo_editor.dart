import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image/image.dart' as img;

import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/naro_theme.dart';
import '../../core/theme/tokens.dart';
import '../../ui/auth_scaffold.dart';
import '../../ui/naro_icon.dart';
import '../../ui/naro_page.dart';
import '../../ui/social_widgets.dart';
import '../social/data/uploader.dart';

/// Black-and-white film looks, plus the photo as taken.
enum NaroLook {
  original('Original'),
  mono('Mono'),
  silver('Silver'),
  noir('Noir'),
  fade('Fade'),
  ink('Ink'),
  soft('Soft');

  const NaroLook(this.label);

  final String label;

  /// A 5x4 colour matrix; offsets are on the 0 to 255 scale.
  List<double> get matrix => switch (this) {
        NaroLook.original => _identity,
        NaroLook.mono => _mono(1, 0),
        NaroLook.silver => _mono(0.86, 18),
        NaroLook.noir => _mono(1.45, -57),
        NaroLook.fade => _mono(0.72, 44),
        // Like shooting through a red filter: darker skies, brighter skin.
        NaroLook.ink => _mono(1.18, -20, r: 0.55, g: 0.40, b: 0.05),
        NaroLook.soft => _saturation(0.45, lift: 6),
      };
}

const _identity = <double>[1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];

List<double> _mono(double contrast, double offset, {double r = 0.2126, double g = 0.7152, double b = 0.0722}) {
  final row = [r * contrast, g * contrast, b * contrast, 0.0, offset];
  return [...row, ...row, ...row, 0, 0, 0, 1, 0];
}

List<double> _saturation(double s, {double lift = 0}) {
  const lr = 0.2126, lg = 0.7152, lb = 0.0722;
  final sr = (1 - s) * lr, sg = (1 - s) * lg, sb = (1 - s) * lb;
  return [
    sr + s, sg, sb, 0, lift,
    sr, sg + s, sb, 0, lift,
    sr, sg, sb + s, 0, lift,
    0, 0, 0, 1, 0,
  ];
}

/// How the photo is framed. Null ratio keeps the photo's own shape.
enum CropRatio {
  original('Original', null),
  square('Square', 1),
  portrait('4:5', 4 / 5),
  landscape('1.91:1', 1.91),
  story('9:16', 9 / 16);

  const CropRatio(this.label, this.value);

  final String label;
  final double? value;
}

class _PhotoEdit {
  _PhotoEdit(this.path);

  final String path;
  TransformationController view = TransformationController();
  NaroLook look = NaroLook.original;
  CropRatio ratio = CropRatio.original;
  int turns = 0;
  Size? size;

  // Last layout, to read the visible part back out of [view].
  Size frame = Size.zero;
  Size cover = Size.zero;
  bool placed = false;

  double get aspect {
    final s = size;
    if (s == null || s.width <= 0 || s.height <= 0) return 1;
    return turns.isOdd ? s.height / s.width : s.width / s.height;
  }

  /// The part of the turned photo inside the frame, from 0 to 1 on each side.
  Rect get crop {
    if (cover.width <= 0 || cover.height <= 0 || frame.width <= 0) return const Rect.fromLTWH(0, 0, 1, 1);
    final m = view.value;
    final scale = m.getMaxScaleOnAxis();
    final shift = m.getTranslation();
    final left = (-shift.x / scale) / cover.width;
    final top = (-shift.y / scale) / cover.height;
    final width = (frame.width / scale) / cover.width;
    final height = (frame.height / scale) / cover.height;
    return Rect.fromLTWH(
      left.clamp(0.0, 1.0),
      top.clamp(0.0, 1.0),
      width.clamp(0.0, 1.0 - left.clamp(0.0, 1.0)),
      height.clamp(0.0, 1.0 - top.clamp(0.0, 1.0)),
    );
  }

  bool get untouched {
    final c = crop;
    return look == NaroLook.original && turns % 4 == 0 && c.left < 0.002 && c.top < 0.002 && c.width > 0.996 && c.height > 0.996;
  }
}

/// Opens the editor for [paths]. Returns the edited files in the same order,
/// or null when cancelled. Photos left as they were keep their original file.
Future<List<String>?> editPhotos(BuildContext context, List<String> paths, {bool story = false}) {
  return Navigator.of(context).push<List<String>>(
    MaterialPageRoute(fullscreenDialog: true, builder: (_) => PhotoEditorScreen(paths: paths, story: story)),
  );
}

class PhotoEditorScreen extends StatefulWidget {
  const PhotoEditorScreen({super.key, required this.paths, this.story = false});

  final List<String> paths;
  final bool story;

  @override
  State<PhotoEditorScreen> createState() => _PhotoEditorScreenState();
}

class _PhotoEditorScreenState extends State<PhotoEditorScreen> {
  late final List<_PhotoEdit> _edits = [for (final p in widget.paths) _PhotoEdit(p)];
  int _current = 0;
  int _tab = 0;
  bool _ready = false;
  int? _baking;

  List<CropRatio> get _ratios =>
      widget.story ? const [CropRatio.original, CropRatio.story] : const [CropRatio.original, CropRatio.square, CropRatio.portrait, CropRatio.landscape];

  @override
  void initState() {
    super.initState();
    _measure();
  }

  @override
  void dispose() {
    for (final e in _edits) {
      e.view.dispose();
    }
    super.dispose();
  }

  Future<void> _measure() async {
    for (final e in _edits) {
      final size = await imageSize(e.path);
      e.size = size == null ? const Size(1, 1) : Size(size.$1.toDouble(), size.$2.toDouble());
    }
    if (mounted) setState(() => _ready = true);
  }

  _PhotoEdit get _edit => _edits[_current];

  /// Starts the framing over with a fresh controller, so the old viewer
  /// isn't told about the new frame while it's being replaced.
  void _reframe(_PhotoEdit e) {
    final old = e.view;
    e
      ..view = TransformationController()
      ..placed = false;
    WidgetsBinding.instance.addPostFrameCallback((_) => old.dispose());
  }

  void _setRatio(CropRatio ratio) {
    HapticFeedback.selectionClick();
    setState(() {
      _edit.ratio = ratio;
      _reframe(_edit);
    });
  }

  void _rotate() {
    HapticFeedback.selectionClick();
    setState(() {
      _edit.turns = (_edit.turns + 1) % 4;
      _reframe(_edit);
    });
  }

  void _reset() {
    setState(() {
      _edit
        ..look = NaroLook.original
        ..ratio = CropRatio.original
        ..turns = 0;
      _reframe(_edit);
    });
  }

  Future<void> _done() async {
    if (_baking != null) return;
    final results = <String>[];
    try {
      for (var i = 0; i < _edits.length; i++) {
        setState(() => _baking = i);
        final e = _edits[i];
        results.add(e.untouched ? e.path : await _bake(e, maxLong: widget.story ? 1920 : 1440));
      }
      if (mounted) Navigator.of(context).pop(results);
    } catch (_) {
      if (!mounted) return;
      setState(() => _baking = null);
      showNaroMessage(context, "Couldn't prepare this photo. Try another one.");
    }
  }

  @override
  Widget build(BuildContext context) {
    return Theme(
      data: buildNaroTheme(Brightness.dark),
      child: Builder(builder: _buildDark),
    );
  }

  Widget _buildDark(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final baking = _baking;

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: naroSystemBars(Brightness.dark),
      child: Scaffold(
        backgroundColor: c.background,
        body: SafeArea(
          child: Stack(
            fit: StackFit.expand,
            children: [
              Column(
                children: [
                  SizedBox(
                    height: Sizes.topBar,
                    child: Row(
                      children: [
                        const SizedBox(width: Space.x1),
                        IconTap(glyph: NaroGlyph.close, label: 'Cancel', onTap: () => Navigator.of(context).pop()),
                        Expanded(child: Text('Edit', style: t.serifHeading, textAlign: TextAlign.center)),
                        TopBarAction(label: 'Done', onPressed: _ready ? _done : null),
                      ],
                    ),
                  ),
                  Expanded(
                    child: _ready
                        ? LayoutBuilder(builder: (context, box) => _canvas(context, box))
                        : const Center(child: CircularProgressIndicator(strokeWidth: 2)),
                  ),
                  if (_edits.length > 1) _strip(context),
                  _tabs(context),
                  SizedBox(height: 112, child: _tab == 0 ? _looks(context) : _cropTools(context)),
                ],
              ),
              if (baking != null)
                Positioned.fill(
                  child: ColoredBox(
                    color: c.background.withValues(alpha: 0.9),
                    child: Center(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const SizedBox.square(dimension: 22, child: CircularProgressIndicator(strokeWidth: 2)),
                          const SizedBox(height: Space.x4),
                          Text(
                            _edits.length == 1 ? 'Preparing your photo' : 'Preparing photo ${baking + 1} of ${_edits.length}',
                            style: t.bodySecondary,
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _canvas(BuildContext context, BoxConstraints box) {
    final e = _edit;
    final room = Size(box.maxWidth - Space.x8, box.maxHeight - Space.x6);
    final ratio = e.ratio.value ?? e.aspect;
    var frame = Size(room.width, room.width / ratio);
    if (frame.height > room.height) frame = Size(room.height * ratio, room.height);
    final cover = e.aspect > ratio ? Size(frame.height * e.aspect, frame.height) : Size(frame.width, frame.width / e.aspect);
    e.frame = frame;
    e.cover = cover;
    if (!e.placed) {
      e.placed = true;
      e.view.value = Matrix4.translationValues(-(cover.width - frame.width) / 2, -(cover.height - frame.height) / 2, 0);
    }
    final dpr = MediaQuery.devicePixelRatioOf(context);

    return Center(
      child: SizedBox.fromSize(
        size: frame,
        child: Stack(
          fit: StackFit.expand,
          children: [
            ClipRect(
              child: InteractiveViewer(
                key: ValueKey('${e.path}-${e.turns}-${e.ratio.name}'),
                transformationController: e.view,
                constrained: false,
                minScale: 1,
                maxScale: 5,
                boundaryMargin: EdgeInsets.zero,
                child: SizedBox.fromSize(
                  size: cover,
                  child: RotatedBox(
                    quarterTurns: e.turns,
                    child: ColorFiltered(
                      colorFilter: ColorFilter.matrix(e.look.matrix),
                      child: Image.file(
                        File(e.path),
                        fit: BoxFit.fill,
                        cacheWidth: (math.max(cover.width, cover.height) * dpr).round(),
                        filterQuality: FilterQuality.medium,
                      ),
                    ),
                  ),
                ),
              ),
            ),
            // Thirds, to help line things up while cropping.
            if (_tab == 1) const IgnorePointer(child: CustomPaint(painter: _ThirdsPainter())),
          ],
        ),
      ),
    );
  }

  Widget _strip(BuildContext context) {
    final c = context.naro;
    return SizedBox(
      height: 64,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: Space.page, vertical: Space.x2),
        itemCount: _edits.length,
        separatorBuilder: (_, _) => const SizedBox(width: Space.x2),
        itemBuilder: (context, index) {
          final e = _edits[index];
          final selected = index == _current;
          return GestureDetector(
            onTap: () => setState(() => _current = index),
            child: AnimatedContainer(
              duration: Motion.quick,
              width: 48,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(6),
                border: Border.all(color: selected ? c.textPrimary : Colors.transparent, width: 1.5),
              ),
              padding: const EdgeInsets.all(2),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(4),
                child: ColorFiltered(
                  colorFilter: ColorFilter.matrix(e.look.matrix),
                  child: Image.file(File(e.path), fit: BoxFit.cover, cacheWidth: 144),
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _tabs(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    Widget tab(int index, String label) {
      final selected = _tab == index;
      return Expanded(
        child: Semantics(
          button: true,
          selected: selected,
          label: label,
          excludeSemantics: true,
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: () => setState(() => _tab = index),
            child: Container(
              height: 44,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                border: Border(bottom: BorderSide(color: selected ? c.textPrimary : c.hairline, width: selected ? 1.5 : 0.5)),
              ),
              child: Text(label, style: t.label.copyWith(fontSize: 14, color: selected ? c.textPrimary : c.textSecondary)),
            ),
          ),
        ),
      );
    }

    return Row(children: [tab(0, 'Looks'), tab(1, 'Crop')]);
  }

  Widget _looks(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final e = _edit;
    return ListView.separated(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.symmetric(horizontal: Space.page, vertical: Space.x3),
      itemCount: NaroLook.values.length,
      separatorBuilder: (_, _) => const SizedBox(width: Space.x3),
      itemBuilder: (context, index) {
        final look = NaroLook.values[index];
        final selected = e.look == look;
        return Semantics(
          button: true,
          selected: selected,
          label: '${look.label} look',
          excludeSemantics: true,
          child: GestureDetector(
            onTap: () {
              HapticFeedback.selectionClick();
              setState(() => e.look = look);
            },
            child: Column(
              children: [
                AnimatedContainer(
                  duration: Motion.quick,
                  curve: Motion.ease,
                  width: 64,
                  height: 64,
                  padding: const EdgeInsets.all(2),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(Radii.control),
                    border: Border.all(color: selected ? c.textPrimary : Colors.transparent, width: 1.5),
                  ),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(Radii.control - 2),
                    child: ColorFiltered(
                      colorFilter: ColorFilter.matrix(look.matrix),
                      child: Image.file(File(e.path), fit: BoxFit.cover, cacheWidth: 192),
                    ),
                  ),
                ),
                const SizedBox(height: Space.x2),
                Text(look.label, style: t.meta.copyWith(color: selected ? c.textPrimary : c.textSecondary)),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _cropTools(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final e = _edit;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: Space.page, vertical: Space.x3),
      child: Column(
        children: [
          SizedBox(
            height: 36,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: _ratios.length,
              separatorBuilder: (_, _) => const SizedBox(width: Space.x2),
              itemBuilder: (context, index) {
                final ratio = _ratios[index];
                final selected = e.ratio == ratio;
                return GestureDetector(
                  onTap: () => _setRatio(ratio),
                  child: AnimatedContainer(
                    duration: Motion.quick,
                    padding: const EdgeInsets.symmetric(horizontal: Space.x4),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: selected ? c.ink : Colors.transparent,
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(color: selected ? c.ink : c.hairline),
                    ),
                    child: Text(ratio.label, style: t.label.copyWith(fontSize: 14, color: selected ? c.onInk : c.textPrimary)),
                  ),
                );
              },
            ),
          ),
          const SizedBox(height: Space.x3),
          Row(
            children: [
              TextButton.icon(
                onPressed: _rotate,
                icon: NaroIcon(NaroGlyph.rotate, color: c.textPrimary, size: 18),
                label: Text('Rotate', style: t.link),
              ),
              const Spacer(),
              Text('Pinch to zoom, drag to frame', style: t.meta),
              const Spacer(),
              TextButton(onPressed: _reset, child: Text('Reset', style: t.link.copyWith(color: c.textSecondary))),
            ],
          ),
        ],
      ),
    );
  }
}

class _ThirdsPainter extends CustomPainter {
  const _ThirdsPainter();

  @override
  void paint(Canvas canvas, Size size) {
    final line = Paint()
      ..color = const Color(0x55FFFFFF)
      ..strokeWidth = 0.5;
    for (var i = 1; i < 3; i++) {
      final x = size.width * i / 3;
      final y = size.height * i / 3;
      canvas.drawLine(Offset(x, 0), Offset(x, size.height), line);
      canvas.drawLine(Offset(0, y), Offset(size.width, y), line);
    }
  }

  @override
  bool shouldRepaint(_ThirdsPainter oldDelegate) => false;
}

/// Draws the photo turned, cropped and with its look on the GPU, then
/// encodes a JPEG on a background isolate.
Future<String> _bake(_PhotoEdit e, {required int maxLong}) async {
  final bytes = await File(e.path).readAsBytes();
  final codec = await ui.instantiateImageCodec(bytes);
  final frame = await codec.getNextFrame();
  codec.dispose();
  final src = frame.image;

  final turns = e.turns % 4;
  final rw = (turns.isOdd ? src.height : src.width).toDouble();
  final rh = (turns.isOdd ? src.width : src.height).toDouble();
  final crop = e.crop;
  final cx = crop.left * rw, cy = crop.top * rh;
  final cw = math.max(1.0, crop.width * rw), ch = math.max(1.0, crop.height * rh);
  final scale = math.min(1.0, maxLong / math.max(cw, ch));
  final outW = math.max(1, (cw * scale).round());
  final outH = math.max(1, (ch * scale).round());

  final recorder = ui.PictureRecorder();
  final canvas = Canvas(recorder);
  canvas.scale(outW / cw, outH / ch);
  canvas.translate(-cx, -cy);
  switch (turns) {
    case 1:
      canvas.translate(rw, 0);
      canvas.rotate(math.pi / 2);
    case 2:
      canvas.translate(rw, rh);
      canvas.rotate(math.pi);
    case 3:
      canvas.translate(0, rh);
      canvas.rotate(-math.pi / 2);
  }
  final paint = Paint()..filterQuality = FilterQuality.high;
  if (e.look != NaroLook.original) paint.colorFilter = ColorFilter.matrix(e.look.matrix);
  canvas.drawImage(src, Offset.zero, paint);
  final picture = recorder.endRecording();
  final out = await picture.toImage(outW, outH);
  picture.dispose();
  src.dispose();
  final data = await out.toByteData(format: ui.ImageByteFormat.rawRgba);
  out.dispose();
  if (data == null) throw StateError('No pixels');

  final jpeg = await compute(_encodeJpeg, _RawImage(data.buffer.asUint8List(), outW, outH));
  final dest = File('${File(e.path).parent.path}/naro_edit_${DateTime.now().microsecondsSinceEpoch}.jpg');
  await dest.writeAsBytes(jpeg, flush: true);
  return dest.path;
}

class _RawImage {
  const _RawImage(this.pixels, this.width, this.height);

  final Uint8List pixels;
  final int width;
  final int height;
}

Uint8List _encodeJpeg(_RawImage raw) {
  final image = img.Image.fromBytes(width: raw.width, height: raw.height, bytes: raw.pixels.buffer, numChannels: 4);
  return img.encodeJpg(image, quality: 88);
}
