import 'dart:math' as math;

import 'package:flutter/widgets.dart';

/// NARO's signature detail, the 24-hour ring: an arc that shrinks clockwise
/// from twelve o'clock as time runs out. Stories use it for the hours they
/// have left, the logo is the ring four hours into a day, and short waits in
/// the app count down with it.
class TimeRing extends StatelessWidget {
  const TimeRing({
    super.key,
    required this.remaining,
    required this.color,
    this.size = 20,
    this.strokeWidth,
    this.trackColor,
  });

  /// Share of the time left, from 0 to 1.
  final double remaining;
  final Color color;
  final double size;

  /// Defaults to a fifth of [size].
  final double? strokeWidth;

  /// Draws the spent part of the ring as a faint track when set.
  final Color? trackColor;

  @override
  Widget build(BuildContext context) {
    return SizedBox.square(
      dimension: size,
      child: CustomPaint(
        painter: TimeRingPainter(
          remaining: remaining,
          color: color,
          strokeWidth: strokeWidth ?? size * 0.2,
          trackColor: trackColor,
        ),
      ),
    );
  }
}

class TimeRingPainter extends CustomPainter {
  TimeRingPainter({
    required this.remaining,
    required this.color,
    required this.strokeWidth,
    this.trackColor,
  });

  final double remaining;
  final Color color;
  final double strokeWidth;
  final Color? trackColor;

  @override
  void paint(Canvas canvas, Size size) {
    final inset = strokeWidth / 2;
    final rect = Rect.fromLTWH(inset, inset, size.width - strokeWidth, size.height - strokeWidth);
    final track = trackColor;
    if (track != null) {
      canvas.drawArc(
        rect,
        0,
        math.pi * 2,
        false,
        Paint()
          ..color = track
          ..style = PaintingStyle.stroke
          ..strokeWidth = strokeWidth,
      );
    }
    final left = remaining.clamp(0.0, 1.0);
    if (left <= 0) return;
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..strokeCap = StrokeCap.butt
      ..isAntiAlias = true;
    // A whole day left is a closed ring; an arc that meets itself leaves a
    // hairline seam at twelve o'clock.
    if (left >= 0.999) {
      canvas.drawCircle(rect.center, rect.width / 2, paint);
      return;
    }
    final start = -math.pi / 2 + (1 - left) * math.pi * 2;
    canvas.drawArc(rect, start, left * math.pi * 2, false, paint);
  }

  @override
  bool shouldRepaint(TimeRingPainter old) =>
      old.remaining != remaining ||
      old.color != color ||
      old.strokeWidth != strokeWidth ||
      old.trackColor != trackColor;
}
