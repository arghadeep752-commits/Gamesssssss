import 'package:flutter/widgets.dart';

import '../core/tokens.dart';

/// One small set of line icons, drawn like lucide: 24-unit grid, round caps,
/// a 1.5 px stroke at the size they're shown. They take their text role's
/// colour and never get colours of their own.
enum LineIcon { arrowLeft, arrowRight, arrowUpRight, mail, copy, check, close, chevronRight, grid }

class LineIconView extends StatelessWidget {
  const LineIconView(this.icon, {super.key, this.size = 18, this.color = Palette.text2});

  final LineIcon icon;
  final double size;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return SizedBox.square(
      dimension: size,
      child: CustomPaint(painter: _LineIconPainter(icon, color)),
    );
  }
}

class _LineIconPainter extends CustomPainter {
  _LineIconPainter(this.icon, this.color);

  final LineIcon icon;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final unit = size.width / 24;
    canvas.save();
    canvas.scale(unit);
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5 / unit
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..isAntiAlias = true;

    Path poly(List<double> xy) {
      final p = Path()..moveTo(xy[0], xy[1]);
      for (var i = 2; i < xy.length; i += 2) {
        p.lineTo(xy[i], xy[i + 1]);
      }
      return p;
    }

    switch (icon) {
      case LineIcon.arrowLeft:
        canvas.drawPath(poly([19, 12, 5, 12]), paint);
        canvas.drawPath(poly([12, 19, 5, 12, 12, 5]), paint);
      case LineIcon.arrowRight:
        canvas.drawPath(poly([5, 12, 19, 12]), paint);
        canvas.drawPath(poly([12, 5, 19, 12, 12, 19]), paint);
      case LineIcon.arrowUpRight:
        canvas.drawPath(poly([7, 17, 17, 7]), paint);
        canvas.drawPath(poly([7, 7, 17, 7, 17, 17]), paint);
      case LineIcon.mail:
        canvas.drawRRect(RRect.fromLTRBR(2, 4, 22, 20, const Radius.circular(2.5)), paint);
        canvas.drawPath(poly([22, 7, 12, 13.5, 2, 7]), paint);
      case LineIcon.copy:
        canvas.drawRRect(RRect.fromLTRBR(8, 8, 22, 22, const Radius.circular(2)), paint);
        final back = Path()
          ..moveTo(4, 16)
          ..arcToPoint(const Offset(2, 14), radius: const Radius.circular(2), clockwise: true)
          ..lineTo(2, 4)
          ..arcToPoint(const Offset(4, 2), radius: const Radius.circular(2), clockwise: true)
          ..lineTo(14, 2)
          ..arcToPoint(const Offset(16, 4), radius: const Radius.circular(2), clockwise: true);
        canvas.drawPath(back, paint);
      case LineIcon.check:
        canvas.drawPath(poly([20, 6, 9, 17, 4, 12]), paint);
      case LineIcon.close:
        canvas.drawPath(poly([18, 6, 6, 18]), paint);
        canvas.drawPath(poly([6, 6, 18, 18]), paint);
      case LineIcon.chevronRight:
        canvas.drawPath(poly([9, 18, 15, 12, 9, 6]), paint);
      case LineIcon.grid:
        canvas.drawRRect(RRect.fromLTRBR(3, 3, 10, 10, const Radius.circular(1.5)), paint);
        canvas.drawRRect(RRect.fromLTRBR(14, 3, 21, 10, const Radius.circular(1.5)), paint);
        canvas.drawRRect(RRect.fromLTRBR(3, 14, 10, 21, const Radius.circular(1.5)), paint);
        canvas.drawRRect(RRect.fromLTRBR(14, 14, 21, 21, const Radius.circular(1.5)), paint);
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _LineIconPainter old) => old.icon != icon || old.color != color;
}
