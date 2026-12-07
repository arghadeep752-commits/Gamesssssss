import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/rendering.dart';

import '../data/projects.dart';
import 'marble_art.dart';

class Marble {
  Marble({required this.project, required this.radius, required this.image});

  final Project project;
  final double radius;
  ui.Image image;

  Offset pos = Offset.zero;
  Offset prev = Offset.zero;

  /// Seconds since it came out of the lens; negative while it waits.
  double age = -1;
  double delay = 0;
  Offset launch = Offset.zero;

  bool get alive => age >= 0;

  /// Pops out of the lens over a quarter second.
  double get scale {
    if (age < 0) return 0;
    final t = age >= 0.26 ? 1.0 : age / 0.26;
    final u = 1 - t;
    return 1 - u * u * u;
  }

  double get mass => radius * radius;
}

/// A small Verlet world: gravity points up, so the marbles rise out of the
/// lens and pile against the top of the screen, like the reel. A finger
/// pushes them around. The world sleeps once everything is still, so the
/// phone does no work for a settled pile.
class MarbleWorld {
  MarbleWorld(this.marbles);

  final List<Marble> marbles;
  Size bounds = Size.zero;
  double gravity = -1700;
  int iterations = 3;

  Offset? finger;
  Offset fingerVelocity = Offset.zero;
  double fingerRadius = 26;

  Offset emitFrom = Offset.zero;
  bool asleep = true;
  bool get started => marbles.any((m) => m.alive);

  static const double _h = 1 / 120;
  double _acc = 0;
  double _clock = 0;
  int _quiet = 0;

  /// Sends every marble out of [from], one after another.
  void burst(Offset from, {int seed = 7}) {
    final rng = math.Random(seed);
    emitFrom = from;
    _clock = 0;
    for (var i = 0; i < marbles.length; i++) {
      final m = marbles[i];
      final angle = -math.pi / 2 + (rng.nextDouble() * 2 - 1) * 0.95;
      final speed = 520 + rng.nextDouble() * 620;
      m.age = -1;
      m.delay = 0.05 + i * 0.045;
      m.launch = Offset(math.cos(angle), math.sin(angle)) * speed;
    }
    asleep = false;
    _quiet = 0;
  }

  /// Places every marble in a settled pile at once, for reduced motion.
  void settleNow(Offset from) {
    burst(from);
    for (final m in marbles) {
      m.delay = 0;
      m.launch = Offset.zero;
    }
    _clock = 0;
    for (var i = 0; i < 480; i++) {
      _step(_h);
    }
    for (final m in marbles) {
      m.age = 1;
      m.prev = m.pos;
    }
    asleep = true;
  }

  void wake() {
    asleep = false;
    _quiet = 0;
  }

  /// Advances by [dt] seconds in fixed steps. Returns true while it moves.
  bool update(double dt) {
    if (asleep) return false;
    _acc += math.min(dt, 0.05);
    var moved = 0.0;
    var steps = 0;
    while (_acc >= _h && steps < 6) {
      moved = math.max(moved, _step(_h));
      _acc -= _h;
      steps++;
    }
    final waiting = marbles.any((m) => !m.alive || m.age < 0.3);
    if (waiting || finger != null || moved > 0.04) {
      _quiet = 0;
    } else {
      _quiet += steps;
    }
    if (_quiet > 50) {
      asleep = true;
      _acc = 0;
    }
    return !asleep;
  }

  double _step(double h) {
    _clock += h;
    for (final m in marbles) {
      if (m.age < 0 && _clock >= m.delay) {
        m.age = 0;
        m.pos = emitFrom;
        m.prev = emitFrom - m.launch * h;
      }
    }

    final g = Offset(0, gravity * h * h);
    for (final m in marbles) {
      if (!m.alive) continue;
      m.age += h;
      final v = (m.pos - m.prev) * 0.992;
      m.prev = m.pos;
      m.pos = m.pos + v + g;
    }

    for (var it = 0; it < iterations; it++) {
      _collide();
      _push(h);
      _walls();
    }

    var moved = 0.0;
    for (final m in marbles) {
      if (!m.alive) continue;
      final d = (m.pos - m.prev).distance;
      if (d > moved) moved = d;
    }
    return moved;
  }

  void _collide() {
    final n = marbles.length;
    for (var i = 0; i < n; i++) {
      final a = marbles[i];
      if (!a.alive) continue;
      final ra = a.radius * a.scale;
      for (var j = i + 1; j < n; j++) {
        final b = marbles[j];
        if (!b.alive) continue;
        final rb = b.radius * b.scale;
        final d = b.pos - a.pos;
        final min = ra + rb;
        final dx = d.dx;
        final dy = d.dy;
        final dist2 = dx * dx + dy * dy;
        if (dist2 >= min * min) continue;
        final dist = math.sqrt(dist2);
        final dir = dist > 0.0001 ? d / dist : const Offset(0, -1);
        final overlap = (min - dist) * 0.8;
        final total = a.mass + b.mass;
        a.pos -= dir * (overlap * b.mass / total);
        b.pos += dir * (overlap * a.mass / total);
      }
    }
  }

  void _push(double h) {
    final f = finger;
    if (f == null) return;
    for (final m in marbles) {
      if (!m.alive) continue;
      final d = m.pos - f;
      final min = fingerRadius + m.radius * m.scale;
      final dist = d.distance;
      if (dist >= min || dist < 0.0001) continue;
      m.pos = f + d / dist * min;
      m.prev -= fingerVelocity * (0.35 * h);
    }
  }

  void _walls() {
    final w = bounds.width;
    final hgt = bounds.height;
    for (final m in marbles) {
      if (!m.alive) continue;
      final r = m.radius * m.scale;
      var p = m.pos;
      var q = m.prev;
      if (p.dx < r) {
        final vx = p.dx - q.dx;
        p = Offset(r, p.dy);
        q = Offset(r + vx * 0.3, q.dy);
      } else if (p.dx > w - r) {
        final vx = p.dx - q.dx;
        p = Offset(w - r, p.dy);
        q = Offset(w - r + vx * 0.3, q.dy);
      }
      if (p.dy < r) {
        final vy = p.dy - q.dy;
        p = Offset(p.dx, r);
        q = Offset(q.dx, r + vy * 0.3);
      } else if (p.dy > hgt - r) {
        final vy = p.dy - q.dy;
        p = Offset(p.dx, hgt - r);
        q = Offset(q.dx, hgt - r + vy * 0.3);
      }
      m.pos = p;
      m.prev = q;
    }
  }

  /// The topmost marble under [p], if any.
  Marble? hit(Offset p) {
    for (var i = marbles.length - 1; i >= 0; i--) {
      final m = marbles[i];
      if (!m.alive) continue;
      if ((m.pos - p).distance <= m.radius * m.scale + 6) return m;
    }
    return null;
  }
}

/// Paints the pile from the cached marble images.
class MarbleFieldPainter extends CustomPainter {
  MarbleFieldPainter({required this.world, required Listenable repaint}) : super(repaint: repaint);

  final MarbleWorld? world;

  @override
  void paint(Canvas canvas, Size size) {
    final w = world;
    if (w == null) return;
    final paint = Paint()..filterQuality = FilterQuality.low;
    for (final m in w.marbles) {
      if (!m.alive) continue;
      final r = m.radius * m.scale;
      if (r < 0.5) continue;
      final img = m.image;
      canvas.drawImageRect(
        img,
        Rect.fromLTWH(0, 0, img.width.toDouble(), img.height.toDouble()),
        Rect.fromCircle(center: m.pos, radius: r),
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(covariant MarbleFieldPainter old) => old.world != world;
}

/// One marble drawn live, for cards and project pages, with a light that
/// follows tilt and a mark that rolls when dragged.
class MarblePainter extends CustomPainter {
  MarblePainter({required this.project, this.light = const Offset(-0.38, -0.48), this.roll = Offset.zero, this.shadow = true});

  final Project project;
  final Offset light;
  final Offset roll;
  final bool shadow;

  @override
  void paint(Canvas canvas, Size size) {
    final r = math.min(size.width, size.height) / 2;
    final c = Offset(size.width / 2, size.height / 2);
    if (shadow) {
      final rect = Rect.fromCenter(center: c + Offset(-light.dx * r * 0.18, r * 0.98), width: r * 1.7, height: r * 0.34);
      canvas.drawOval(
        rect,
        Paint()
          ..shader = RadialGradient(
            colors: [const Color(0xFF5A3A2E).withValues(alpha: 0.22), const Color(0xFF5A3A2E).withValues(alpha: 0.0)],
          ).createShader(rect),
      );
    }
    MarbleArt.paint(canvas, c, r * 0.94, project, light: light, roll: roll);
  }

  @override
  bool shouldRepaint(covariant MarblePainter old) =>
      old.project != project || old.light != light || old.roll != roll || old.shadow != shadow;
}
