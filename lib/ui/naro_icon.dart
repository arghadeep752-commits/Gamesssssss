import 'package:flutter/widgets.dart';

import '../core/theme/tokens.dart';

/// NARO's own line icons: one 20dp grid, one 1.5dp stroke, round ends.
enum NaroGlyph { back, eye, eyeOff, check, alert, dot, chevronRight }

class NaroIcon extends StatelessWidget {
  const NaroIcon(this.glyph, {super.key, required this.color, this.size = Sizes.icon, this.semanticLabel});

  final NaroGlyph glyph;
  final Color color;
  final double size;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final icon = SizedBox.square(
      dimension: size,
      child: CustomPaint(painter: _GlyphPainter(glyph, color)),
    );
    if (semanticLabel == null) return ExcludeSemantics(child: icon);
    return Semantics(label: semanticLabel, child: icon);
  }
}

class _GlyphPainter extends CustomPainter {
  _GlyphPainter(this.glyph, this.color);

  final NaroGlyph glyph;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    // Paths are drawn on a 20 x 20 grid and scaled to the requested size.
    final s = size.width / 20;
    canvas.save();
    canvas.scale(s);
    final stroke = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      // 1.5dp on screen whatever the icon size.
      ..strokeWidth = 1.5 / s
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    final fill = Paint()
      ..color = color
      ..style = PaintingStyle.fill;

    switch (glyph) {
      case NaroGlyph.back:
        canvas.drawLine(const Offset(16, 10), const Offset(4, 10), stroke);
        canvas.drawPath(
          Path()
            ..moveTo(9.5, 4.5)
            ..lineTo(4, 10)
            ..lineTo(9.5, 15.5),
          stroke,
        );
      case NaroGlyph.eye:
        canvas.drawPath(_eye(), stroke);
        canvas.drawCircle(const Offset(10, 10), 2.75, stroke);
      case NaroGlyph.eyeOff:
        canvas.drawPath(_eye(), stroke);
        canvas.drawCircle(const Offset(10, 10), 2.75, stroke);
        canvas.drawLine(const Offset(3.5, 3.5), const Offset(16.5, 16.5), stroke);
      case NaroGlyph.check:
        canvas.drawPath(
          Path()
            ..moveTo(4.5, 10.5)
            ..lineTo(8.25, 14.25)
            ..lineTo(15.5, 6),
          stroke,
        );
      case NaroGlyph.alert:
        canvas.drawCircle(const Offset(10, 10), 7.25, stroke);
        canvas.drawLine(const Offset(10, 6.25), const Offset(10, 10.75), stroke);
        canvas.drawCircle(const Offset(10, 13.6), 0.95, fill);
      case NaroGlyph.dot:
        canvas.drawCircle(const Offset(10, 10), 3.25, stroke);
      case NaroGlyph.chevronRight:
        canvas.drawPath(
          Path()
            ..moveTo(8, 5)
            ..lineTo(13, 10)
            ..lineTo(8, 15),
          stroke,
        );
    }
    canvas.restore();
  }

  Path _eye() {
    return Path()
      ..moveTo(2, 10)
      ..cubicTo(4.4, 5.9, 7, 4.25, 10, 4.25)
      ..cubicTo(13, 4.25, 15.6, 5.9, 18, 10)
      ..cubicTo(15.6, 14.1, 13, 15.75, 10, 15.75)
      ..cubicTo(7, 15.75, 4.4, 14.1, 2, 10)
      ..close();
  }

  @override
  bool shouldRepaint(_GlyphPainter old) => old.glyph != glyph || old.color != color;
}
