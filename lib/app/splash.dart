import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/theme/naro_colors.dart';
import '../core/theme/naro_text.dart';
import '../core/theme/theme_mode_controller.dart';
import '../core/theme/tokens.dart';
import '../ui/auth_scaffold.dart';
import '../ui/time_ring.dart';
import 'app.dart';

/// Starts the app behind the splash and lifts the splash away once both the
/// logo animation and the start-up work are done.
class NaroRoot extends StatefulWidget {
  const NaroRoot({super.key, required this.boot});

  /// Loads settings and connects to Supabase.
  final Future<SharedPreferences> boot;

  @override
  State<NaroRoot> createState() => _NaroRootState();
}

class _NaroRootState extends State<NaroRoot> {
  SharedPreferences? _prefs;
  bool _failed = false;
  bool _splash = true;

  @override
  void initState() {
    super.initState();
    widget.boot.then(
      (prefs) {
        if (mounted) setState(() => _prefs = prefs);
      },
      onError: (Object _) {
        if (mounted) setState(() => _failed = true);
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final prefs = _prefs;
    return Directionality(
      textDirection: TextDirection.ltr,
      child: Stack(
        fit: StackFit.expand,
        children: [
          if (prefs != null)
            ProviderScope(
              key: const ValueKey('app'),
              overrides: [sharedPreferencesProvider.overrideWithValue(prefs)],
              child: const NaroApp(),
            ),
          if (_splash)
            SplashView(
              key: const ValueKey('splash'),
              ready: prefs != null,
              failed: _failed,
              onDone: () => setState(() => _splash = false),
            ),
        ],
      ),
    );
  }
}

/// The logo comes alive: the 24-hour ring closes, swings through a little
/// depth as it shrinks into place, the wordmark rises beside it, and four
/// hours tick away to leave the logo as it appears everywhere else. The first
/// frame matches Android's own splash exactly, so the hand-over is invisible.
class SplashView extends StatefulWidget {
  const SplashView({super.key, required this.ready, required this.failed, required this.onDone});

  final bool ready;
  final bool failed;
  final VoidCallback onDone;

  /// The ring as Android's splash draws it, in dp.
  static const double systemRingSize = 104;

  @override
  State<SplashView> createState() => _SplashViewState();
}

class _SplashViewState extends State<SplashView> with TickerProviderStateMixin {
  late final AnimationController _intro = AnimationController(vsync: this, duration: const Duration(milliseconds: 1400));
  late final AnimationController _exit = AnimationController(vsync: this, duration: const Duration(milliseconds: 320));

  @override
  void initState() {
    super.initState();
    _intro.addStatusListener((status) {
      if (status == AnimationStatus.completed) _maybeExit();
    });
    _exit.addStatusListener((status) {
      if (status == AnimationStatus.completed) widget.onDone();
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final still = WidgetsBinding.instance.platformDispatcher.accessibilityFeatures.disableAnimations;
      if (still) {
        _intro.value = 1;
        _maybeExit();
      } else {
        _intro.forward();
      }
    });
  }

  @override
  void didUpdateWidget(SplashView old) {
    super.didUpdateWidget(old);
    if (widget.ready && !old.ready) _maybeExit();
  }

  void _maybeExit() {
    if (widget.ready && _intro.isCompleted && !_exit.isAnimating && !_exit.isCompleted) _exit.forward();
  }

  @override
  void dispose() {
    _intro.dispose();
    _exit.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final dark = WidgetsBinding.instance.platformDispatcher.platformBrightness == Brightness.dark;
    final c = dark ? NaroColors.dark : NaroColors.light;
    final text = NaroText(c);
    final wordStyle = text.wordmark.copyWith(fontSize: 40, letterSpacing: 4, height: 1);
    final measure = TextPainter(text: TextSpan(text: 'NARO', style: wordStyle), textDirection: TextDirection.ltr)..layout();
    final wordWidth = measure.width;
    measure.dispose();

    const big = SplashView.systemRingSize;
    const small = 56.0;
    const gap = 20.0;
    final lockup = small + gap + wordWidth;

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: naroSystemBars(dark ? Brightness.dark : Brightness.light),
      child: AnimatedBuilder(
        animation: Listenable.merge([_intro, _exit]),
        builder: (context, _) {
          final t = _intro.value;
          double phase(double begin, double end) => Motion.ease.transform(((t - begin) / (end - begin)).clamp(0.0, 1.0));
          final close = phase(0.0, 0.34);
          final move = phase(0.28, 0.72);
          final rise = phase(0.52, 0.9);
          final tick = phase(0.74, 1.0);
          final exit = Motion.ease.transform(_exit.value);

          final remaining = 5 / 6 + close / 6 - tick / 6;
          final size = big + (small - big) * move;
          final ringX = (-lockup / 2 + small / 2) * move;
          final swing = math.sin(move * math.pi) * 0.45;
          final wordX = -lockup / 2 + small + gap + wordWidth / 2;

          return IgnorePointer(
            ignoring: exit > 0,
            child: Opacity(
              opacity: 1 - exit,
              child: ColoredBox(
                color: c.background,
                child: Transform.scale(
                  scale: 1 + 0.06 * exit,
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      Align(
                        child: Transform.translate(
                          offset: Offset(ringX, 0),
                          child: Transform(
                            alignment: Alignment.center,
                            transform: Matrix4.identity()
                              ..setEntry(3, 2, 0.002)
                              ..rotateX(swing)
                              ..rotateY(-swing * 0.6),
                            child: TimeRing(
                              remaining: remaining,
                              color: c.textPrimary,
                              size: size,
                              strokeWidth: size * 0.22,
                            ),
                          ),
                        ),
                      ),
                      Align(
                        child: Transform.translate(
                          offset: Offset(wordX, 12 * (1 - rise)),
                          child: Opacity(opacity: rise, child: Text('NARO', style: wordStyle)),
                        ),
                      ),
                      if (widget.failed)
                        Positioned(
                          left: Space.page,
                          right: Space.page,
                          bottom: Space.x12 * 2,
                          child: Text(
                            "NARO couldn't start. Close the app and open it again.",
                            textAlign: TextAlign.center,
                            style: text.bodySecondary,
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}
