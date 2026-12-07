import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';

import '../core/tokens.dart';
import '../core/type.dart';
import '../core/util.dart';
import '../data/projects.dart';
import '../marbles/marble_world.dart';
import '../widgets/buttons.dart';
import '../widgets/lens_route.dart';
import '../widgets/line_icons.dart';
import '../widgets/surfaces.dart';

/// One project: its marble large enough to turn with a finger, what it is,
/// what it's built with and what's in it.
class ProjectScreen extends StatelessWidget {
  const ProjectScreen({super.key, required this.project});

  final Project project;

  @override
  Widget build(BuildContext context) {
    final p = project;
    final pad = MediaQuery.paddingOf(context);
    final index = projects.indexOf(p);
    final next = projects[(index + 1) % projects.length];
    String two(int n) => n.toString().padLeft(2, '0');
    return Material(
      type: MaterialType.transparency,
      child: Stack(
        children: [
          const PageBackground(),
          CustomScrollView(
            physics: const BouncingScrollPhysics(parent: AlwaysScrollableScrollPhysics()),
            slivers: [
              SliverToBoxAdapter(child: SizedBox(height: pad.top + 4)),
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: Row(
                    children: [
                      IconAction(icon: LineIcon.arrowLeft, label: 'Back', onTap: () => Navigator.of(context).maybePop()),
                      const Spacer(),
                      Padding(
                        padding: const EdgeInsets.only(right: 12),
                        child: Text('${two(index + 1)} / ${two(projects.length)}', style: TextStyles.meta),
                      ),
                    ],
                  ),
                ),
              ),
              SliverToBoxAdapter(
                child: SizedBox(
                  height: 300,
                  child: Center(child: _TurnableMarble(project: p)),
                ),
              ),
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: Space.edge),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${p.kind.label} · ${p.year}', style: TextStyles.meta),
                      const SizedBox(height: 8),
                      Text(p.title, style: TextStyles.pageTitle),
                      if (p.subtitle != null) ...[
                        const SizedBox(height: 8),
                        Text(p.subtitle!, style: TextStyles.caption.copyWith(color: Palette.text3)),
                      ],
                      const SizedBox(height: 16),
                      Text(p.summary, style: TextStyles.subhead),
                      const SizedBox(height: 16),
                      Text(p.details, style: TextStyles.body),
                      const SizedBox(height: 32),
                      _Facts(project: p),
                      const SizedBox(height: 40),
                      const Text("What's in it", style: TextStyles.sectionTitle),
                      const SizedBox(height: 12),
                      for (final h in p.highlights) _Highlight(text: h),
                      const SizedBox(height: 40),
                      _NextCard(project: next),
                      SizedBox(height: pad.bottom + 32),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// The big marble. Drag across it and it turns: the mark slides over the
/// surface and the highlight stays with the light. Let go and it settles.
class _TurnableMarble extends StatefulWidget {
  const _TurnableMarble({required this.project});

  final Project project;

  @override
  State<_TurnableMarble> createState() => _TurnableMarbleState();
}

class _TurnableMarbleState extends State<_TurnableMarble> with SingleTickerProviderStateMixin {
  late final Ticker _ticker = createTicker(_tick);
  Duration _last = Duration.zero;
  Offset _roll = Offset.zero;
  Offset _vel = Offset.zero;
  Offset? _drag;
  int? _pointer;

  @override
  void dispose() {
    _ticker.dispose();
    super.dispose();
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
    final target = _drag ?? Offset.zero;
    const k = 140.0;
    final c = 2 * math.sqrt(k) * 0.9;
    var remaining = dt;
    while (remaining > 1e-6) {
      final h = math.min(remaining, 1 / 240);
      _vel += ((target - _roll) * k - _vel * c) * h;
      _roll += _vel * h;
      remaining -= h;
    }
    if (_drag == null && _roll.distance < 0.002 && _vel.distance < 0.01) {
      _roll = Offset.zero;
      _vel = Offset.zero;
      _ticker.stop();
      _last = Duration.zero;
    }
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    const size = 220.0;
    final light = Offset(-0.38 - _roll.dx * 0.12, -0.48 - _roll.dy * 0.12);
    return Listener(
      onPointerDown: (e) {
        if (_pointer != null) return;
        _pointer = e.pointer;
        _drag = _roll;
        _start();
      },
      onPointerMove: (e) {
        if (e.pointer != _pointer) return;
        final d = _drag ?? Offset.zero;
        _drag = Offset(clampD(d.dx + e.delta.dx / 110, -1, 1), clampD(d.dy + e.delta.dy / 110, -1, 1));
        _start();
      },
      onPointerUp: (e) {
        if (e.pointer != _pointer) return;
        _pointer = null;
        _drag = null;
        _start();
      },
      onPointerCancel: (e) {
        if (e.pointer != _pointer) return;
        _pointer = null;
        _drag = null;
        _start();
      },
      child: SizedBox.square(
        key: const ValueKey('turnable-marble'),
        dimension: size,
        child: Hero(
          tag: 'marble-${widget.project.id}',
          child: CustomPaint(painter: MarblePainter(project: widget.project, light: light, roll: _roll)),
        ),
      ),
    );
  }
}

class _Facts extends StatelessWidget {
  const _Facts({required this.project});

  final Project project;

  @override
  Widget build(BuildContext context) {
    final p = project;
    final rows = <(String, String, bool)>[
      ('Built with', p.stack.join(', '), false),
      ('Platform', p.platform, false),
      ('Status', p.status, false),
      if (p.branch != null) ('Branch', p.branch!, true),
    ];
    return Container(
      decoration: BoxDecoration(
        color: const Color(0x8CFFFFFF),
        borderRadius: BorderRadius.circular(Radii.card),
        border: Border.all(color: Palette.hairline),
      ),
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Column(
        children: [
          for (var i = 0; i < rows.length; i++) ...[
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 14),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SizedBox(
                    width: 92,
                    child: Text(rows[i].$1, style: TextStyles.caption.copyWith(color: Palette.text3)),
                  ),
                  Expanded(
                    child: Text(
                      rows[i].$2,
                      textAlign: TextAlign.right,
                      style: rows[i].$3
                          ? TextStyles.meta.copyWith(color: Palette.text, fontSize: 13)
                          : TextStyles.label,
                    ),
                  ),
                ],
              ),
            ),
            if (i < rows.length - 1) const Hairline(),
          ],
        ],
      ),
    );
  }
}

class _Highlight extends StatelessWidget {
  const _Highlight({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Container(
              width: 6,
              height: 6,
              decoration: const BoxDecoration(color: Palette.text3, shape: BoxShape.circle),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(child: Text(text, style: TextStyles.body.copyWith(color: Palette.text))),
        ],
      ),
    );
  }
}

class _NextCard extends StatelessWidget {
  const _NextCard({required this.project});

  final Project project;

  @override
  Widget build(BuildContext context) {
    return Builder(
      builder: (context) => Pressable(
        label: 'Next project, ${project.title}',
        scale: 0.985,
        onTap: () {
          final box = context.findRenderObject();
          var origin = MediaQuery.sizeOf(context).center(Offset.zero);
          if (box is RenderBox && box.hasSize) origin = box.localToGlobal(box.size.centerLeft(const Offset(38, 0)));
          Navigator.of(context).pushReplacement(
            LensRoute<void>(origin: origin, startRadius: 22, builder: (_) => ProjectScreen(project: project)),
          );
        },
        child: Container(
          height: 76,
          padding: const EdgeInsets.symmetric(horizontal: 16),
          decoration: BoxDecoration(
            color: Palette.card,
            borderRadius: BorderRadius.circular(Radii.card),
            border: Border.all(color: Palette.hairline),
          ),
          child: Row(
            children: [
              SizedBox.square(
                dimension: 44,
                child: CustomPaint(painter: MarblePainter(project: project, shadow: false)),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Next', style: TextStyles.meta),
                    const SizedBox(height: 2),
                    Text(project.title, style: TextStyles.bodyStrong, maxLines: 1, overflow: TextOverflow.ellipsis),
                  ],
                ),
              ),
              const LineIconView(LineIcon.arrowRight, size: 18, color: Palette.text2),
            ],
          ),
        ),
      ),
    );
  }
}
