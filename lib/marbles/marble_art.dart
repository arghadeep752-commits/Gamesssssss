import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/painting.dart';

import '../data/projects.dart';

/// Draws a project's marble: a glossy sphere lit from the top left, with the
/// project's mark printed on it. Used live for the big marbles on cards and
/// project pages, and rendered once into images for the physics pile.
abstract final class MarbleArt {
  static const _clear = Color(0x00000000);
  static const _white = Color(0xFFFFFFFF);

  /// [light] is the light direction across the sphere (unit-circle units,
  /// top left by default). [roll] slides and squashes the mark to suggest the
  /// marble turning, -1..1 on each axis.
  static void paint(
    Canvas canvas,
    Offset c,
    double r,
    Project p, {
    Offset light = const Offset(-0.38, -0.48),
    Offset roll = Offset.zero,
    bool sheen = true,
  }) {
    final col = p.colors;
    final rect = Rect.fromCircle(center: c, radius: r);
    final body = Path()..addOval(rect);

    // Body: lit side to shadow side.
    canvas.drawCircle(
      c,
      r,
      Paint()
        ..shader = RadialGradient(
          center: Alignment(light.dx * 0.9, light.dy * 0.9),
          radius: 0.85,
          colors: [col.light, col.base, col.deep],
          stops: const [0.0, 0.5, 1.0],
        ).createShader(rect),
    );

    // Light travelling through the glass and out the far side.
    canvas.drawCircle(
      c,
      r,
      Paint()
        ..shader = RadialGradient(
          center: Alignment(-light.dx * 1.1, -light.dy * 1.4),
          radius: 0.55,
          colors: [col.light.withValues(alpha: 0.55), col.light.withValues(alpha: 0.0)],
        ).createShader(rect),
    );

    canvas.save();
    canvas.clipPath(body);

    // A faint thin-film sheen, like the candy marbles in the reel.
    if (sheen) {
      canvas.drawCircle(
        c,
        r,
        Paint()
          ..blendMode = BlendMode.screen
          ..shader = SweepGradient(
            colors: const [
              Color(0x26FF8FB8),
              Color(0x26FFE08A),
              Color(0x268CF0D2),
              Color(0x2679A8FF),
              Color(0x26FF8FB8),
            ],
            transform: GradientRotation(-math.pi / 3 + roll.dx),
          ).createShader(rect),
      );
    }

    // The mark, printed on the surface.
    final size = r * 1.04;
    final mark = TextPainter(
      text: TextSpan(
        text: String.fromCharCode(p.mark.codePoint),
        style: TextStyle(
          fontFamily: p.mark.fontFamily,
          package: p.mark.fontPackage,
          fontSize: size,
          height: 1.0,
          foreground: Paint()
            ..shader = LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [col.markTop, col.markBottom],
            ).createShader(Rect.fromLTWH(0, 0, size, size)),
          shadows: [
            Shadow(color: const Color(0x59000000), offset: Offset(0, size * 0.035), blurRadius: size * 0.05),
          ],
        ),
      ),
      textDirection: TextDirection.ltr,
    )..layout();
    final shift = Offset(roll.dx * r * 0.42, roll.dy * r * 0.42);
    canvas.save();
    canvas.translate(c.dx + shift.dx, c.dy + shift.dy);
    canvas.scale(1.0 - roll.dx.abs() * 0.28, 1.0 - roll.dy.abs() * 0.28);
    canvas.translate(-mark.width / 2, -mark.height / 2);
    mark.paint(canvas, Offset.zero);
    canvas.restore();
    mark.dispose();

    // Volume: the rim falls into shadow, over the mark too.
    canvas.drawCircle(
      c,
      r,
      Paint()
        ..shader = RadialGradient(
          center: Alignment(light.dx * 0.45, light.dy * 0.45),
          radius: 0.62,
          colors: [_clear, _clear, col.deep.withValues(alpha: 0.62)],
          stops: const [0.0, 0.6, 1.0],
        ).createShader(rect),
    );
    canvas.restore();

    // Specular highlight: a soft oval and a small hot spot.
    final hc = c + Offset(light.dx * r * 0.50, light.dy * r * 0.54);
    canvas.save();
    canvas.translate(hc.dx, hc.dy);
    canvas.rotate(math.atan2(light.dy, light.dx) + math.pi / 2);
    final oval = Rect.fromCenter(center: Offset.zero, width: r * 0.80, height: r * 0.46);
    canvas.drawOval(
      oval,
      Paint()
        ..shader = RadialGradient(
          colors: [_white.withValues(alpha: 0.78), _white.withValues(alpha: 0.0)],
        ).createShader(oval),
    );
    canvas.restore();
    canvas.drawCircle(
      c + Offset(light.dx * r * 0.58, light.dy * r * 0.62),
      r * 0.075,
      Paint()..color = _white.withValues(alpha: 0.85),
    );

    // Rim light on the shadow side.
    canvas.drawCircle(
      c,
      r * 0.965,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = r * 0.07
        ..shader = LinearGradient(
          begin: Alignment(light.dx, light.dy),
          end: Alignment(-light.dx, -light.dy),
          colors: [_white.withValues(alpha: 0.0), _white.withValues(alpha: 0.0), _white.withValues(alpha: 0.30)],
          stops: const [0.0, 0.55, 1.0],
        ).createShader(rect),
    );
  }

  /// Renders a marble of [radius] logical px into an image at [scale] device
  /// pixels per logical pixel.
  static ui.Image render(Project p, double radius, double scale) {
    final side = radius * 2;
    final px = math.max(8, (side * scale).ceil());
    final recorder = ui.PictureRecorder();
    final canvas = Canvas(recorder);
    canvas.scale(px / side);
    paint(canvas, Offset(radius, radius), radius, p);
    final picture = recorder.endRecording();
    final image = picture.toImageSync(px, px);
    picture.dispose();
    return image;
  }
}
