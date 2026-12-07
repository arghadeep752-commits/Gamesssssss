import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart';
import 'package:flutter/rendering.dart';

import '../core/quality.dart';
import '../core/tokens.dart';
import '../core/type.dart';
import '../core/util.dart';

/// Loads shaders/lens.frag once. Returns null if the phone can't compile it;
/// the painter then draws the glass with gradients instead.
abstract final class LensProgram {
  static ui.FragmentProgram? _program;
  static Future<ui.FragmentProgram?>? _loading;

  static ui.FragmentProgram? get program => _program;

  static Future<ui.FragmentProgram?> load() {
    return _loading ??= ui.FragmentProgram.fromAsset('shaders/lens.frag').then<ui.FragmentProgram?>(
      (p) => _program = p,
      onError: (Object e) {
        debugPrint('lens shader unavailable, using the fallback: $e');
        return null;
      },
    );
  }
}

/// Everything the lens needs for one frame. Mutated by the screen that owns
/// it, then [notify] repaints only the lens layer.
class LensState extends ChangeNotifier {
  Offset center = Offset.zero;
  double radius = 0;
  double frost = 1;
  double refract = 0.35;
  double disperse = 0;
  double iri = 0;
  double mag = 0.78;
  double content = 0;
  double span = 1.5;
  Offset stretch = Offset.zero;
  double shadow = 0.05;
  Color background = Palette.page;
  bool visible = true;

  void notify() => notifyListeners();
}

/// Paints the soft contact shadow and the glass itself.
class LensPainter extends CustomPainter {
  LensPainter({required this.state, required this.texture, required this.dpr}) : super(repaint: state);

  final LensState state;
  final ui.Image? texture;
  final double dpr;

  ui.FragmentShader? _shader;

  @override
  void paint(Canvas canvas, Size size) {
    final s = state;
    if (!s.visible || s.radius < 1) return;
    _paintShadow(canvas, s);
    final program = LensProgram.program;
    final tex = texture;
    if (program != null && tex != null) {
      _paintShader(canvas, s, program, tex);
    } else {
      paintFallback(canvas, s, tex);
    }
  }

  void _paintShadow(Canvas canvas, LensState s) {
    if (s.shadow <= 0.001) return;
    final rect = Rect.fromCircle(center: s.center + Offset(0, s.radius * 0.10), radius: s.radius * 1.12);
    final c = Palette.shadow;
    canvas.drawOval(
      rect,
      Paint()
        ..shader = RadialGradient(
          colors: [
            c.withValues(alpha: s.shadow),
            c.withValues(alpha: s.shadow),
            c.withValues(alpha: 0),
          ],
          stops: const [0.0, 0.75, 1.0],
        ).createShader(rect),
    );
  }

  void _paintShader(Canvas canvas, LensState s, ui.FragmentProgram program, ui.Image tex) {
    final shader = _shader ??= program.fragmentShader();
    final bg = s.background;
    shader
      ..setFloat(0, s.center.dx)
      ..setFloat(1, s.center.dy)
      ..setFloat(2, s.radius)
      ..setFloat(3, clamp01(s.frost))
      ..setFloat(4, s.refract)
      ..setFloat(5, s.disperse)
      ..setFloat(6, s.iri)
      ..setFloat(7, s.mag)
      ..setFloat(8, clamp01(s.content))
      ..setFloat(9, s.span)
      ..setFloat(10, s.stretch.dx)
      ..setFloat(11, s.stretch.dy)
      ..setFloat(12, dpr)
      ..setFloat(13, Quality.instance.high ? 1.0 : 0.0)
      ..setFloat(14, bg.r)
      ..setFloat(15, bg.g)
      ..setFloat(16, bg.b)
      ..setFloat(17, 1.0)
      ..setImageSampler(0, tex, filterQuality: FilterQuality.low);
    final grow = 1 + s.stretch.distance;
    canvas.drawRect(
      Rect.fromCircle(center: s.center, radius: s.radius * grow + 2),
      Paint()..shader = shader,
    );
  }

  /// Gradient glass for phones without shader support. No bending, but the
  /// same frost, rim and highlight, and the carried text magnified inside.
  static void paintFallback(Canvas canvas, LensState s, ui.Image? tex) {
    final c = s.center;
    final r = s.radius;
    final rect = Rect.fromCircle(center: c, radius: r);
    final bg = s.background;
    const white = Color(0xFFFFFFFF);

    if (tex != null && s.content > 0.01) {
      canvas.save();
      canvas.clipPath(Path()..addOval(rect));
      final side = 2 * s.span * r / s.mag;
      final dst = Rect.fromCenter(center: c, width: side, height: side);
      canvas.drawImageRect(
        tex,
        Rect.fromLTWH(0, 0, tex.width.toDouble(), tex.height.toDouble()),
        dst,
        Paint()
          ..filterQuality = FilterQuality.low
          ..color = Color.fromRGBO(0, 0, 0, clamp01(s.content)),
      );
      canvas.restore();
    }

    // Milky body: whiter in the middle and at the top.
    final frost = clamp01(s.frost);
    if (frost > 0.01) {
      canvas.drawCircle(
        c,
        r,
        Paint()
          ..shader = RadialGradient(
            center: const Alignment(0, -0.25),
            radius: 1.0,
            colors: [
              Color.lerp(bg, white, 0.72)!.withValues(alpha: frost),
              Color.lerp(bg, white, 0.36)!.withValues(alpha: frost),
            ],
          ).createShader(rect),
      );
    }

    // Bevel: a light rim above, a darker one below.
    canvas.drawCircle(
      c,
      r - 0.75,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.5
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [white.withValues(alpha: 0.85), white.withValues(alpha: 0.25), Palette.shadow.withValues(alpha: 0.10)],
        ).createShader(rect),
    );
    canvas.drawCircle(
      c,
      r * 0.93,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = r * 0.10
        ..shader = RadialGradient(
          colors: [white.withValues(alpha: 0), white.withValues(alpha: 0.18 * (1 - frost) + 0.05)],
          stops: const [0.85, 1.0],
        ).createShader(rect),
    );
    if (s.iri > 0.02) {
      canvas.drawCircle(
        c,
        r * 0.94,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = r * 0.07
          ..shader = SweepGradient(
            colors: const [
              Color(0xFF7FA6FF),
              Color(0xFFB98CFF),
              Color(0xFFFF9EC7),
              Color(0xFF8CF0D2),
              Color(0xFF7FA6FF),
            ],
            transform: const GradientRotation(math.pi / 2),
          ).createShader(rect)
          ..color = Color.fromRGBO(0, 0, 0, clamp01(s.iri * 0.45)),
      );
    }

    // Highlight, top left.
    final hl = Rect.fromCenter(center: c + Offset(-r * 0.34, -r * 0.46), width: r * 0.5, height: r * 0.26);
    canvas.drawOval(
      hl,
      Paint()
        ..shader = RadialGradient(colors: [white.withValues(alpha: 0.55), white.withValues(alpha: 0)]).createShader(hl),
    );
  }

  @override
  bool shouldRepaint(covariant LensPainter old) => old.texture != texture || old.state != state || old.dpr != dpr;
}

/// Renders the text the lens carries ("Meet Kabir") into a transparent
/// square texture that spans [span] lens radii either side of the centre.
ui.Image buildLensTexture({
  required double radius,
  required double span,
  required double dpr,
  required String lead,
  required String name,
}) {
  final side = 2 * span * radius;
  final px = clampI((side * dpr).round(), 64, 1400);
  final scale = px / side;
  final recorder = ui.PictureRecorder();
  final canvas = Canvas(recorder);
  canvas.scale(scale);
  final fontSize = side * 0.24;
  final tp = TextPainter(
    text: TextSpan(
      children: [
        TextSpan(text: lead),
        TextSpan(text: name, style: const TextStyle(fontStyle: FontStyle.italic)),
      ],
      style: TextStyle(
        fontFamily: Fonts.serif,
        fontSize: fontSize,
        height: 1.0,
        color: Palette.text,
      ),
    ),
    textDirection: TextDirection.ltr,
  )..layout();
  final baseline = tp.computeDistanceToActualBaseline(TextBaseline.alphabetic);
  tp.paint(canvas, Offset((side - tp.width) / 2, side / 2 + fontSize * 0.33 - baseline));
  tp.dispose();
  final picture = recorder.endRecording();
  final image = picture.toImageSync(px, px);
  picture.dispose();
  return image;
}
