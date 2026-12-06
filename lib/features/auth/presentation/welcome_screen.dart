import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/naro_colors.dart';
import '../../../core/theme/naro_text.dart';
import '../../../core/theme/tokens.dart';
import '../../../ui/auth_scaffold.dart';
import '../../../ui/naro_button.dart';
import '../../../ui/naro_mark.dart';
import '../../../ui/time_ring.dart';

/// First screen for people who aren't signed in. One photograph carries the
/// screen; everything under it stays quiet.
class WelcomeScreen extends StatefulWidget {
  const WelcomeScreen({super.key});

  static const photo = 'assets/images/welcome.webp';

  @override
  State<WelcomeScreen> createState() => _WelcomeScreenState();
}

class _WelcomeScreenState extends State<WelcomeScreen> with SingleTickerProviderStateMixin {
  late final AnimationController _entrance = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 640),
  );

  // Headline, subhead, then the buttons, 70ms apart.
  late final List<CurvedAnimation> _steps = List.generate(3, (i) {
    final start = i * 0.11;
    return CurvedAnimation(parent: _entrance, curve: Interval(start, start + 0.66, curve: Motion.ease));
  });

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_entrance.status == AnimationStatus.dismissed) {
      if (MediaQuery.disableAnimationsOf(context)) {
        _entrance.value = 1;
      } else {
        _entrance.forward();
      }
    }
  }

  @override
  void dispose() {
    for (final step in _steps) {
      step.dispose();
    }
    _entrance.dispose();
    super.dispose();
  }

  Widget _rise(int index, Widget child) {
    final animation = _steps[index];
    return FadeTransition(
      opacity: animation,
      child: AnimatedBuilder(
        animation: animation,
        builder: (context, child) => Transform.translate(
          offset: Offset(0, (1 - animation.value) * Motion.rise),
          child: child,
        ),
        child: child,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final insets = MediaQuery.paddingOf(context);

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: naroSystemBars(Theme.of(context).brightness),
      child: Scaffold(
        backgroundColor: c.background,
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(child: _WelcomePhoto(topInset: insets.top)),
            Padding(
              padding: EdgeInsets.fromLTRB(Space.page, Space.x7, Space.page, Space.x4 + insets.bottom),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _rise(
                    0,
                    Semantics(
                      header: true,
                      child: Text('See what your people saw today', style: t.display),
                    ),
                  ),
                  const SizedBox(height: Space.x3),
                  _rise(
                    1,
                    Text(
                      'Photos, 24-hour stories and Nano videos from the people you follow',
                      style: t.bodySecondary,
                    ),
                  ),
                  const SizedBox(height: Space.x8),
                  _rise(
                    2,
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        NaroButton(label: 'Create account', onPressed: () => context.push('/signup')),
                        const SizedBox(height: Space.x3),
                        NaroButton(
                          label: 'Log in',
                          kind: NaroButtonKind.secondary,
                          onPressed: () => context.push('/login'),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _WelcomePhoto extends StatelessWidget {
  const _WelcomePhoto({required this.topInset});

  final double topInset;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final mark = Positioned(top: topInset + Space.x4, left: Space.page, child: const NaroMark(color: Colors.white));

    return Image.asset(
      WelcomeScreen.photo,
      fit: BoxFit.cover,
      alignment: const Alignment(0, 0.2),
      filterQuality: FilterQuality.medium,
      semanticLabel: 'Two friends walking through a band of morning light under a railway bridge',
      frameBuilder: (context, child, frame, wasSynchronouslyLoaded) {
        final ready = wasSynchronouslyLoaded || frame != null;
        return AnnotatedRegion<SystemUiOverlayStyle>(
          // Light status bar icons over the photograph.
          value: naroSystemBars(Brightness.dark),
          child: ColoredBox(
            color: const Color(0xFF080808),
            child: Stack(
              fit: StackFit.expand,
              children: [
                AnimatedOpacity(
                  opacity: ready ? 1 : 0,
                  duration: Motion.enter,
                  curve: Motion.ease,
                  child: child,
                ),
                const _Scrims(),
                mark,
                const Positioned(left: Space.page, bottom: Space.x5, child: _StoryCaption()),
              ],
            ),
          ),
        );
      },
      // Until the photograph is added the slot is a plain surface, so nothing
      // unfinished can ship by accident.
      errorBuilder: (context, error, stackTrace) => ColoredBox(
        color: c.surface,
        child: Stack(
          children: [
            Positioned(top: topInset + Space.x4, left: Space.page, child: const NaroMark()),
          ],
        ),
      ),
    );
  }
}

/// Neutral shading so the logo and caption read on any photograph.
class _Scrims extends StatelessWidget {
  const _Scrims();

  @override
  Widget build(BuildContext context) {
    return const Stack(
      fit: StackFit.expand,
      children: [
        Positioned(
          top: 0,
          left: 0,
          right: 0,
          height: 160,
          child: DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [Color(0x8C000000), Color(0x00000000)],
              ),
            ),
          ),
        ),
        Positioned(
          left: 0,
          right: 0,
          bottom: 0,
          height: 148,
          child: DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [Color(0x00000000), Color(0x99000000)],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// The photograph shown as a story on NARO: the 24-hour ring around the
/// poster's picture says how long it has left.
class _StoryCaption extends StatelessWidget {
  const _StoryCaption();

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    return Semantics(
      label: 'Story by mira.sen, 20 hours left',
      excludeSemantics: true,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          SizedBox.square(
            dimension: 36,
            child: Stack(
              alignment: Alignment.center,
              children: [
                const TimeRing(remaining: 20 / 24, color: Colors.white, size: 36, strokeWidth: 2),
                Container(
                  width: 28,
                  height: 28,
                  alignment: Alignment.center,
                  decoration: const BoxDecoration(color: Color(0xFF1C1C1C), shape: BoxShape.circle),
                  child: Text('M', style: t.label.copyWith(color: Colors.white)),
                ),
              ],
            ),
          ),
          const SizedBox(width: 10),
          Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('mira.sen', style: t.label.copyWith(color: Colors.white, fontSize: 14, height: 18 / 14)),
              Text('20h left', style: t.meta.copyWith(color: Colors.white.withValues(alpha: 0.72))),
            ],
          ),
        ],
      ),
    );
  }
}
