import 'dart:math' as math;

import 'package:flutter/animation.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';

import '../core/quality.dart';
import '../core/tokens.dart';
import '../core/util.dart';

/// Opens a page through a glass lens: a circle grows from [origin] (the
/// marble, card or lens that was tapped) until it fills the screen, with a
/// refracting rim at its edge. Closing runs it back into the same spot.
class LensRoute<T> extends PageRouteBuilder<T> {
  LensRoute({required WidgetBuilder builder, required this.origin, this.startRadius = 24})
      : super(
          transitionDuration: const Duration(milliseconds: 620),
          reverseTransitionDuration: const Duration(milliseconds: 460),
          pageBuilder: (context, animation, secondaryAnimation) => builder(context),
        );

  final Offset origin;
  final double startRadius;

  @override
  Widget buildTransitions(
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    return LensReveal(animation: animation, origin: origin, startRadius: startRadius, child: child);
  }
}

class LensReveal extends StatelessWidget {
  const LensReveal({
    super.key,
    required this.animation,
    required this.origin,
    required this.startRadius,
    required this.child,
  });

  final Animation<double> animation;
  final Offset origin;
  final double startRadius;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: animation,
      child: child,
      builder: (context, child) {
        final t = animation.value;
        if (t >= 1.0) return child!;
        final size = MediaQuery.sizeOf(context);
        final reversing = animation.status == AnimationStatus.reverse;
        final e = reversing ? Curves.easeInOutCubic.transform(t) : Motion.ease.transform(t);
        final corners = [
          Offset.zero,
          Offset(size.width, 0),
          Offset(0, size.height),
          Offset(size.width, size.height),
        ];
        final far = corners.map((c) => (c - origin).distance).reduce(math.max) + 8;
        final r = lerpD(startRadius, far, e);
        final high = Quality.instance.high;
        return Stack(
          fit: StackFit.expand,
          children: [
            ClipPath(
              clipper: _CircleClipper(origin, r),
              clipBehavior: high ? Clip.antiAlias : Clip.hardEdge,
              child: child,
            ),
            IgnorePointer(
              child: CustomPaint(painter: _RimPainter(origin, r, clamp01(1.0 - e * 1.1), high)),
            ),
          ],
        );
      },
    );
  }
}

class _CircleClipper extends CustomClipper<Path> {
  _CircleClipper(this.center, this.radius);

  final Offset center;
  final double radius;

  @override
  Path getClip(Size size) => Path()..addOval(Rect.fromCircle(center: center, radius: radius));

  @override
  bool shouldReclip(covariant _CircleClipper old) => old.center != center || old.radius != radius;
}

/// The lens edge: a bright bevel, a soft inner glow and a hint of colour
/// split just inside and outside the edge.
class _RimPainter extends CustomPainter {
  _RimPainter(this.center, this.radius, this.strength, this.high);

  final Offset center;
  final double radius;
  final double strength;
  final bool high;

  @override
  void paint(Canvas canvas, Size size) {
    if (strength <= 0.01 || radius < 2) return;
    final w = clampD(radius * 0.08, 6, 22);
    final rect = Rect.fromCircle(center: center, radius: radius);
    canvas.drawCircle(
      center,
      radius - w / 2,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = w
        ..shader = RadialGradient(
          colors: [
            const Color(0x00FFFFFF),
            Color.fromRGBO(255, 255, 255, 0.38 * strength),
          ],
          stops: [clamp01(1 - w / radius), 1.0],
        ).createShader(rect),
    );
    canvas.drawCircle(
      center,
      radius - 1,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.5
        ..shader = LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            Color.fromRGBO(255, 255, 255, 0.95 * strength),
            Color.fromRGBO(255, 255, 255, 0.35 * strength),
          ],
        ).createShader(rect),
    );
    if (high) {
      canvas.drawCircle(
        center,
        radius - 3,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.5
          ..color = Color.fromRGBO(255, 120, 150, 0.30 * strength),
      );
      canvas.drawCircle(
        center,
        radius + 2,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.5
          ..color = Color.fromRGBO(110, 150, 255, 0.30 * strength),
      );
    }
    final shadow = Rect.fromCircle(center: center, radius: radius + w);
    canvas.drawCircle(
      center,
      radius + w / 2,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = w
        ..shader = RadialGradient(
          colors: [
            Palette.shadow.withValues(alpha: 0.10 * strength),
            Palette.shadow.withValues(alpha: 0.0),
          ],
          stops: [clamp01(radius / (radius + w)), 1.0],
        ).createShader(shadow),
    );
  }

  @override
  bool shouldRepaint(covariant _RimPainter old) =>
      old.center != center || old.radius != radius || old.strength != strength || old.high != high;
}
