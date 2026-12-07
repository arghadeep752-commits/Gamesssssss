import 'dart:math' as math;

import 'package:flutter/rendering.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/widgets.dart';

import '../core/quality.dart';
import '../core/util.dart';

/// Tilts its child in 3D towards the finger, like pressing on a card resting
/// on a soft surface, with a glare that follows the touch. It listens to raw
/// pointers, so swipes still reach the page view around it.
class Tilt extends StatefulWidget {
  const Tilt({super.key, required this.builder, this.maxAngle = 0.16, this.borderRadius = 20});

  /// Builds the face. [tilt] is -1..1 on each axis (x right, y down).
  final Widget Function(BuildContext context, Offset tilt) builder;
  final double maxAngle;
  final double borderRadius;

  @override
  State<Tilt> createState() => _TiltState();
}

class _TiltState extends State<Tilt> with SingleTickerProviderStateMixin {
  late final Ticker _ticker = createTicker(_tick);
  Duration _last = Duration.zero;
  Offset _value = Offset.zero;
  Offset _vel = Offset.zero;
  Offset _target = Offset.zero;
  Offset _glare = const Offset(0.5, 0.3);
  int? _pointer;

  @override
  void dispose() {
    _ticker.dispose();
    super.dispose();
  }

  void _aim(Offset local) {
    final size = context.size;
    if (size == null || size.isEmpty) return;
    final fx = clamp01(local.dx / size.width);
    final fy = clamp01(local.dy / size.height);
    _glare = Offset(fx, fy);
    _target = Offset(fx * 2 - 1, fy * 2 - 1);
    _start();
  }

  void _start() {
    if (!_ticker.isActive) {
      _last = Duration.zero;
      _ticker.start();
    }
  }

  void _tick(Duration elapsed) {
    final dt = _last == Duration.zero ? 1 / 60 : math.min((elapsed - _last).inMicroseconds / 1e6, 1 / 20);
    _last = elapsed;
    const k = 190.0;
    final c = 2 * math.sqrt(k) * 0.95;
    var remaining = dt;
    while (remaining > 1e-6) {
      final h = math.min(remaining, 1 / 240);
      _vel += ((_target - _value) * k - _vel * c) * h;
      _value += _vel * h;
      remaining -= h;
    }
    final settled = (_target - _value).distance < 0.002 && _vel.distance < 0.01;
    if (settled) {
      _value = _target;
      _vel = Offset.zero;
      _ticker.stop();
      _last = Duration.zero;
    }
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final a = widget.maxAngle;
    final m = Matrix4.identity()..setEntry(3, 2, 0.0012);
    m.multiply(Matrix4.rotationX(_value.dy * a));
    m.multiply(Matrix4.rotationY(-_value.dx * a));
    final strength = clamp01(_value.distance);
    return Listener(
      onPointerDown: (e) {
        if (_pointer != null) return;
        _pointer = e.pointer;
        _aim(e.localPosition);
      },
      onPointerMove: (e) {
        if (e.pointer == _pointer) _aim(e.localPosition);
      },
      onPointerUp: (e) {
        if (e.pointer != _pointer) return;
        _pointer = null;
        _target = Offset.zero;
        _start();
      },
      onPointerCancel: (e) {
        if (e.pointer != _pointer) return;
        _pointer = null;
        _target = Offset.zero;
        _start();
      },
      child: Transform(
        alignment: Alignment.center,
        transform: m,
        child: Stack(
          fit: StackFit.passthrough,
          children: [
            widget.builder(context, _value),
            if (Quality.instance.high && strength > 0.01)
              Positioned.fill(
                child: IgnorePointer(
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(widget.borderRadius),
                    child: CustomPaint(painter: _GlarePainter(_glare, strength)),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _GlarePainter extends CustomPainter {
  _GlarePainter(this.at, this.strength);

  final Offset at;
  final double strength;

  @override
  void paint(Canvas canvas, Size size) {
    final c = Offset(at.dx * size.width, at.dy * size.height);
    final r = size.longestSide * 0.7;
    final rect = Rect.fromCircle(center: c, radius: r);
    canvas.drawRect(
      Offset.zero & size,
      Paint()
        ..shader = RadialGradient(
          colors: [
            Color.fromRGBO(255, 255, 255, 0.26 * strength),
            const Color(0x00FFFFFF),
          ],
        ).createShader(rect),
    );
  }

  @override
  bool shouldRepaint(covariant _GlarePainter old) => old.at != at || old.strength != strength;
}
