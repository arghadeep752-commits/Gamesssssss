import 'package:flutter/widgets.dart';

import '../core/theme/tokens.dart';

/// NARO's own line icons: one 20-unit grid, one stroke weight, round ends.
enum NaroGlyph {
  back,
  eye,
  eyeOff,
  check,
  alert,
  dot,
  chevronRight,
  home,
  search,
  create,
  nano,
  heart,
  heartFilled,
  comment,
  send,
  bookmark,
  bookmarkFilled,
  more,
  menu,
  camera,
  image,
  close,
  lock,
  grid,
  play,
  soundOn,
  soundOff,
  plus,
  rotate,
  sliders,
}

class NaroIcon extends StatelessWidget {
  const NaroIcon(
    this.glyph, {
    super.key,
    required this.color,
    this.size = Sizes.icon,
    this.weight = 1.5,
    this.semanticLabel,
  });

  final NaroGlyph glyph;
  final Color color;
  final double size;

  /// Stroke width on screen, in logical pixels.
  final double weight;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final icon = SizedBox.square(
      dimension: size,
      child: CustomPaint(painter: _GlyphPainter(glyph, color, weight)),
    );
    if (semanticLabel == null) return ExcludeSemantics(child: icon);
    return Semantics(label: semanticLabel, child: icon);
  }
}

class _GlyphPainter extends CustomPainter {
  _GlyphPainter(this.glyph, this.color, this.weight);

  final NaroGlyph glyph;
  final Color color;
  final double weight;

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.width / 20;
    canvas.save();
    canvas.scale(s);
    final stroke = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = weight / s
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    final fill = Paint()
      ..color = color
      ..style = PaintingStyle.fill;

    Path lines(List<Offset> points) {
      final path = Path()..moveTo(points.first.dx, points.first.dy);
      for (final p in points.skip(1)) {
        path.lineTo(p.dx, p.dy);
      }
      return path;
    }

    RRect box(double l, double t, double r, double b, double radius) =>
        RRect.fromLTRBR(l, t, r, b, Radius.circular(radius));

    switch (glyph) {
      case NaroGlyph.back:
        canvas.drawLine(const Offset(16, 10), const Offset(4, 10), stroke);
        canvas.drawPath(lines(const [Offset(9.5, 4.5), Offset(4, 10), Offset(9.5, 15.5)]), stroke);
      case NaroGlyph.eye:
        canvas.drawPath(_eye(), stroke);
        canvas.drawCircle(const Offset(10, 10), 2.75, stroke);
      case NaroGlyph.eyeOff:
        canvas.drawPath(_eye(), stroke);
        canvas.drawCircle(const Offset(10, 10), 2.75, stroke);
        canvas.drawLine(const Offset(3.5, 3.5), const Offset(16.5, 16.5), stroke);
      case NaroGlyph.check:
        canvas.drawPath(lines(const [Offset(4.5, 10.5), Offset(8.25, 14.25), Offset(15.5, 6)]), stroke);
      case NaroGlyph.alert:
        canvas.drawCircle(const Offset(10, 10), 7.25, stroke);
        canvas.drawLine(const Offset(10, 6.25), const Offset(10, 10.75), stroke);
        canvas.drawCircle(const Offset(10, 13.6), 0.95, fill);
      case NaroGlyph.dot:
        canvas.drawCircle(const Offset(10, 10), 3.25, stroke);
      case NaroGlyph.chevronRight:
        canvas.drawPath(lines(const [Offset(8, 5), Offset(13, 10), Offset(8, 15)]), stroke);
      case NaroGlyph.home:
        canvas.drawPath(
          lines(const [Offset(3.5, 9), Offset(10, 3.5), Offset(16.5, 9), Offset(16.5, 16.5), Offset(3.5, 16.5)])..close(),
          stroke,
        );
        canvas.drawLine(const Offset(8, 16.5), const Offset(8, 12.5), stroke);
        canvas.drawLine(const Offset(12, 16.5), const Offset(12, 12.5), stroke);
        canvas.drawLine(const Offset(8, 12.5), const Offset(12, 12.5), stroke);
      case NaroGlyph.search:
        canvas.drawCircle(const Offset(8.75, 8.75), 5.5, stroke);
        canvas.drawLine(const Offset(13, 13), const Offset(16.75, 16.75), stroke);
      case NaroGlyph.create:
        canvas.drawRRect(box(3.25, 3.25, 16.75, 16.75, 4), stroke);
        canvas.drawLine(const Offset(10, 6.75), const Offset(10, 13.25), stroke);
        canvas.drawLine(const Offset(6.75, 10), const Offset(13.25, 10), stroke);
      case NaroGlyph.plus:
        canvas.drawLine(const Offset(10, 4.5), const Offset(10, 15.5), stroke);
        canvas.drawLine(const Offset(4.5, 10), const Offset(15.5, 10), stroke);
      case NaroGlyph.nano:
        canvas.drawRRect(box(4.75, 2.75, 15.25, 17.25, 3.5), stroke);
        canvas.drawPath(lines(const [Offset(8.75, 7.5), Offset(12.5, 10), Offset(8.75, 12.5)])..close(), stroke);
      case NaroGlyph.heart:
        canvas.drawPath(_heart(), stroke);
      case NaroGlyph.heartFilled:
        canvas.drawPath(_heart(), fill);
        canvas.drawPath(_heart(), stroke);
      case NaroGlyph.comment:
        canvas.drawPath(
          Path()
            ..moveTo(10, 3.5)
            ..cubicTo(14.1, 3.5, 17, 6.2, 17, 9.6)
            ..cubicTo(17, 13, 14.1, 15.7, 10, 15.7)
            ..cubicTo(9.2, 15.7, 8.4, 15.6, 7.7, 15.4)
            ..lineTo(3.75, 16.9)
            ..lineTo(4.8, 13.4)
            ..cubicTo(3.65, 12.3, 3, 11, 3, 9.6)
            ..cubicTo(3, 6.2, 5.9, 3.5, 10, 3.5)
            ..close(),
          stroke,
        );
      case NaroGlyph.send:
        canvas.drawPath(lines(const [Offset(17, 3), Offset(3, 8.6), Offset(9, 11), Offset(11.4, 17)])..close(), stroke);
        canvas.drawLine(const Offset(9, 11), const Offset(17, 3), stroke);
      case NaroGlyph.bookmark:
        canvas.drawPath(_bookmark(), stroke);
      case NaroGlyph.bookmarkFilled:
        canvas.drawPath(_bookmark(), fill);
        canvas.drawPath(_bookmark(), stroke);
      case NaroGlyph.more:
        for (final x in const [4.5, 10.0, 15.5]) {
          canvas.drawCircle(Offset(x, 10), 1.35, fill);
        }
      case NaroGlyph.menu:
        for (final y in const [5.5, 10.0, 14.5]) {
          canvas.drawLine(Offset(3.5, y), Offset(16.5, y), stroke);
        }
      case NaroGlyph.camera:
        canvas.drawRRect(box(2.75, 6, 17.25, 16.25, 2.5), stroke);
        canvas.drawCircle(const Offset(10, 11), 2.9, stroke);
        canvas.drawPath(lines(const [Offset(7, 6), Offset(8.25, 3.75), Offset(11.75, 3.75), Offset(13, 6)]), stroke);
      case NaroGlyph.image:
        canvas.drawRRect(box(3, 3.5, 17, 16.5, 2.5), stroke);
        canvas.drawCircle(const Offset(7.4, 7.9), 1.35, stroke);
        canvas.drawPath(lines(const [Offset(3.5, 14.75), Offset(8, 10.75), Offset(11, 13.25), Offset(13.5, 11.25), Offset(16.5, 13.75)]), stroke);
      case NaroGlyph.close:
        canvas.drawLine(const Offset(5, 5), const Offset(15, 15), stroke);
        canvas.drawLine(const Offset(15, 5), const Offset(5, 15), stroke);
      case NaroGlyph.lock:
        canvas.drawRRect(box(4.5, 9, 15.5, 17, 2), stroke);
        canvas.drawPath(
          Path()
            ..moveTo(7, 9)
            ..lineTo(7, 6.5)
            ..cubicTo(7, 4.8, 8.3, 3.5, 10, 3.5)
            ..cubicTo(11.7, 3.5, 13, 4.8, 13, 6.5)
            ..lineTo(13, 9),
          stroke,
        );
      case NaroGlyph.grid:
        canvas.drawRRect(box(3.5, 3.5, 9, 9, 1), stroke);
        canvas.drawRRect(box(11, 3.5, 16.5, 9, 1), stroke);
        canvas.drawRRect(box(3.5, 11, 9, 16.5, 1), stroke);
        canvas.drawRRect(box(11, 11, 16.5, 16.5, 1), stroke);
      case NaroGlyph.play:
        canvas.drawPath(lines(const [Offset(6.5, 4.25), Offset(15.75, 10), Offset(6.5, 15.75)])..close(), fill);
      case NaroGlyph.soundOn:
        canvas.drawPath(_speaker(), stroke);
        canvas.drawArc(const Rect.fromLTRB(9.5, 6.5, 14.5, 13.5), -0.9, 1.8, false, stroke);
        canvas.drawArc(const Rect.fromLTRB(10, 3.75, 17.5, 16.25), -0.95, 1.9, false, stroke);
      case NaroGlyph.soundOff:
        canvas.drawPath(_speaker(), stroke);
        canvas.drawLine(const Offset(13, 8), const Offset(17, 12), stroke);
        canvas.drawLine(const Offset(17, 8), const Offset(13, 12), stroke);
      case NaroGlyph.rotate:
        canvas.drawArc(const Rect.fromLTRB(4, 4, 16, 16), -2.2, 4.9, false, stroke);
        canvas.drawPath(lines(const [Offset(3.6, 3.4), Offset(6.4, 5.6), Offset(3.2, 7.6)]), stroke);
      case NaroGlyph.sliders:
        canvas.drawLine(const Offset(3.5, 6), const Offset(16.5, 6), stroke);
        canvas.drawLine(const Offset(3.5, 14), const Offset(16.5, 14), stroke);
        canvas.drawCircle(const Offset(12.5, 6), 2, fill);
        canvas.drawCircle(const Offset(7.5, 14), 2, fill);
    }
    canvas.restore();
  }

  Path _eye() => Path()
    ..moveTo(2, 10)
    ..cubicTo(4.4, 5.9, 7, 4.25, 10, 4.25)
    ..cubicTo(13, 4.25, 15.6, 5.9, 18, 10)
    ..cubicTo(15.6, 14.1, 13, 15.75, 10, 15.75)
    ..cubicTo(7, 15.75, 4.4, 14.1, 2, 10)
    ..close();

  Path _heart() => Path()
    ..moveTo(10, 16.5)
    ..cubicTo(10, 16.5, 2.75, 12.2, 2.75, 7.4)
    ..cubicTo(2.75, 5.1, 4.55, 3.5, 6.6, 3.5)
    ..cubicTo(8.1, 3.5, 9.3, 4.35, 10, 5.6)
    ..cubicTo(10.7, 4.35, 11.9, 3.5, 13.4, 3.5)
    ..cubicTo(15.45, 3.5, 17.25, 5.1, 17.25, 7.4)
    ..cubicTo(17.25, 12.2, 10, 16.5, 10, 16.5)
    ..close();

  Path _bookmark() => Path()
    ..moveTo(5.5, 3.5)
    ..lineTo(14.5, 3.5)
    ..lineTo(14.5, 16.75)
    ..lineTo(10, 13.25)
    ..lineTo(5.5, 16.75)
    ..close();

  Path _speaker() => Path()
    ..moveTo(3.25, 8)
    ..lineTo(6.25, 8)
    ..lineTo(10, 4.75)
    ..lineTo(10, 15.25)
    ..lineTo(6.25, 12)
    ..lineTo(3.25, 12)
    ..close();

  @override
  bool shouldRepaint(_GlyphPainter old) => old.glyph != glyph || old.color != color || old.weight != weight;
}
