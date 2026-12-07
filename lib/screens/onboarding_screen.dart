import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';

import '../core/quality.dart';
import '../core/tokens.dart';
import '../core/type.dart';
import '../core/util.dart';
import '../data/profile.dart';
import '../data/projects.dart';
import '../glass/lens.dart';
import '../marbles/marble_art.dart';
import '../marbles/marble_world.dart';
import '../widgets/buttons.dart';
import '../widgets/lens_route.dart';
import '../widgets/line_icons.dart';
import '../widgets/surfaces.dart';
import 'contact_sheet.dart';
import 'project_screen.dart';
import 'work_screen.dart';

enum Stage { intro, hello }

/// The opening, built after the reel: a headline on blush paper and a milky
/// glass dome at the bottom. Swipe the dome up and it tightens into a clear
/// lens carrying his name, bending it at the edges. Let go and the lens docks
/// above the name while every project pours out of it as a glass marble and
/// piles up against the top. Pull the lens back down to return.
class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

/// Values the text layers read each frame.
class _Copy extends ChangeNotifier {
  double intro = 1;
  double label = 1;
  double hello = 0;
  double reveal = 0;
  double buttons = 0;

  void update({
    required double intro,
    required double label,
    required double hello,
    required double reveal,
    required double buttons,
    bool notify = true,
  }) {
    if (intro == this.intro &&
        label == this.label &&
        hello == this.hello &&
        reveal == this.reveal &&
        buttons == this.buttons) {
      return;
    }
    this.intro = intro;
    this.label = label;
    this.hello = hello;
    this.reveal = reveal;
    this.buttons = buttons;
    if (notify) notifyListeners();
  }
}

class _OnboardingScreenState extends State<OnboardingScreen> with SingleTickerProviderStateMixin {
  final LensState _lens = LensState();
  final _Copy _copy = _Copy();
  final ValueNotifier<int> _pileTick = ValueNotifier<int>(0);
  late final Ticker _ticker = createTicker(_tick);
  Duration _last = Duration.zero;

  Size _size = Size.zero;
  EdgeInsets _padding = EdgeInsets.zero;
  double _dpr = 2;
  ui.Image? _texture;
  MarbleWorld? _world;

  // The lens: position, velocity and how firmly it's held (0..1).
  Offset _pos = Offset.zero;
  Offset _vel = Offset.zero;
  double _hold = 0;
  Stage _stage = Stage.intro;
  Stage _goal = Stage.intro;

  int? _lensPointer;
  Offset _finger = Offset.zero;
  Offset _fingerVel = Offset.zero;
  Duration _fingerTime = Duration.zero;
  Offset _downAt = Offset.zero;
  Duration _downTime = Duration.zero;
  Offset _grab = Offset.zero;
  double _grabRadius = 1;

  int? _pilePointer;
  Offset _pileDownAt = Offset.zero;
  Duration _pileDownTime = Duration.zero;
  Duration _pileTime = Duration.zero;
  Offset _pileFinger = Offset.zero;
  Marble? _candidate;

  double _helloClock = -1;
  bool _burstDone = false;
  bool _buttonsShown = false;
  double _nudgeClock = 1;

  double get _w => _size.width;
  double get _h => _size.height;
  Offset get _domeCenter => Offset(_w / 2, _h - _w * 0.096);
  double get _domeRadius => _w * 0.49;
  Offset get _dockCenter => Offset(_w / 2, _h * 0.40);
  double get _dockRadius => _w * 0.105;
  double _dragRadius(double t) => lerpD(_w * 0.36, _w * 0.27, t);
  Offset _rest(Stage s) => s == Stage.intro ? _domeCenter : _dockCenter;

  /// 0 with the lens resting as the dome, 1 docked above the name.
  double get _t => progress(_domeCenter.dy, _dockCenter.dy, _pos.dy);

  double get _nudge => _nudgeClock < 0.45 ? 14 * math.sin(math.pi * (_nudgeClock / 0.45)) : 0.0;

  double _radiusFor(double t, double hold) {
    final rest = lerpD(_domeRadius, _dockRadius, smooth(0.0, 1.0, t));
    return lerpD(rest, _dragRadius(t), hold);
  }

  @override
  void initState() {
    super.initState();
    LensProgram.load().then((_) {
      if (mounted) _lens.notify();
    });
    Quality.instance.addListener(_onQuality);
  }

  @override
  void dispose() {
    Quality.instance.removeListener(_onQuality);
    _ticker.dispose();
    _texture?.dispose();
    for (final m in _world?.marbles ?? const <Marble>[]) {
      m.image.dispose();
    }
    _lens.dispose();
    _copy.dispose();
    _pileTick.dispose();
    super.dispose();
  }

  void _onQuality() {
    _world?.iterations = Quality.instance.high ? 3 : 2;
    _lens.notify();
  }

  void _layout(Size size, EdgeInsets padding, double dpr) {
    if (size == _size && padding == _padding && dpr == _dpr) return;
    if (size.isEmpty) return;
    final first = _size == Size.zero;
    final sizeChanged = size != _size || dpr != _dpr;
    _size = size;
    _padding = padding;
    _dpr = dpr;
    if (sizeChanged) {
      _pos = _rest(_stage);
      _vel = Offset.zero;
      _texture?.dispose();
      _texture = buildLensTexture(
        radius: _dragRadius(0.5),
        span: 1.5,
        dpr: Quality.instance.imageScale(dpr),
        lead: 'Meet ',
        name: Profile.firstName,
      );
      _world?.bounds = size;
    }
    // Called from layout: set the values without notifying listeners; the
    // layers read them when they build and paint.
    _apply(notify: false);
    if (first) {
      SchedulerBinding.instance.addPostFrameCallback((_) {
        Future<void>.delayed(const Duration(milliseconds: 350), _prepareWorld);
      });
    }
  }

  /// Renders every marble once, while the reader is still on the headline.
  void _prepareWorld() {
    if (!mounted || _world != null || _size.isEmpty) return;
    final scale = Quality.instance.imageScale(_dpr);
    final unit = _w / 360;
    final marbles = <Marble>[
      for (final p in projects) _marble(p, unit * (11 + 21 * math.pow(p.weight, 1.5).toDouble()), scale),
    ];
    final world = MarbleWorld(marbles)
      ..bounds = _size
      ..iterations = Quality.instance.high ? 3 : 2;
    setState(() => _world = world);
    if (_stage == Stage.hello && !_burstDone) _startBurst();
  }

  Marble _marble(Project p, double radius, double scale) =>
      Marble(project: p, radius: radius, image: MarbleArt.render(p, radius, scale));

  void _startBurst() {
    final world = _world;
    if (world == null) {
      _prepareWorld();
      return;
    }
    _burstDone = true;
    if (MediaQuery.disableAnimationsOf(context)) {
      world.settleNow(_dockCenter);
      _pileTick.value++;
      return;
    }
    world.burst(_dockCenter);
    _wake();
  }

  void _wake() {
    if (!_ticker.isActive) {
      _last = Duration.zero;
      _ticker.start();
    }
  }

  void _tick(Duration elapsed) {
    final raw = _last == Duration.zero ? 1 / 60 : (elapsed - _last).inMicroseconds / 1e6;
    _last = elapsed;
    final dt = math.min(raw, 1 / 20);
    var busy = _stepLens(dt);
    final world = _world;
    if (world != null && !world.asleep) {
      if (world.update(dt)) busy = true;
      _pileTick.value++;
    }
    if (_helloClock >= 0 && _helloClock < 2) {
      _helloClock += dt;
      busy = true;
    }
    _apply();
    if (!busy) {
      _ticker.stop();
      _last = Duration.zero;
    }
  }

  bool _stepLens(double dt) {
    final down = _lensPointer != null;
    final goalHold = down ? 1.0 : 0.0;
    final tau = down ? 0.07 : 0.14;
    _hold += (goalHold - _hold) * (1 - math.exp(-dt / tau));
    if (!down && _hold < 0.002) _hold = 0;
    if (down && _hold > 0.998) _hold = 1;

    final radius = _radiusFor(_t, _hold);
    final target = down ? _finger + _grab * (radius / _grabRadius) : _rest(_goal);
    final k = down ? 520.0 : 210.0;
    final c = 2 * math.sqrt(k);
    var remaining = dt;
    while (remaining > 1e-6) {
      final h = math.min(remaining, 1 / 240);
      final acc = (target - _pos) * k - _vel * c;
      _vel += acc * h;
      _pos += _vel * h;
      remaining -= h;
    }

    if (_nudgeClock < 0.45) _nudgeClock += dt;

    // Arrive as soon as the glass is visibly in place, like the reel: the
    // name and the marbles come while the last few pixels settle.
    if (!down && _stage != _goal && (_pos - target).distance < 8 && _hold < 0.2) {
      _stage = _goal;
      _arrived();
    }
    final settled = !down && _hold == 0 && (_pos - target).distance < 0.25 && _vel.distance < 4;
    if (settled) {
      _pos = target;
      _vel = Offset.zero;
    }
    return !settled || _nudgeClock < 0.45;
  }

  void _arrived() {
    if (_stage == Stage.hello) {
      _helloClock = 0;
      HapticFeedback.lightImpact();
      if (!_burstDone) {
        Future<void>.delayed(const Duration(milliseconds: 90), () {
          if (mounted && _stage == Stage.hello && !_burstDone) _startBurst();
        });
      }
    } else {
      _helloClock = -1;
    }
    setState(() {});
  }

  void _release(Offset v) {
    final t = _t;
    final vy = v.dy;
    if (_stage == Stage.intro) {
      _goal = ((t > 0.36 && vy < 700) || vy < -900) ? Stage.hello : Stage.intro;
    } else {
      _goal = ((t < 0.62 && vy > -700) || vy > 900) ? Stage.intro : Stage.hello;
    }
    _vel = Offset(v.dx * 0.25, v.dy * 0.5);
    if (_goal == Stage.intro) _helloClock = -1;
  }

  void _apply({bool notify = true}) {
    if (_size.isEmpty) return;
    final t = _t;
    final hold = _hold;
    final speed = _vel.distance;
    final s = _lens;
    s.center = _pos + Offset(0, -_nudge);
    s.radius = _radiusFor(t, hold);
    s.frost = lerpD(lerpD(1.0, 0.03, smooth(0.0, 0.85, t)), 0.04, hold);
    s.refract = lerpD(lerpD(0.35, 0.9, t), 1.0, hold);
    s.disperse = lerpD(lerpD(0.0, 0.4, t), 1.0, hold);
    final motion = clamp01(speed / 2200);
    s.iri = math.max(motion * (0.35 + 0.65 * (1 - t)), hold * 0.12);
    s.content = hold * smooth(0.0, 0.14, t);
    s.stretch = speed > 1 ? _vel / speed * (clamp01(speed / 4000) * 0.10 * math.max(hold, 0.3)) : Offset.zero;
    s.shadow = lerpD(lerpD(0.05, 0.035, t), 0.09, hold);
    s.background = Palette.pageAt(clamp01(_pos.dy / _h));
    if (notify) s.notify();

    final reveal = _helloClock < 0 ? 0.0 : Motion.ease.transform(clamp01(_helloClock / 0.55));
    var buttonsIn = 1.0;
    if (!_buttonsShown) {
      buttonsIn = _helloClock < 0 ? 0.0 : Motion.ease.transform(clamp01((_helloClock - 0.22) / 0.45));
      if (buttonsIn >= 1.0) _buttonsShown = true;
    }
    _copy.update(
      intro: 1 - smooth(0.02, 0.20, t),
      label: (1 - hold) * (1 - smooth(0.0, 0.04, t)),
      hello: (1 - hold) * smooth(0.88, 1.0, t) * reveal,
      reveal: reveal,
      buttons: smooth(0.4, 0.85, t) * buttonsIn,
      notify: notify,
    );
  }

  // Touches: the lens if the finger lands on it, otherwise the marble pile.

  void _onDown(PointerDownEvent e) {
    final p = e.localPosition;
    if (_lensPointer == null && (p - _lens.center).distance <= _lens.radius + 14) {
      _lensPointer = e.pointer;
      _finger = p;
      _fingerVel = Offset.zero;
      _fingerTime = e.timeStamp;
      _downAt = p;
      _downTime = e.timeStamp;
      _grab = _pos - p;
      _grabRadius = math.max(_lens.radius, 1);
      HapticFeedback.selectionClick();
      _wake();
      return;
    }
    final world = _world;
    if (_pilePointer == null && world != null && world.started) {
      _pilePointer = e.pointer;
      _pileDownAt = p;
      _pileDownTime = e.timeStamp;
      _pileTime = e.timeStamp;
      _pileFinger = p;
      _candidate = world.hit(p);
    }
  }

  void _onMove(PointerMoveEvent e) {
    final p = e.localPosition;
    if (e.pointer == _lensPointer) {
      final dt = (e.timeStamp - _fingerTime).inMicroseconds / 1e6;
      if (dt > 0.0005) _fingerVel = Offset.lerp(_fingerVel, (p - _finger) / dt, 0.4)!;
      _finger = p;
      _fingerTime = e.timeStamp;
      _wake();
    } else if (e.pointer == _pilePointer) {
      final world = _world;
      if (world == null) return;
      if ((p - _pileDownAt).distance > 8) {
        _candidate = null;
        final dt = (e.timeStamp - _pileTime).inMicroseconds / 1e6;
        if (dt > 0.0005) {
          world.fingerVelocity = Offset.lerp(world.fingerVelocity, (p - _pileFinger) / dt, 0.4)!;
        }
        world.finger = p;
        world.wake();
        _wake();
      }
      _pileFinger = p;
      _pileTime = e.timeStamp;
    }
  }

  void _onUp(PointerEvent e, {bool cancelled = false}) {
    if (e.pointer == _lensPointer) {
      _lensPointer = null;
      final moved = (e.localPosition - _downAt).distance;
      final quick = e.timeStamp - _downTime < const Duration(milliseconds: 260);
      if (!cancelled && moved < 10 && quick) {
        // A tap: hint at the gesture with a small lift.
        _goal = _stage;
        _nudgeClock = 0;
      } else {
        _release(_fingerVel);
      }
      _wake();
    } else if (e.pointer == _pilePointer) {
      _pilePointer = null;
      final world = _world;
      if (world != null) {
        world.finger = null;
        world.fingerVelocity = Offset.zero;
      }
      final m = _candidate;
      _candidate = null;
      final quick = e.timeStamp - _pileDownTime < const Duration(milliseconds: 320);
      if (!cancelled && m != null && quick) _openProject(m);
      _wake();
    }
  }

  void _openProject(Marble m) {
    HapticFeedback.selectionClick();
    Navigator.of(context).push(
      LensRoute<void>(
        origin: m.pos,
        startRadius: m.radius,
        builder: (_) => ProjectScreen(project: m.project),
      ),
    );
  }

  void _openWork() {
    Navigator.of(context).push(
      LensRoute<void>(origin: _dockCenter, startRadius: _dockRadius, builder: (_) => const WorkScreen()),
    );
  }

  void _openContact() => showContactSheet(context);

  @override
  Widget build(BuildContext context) {
    final mq = MediaQuery.of(context);
    return PopScope<Object?>(
      canPop: _stage == Stage.intro && _goal == Stage.intro,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        setState(() {
          _goal = Stage.intro;
          _helloClock = -1;
        });
        _wake();
      },
      child: ColoredBox(
        color: Palette.page,
        child: LayoutBuilder(
          builder: (context, constraints) {
            _layout(constraints.biggest, mq.padding, mq.devicePixelRatio);
            final labelBottom = math.max(_padding.bottom, 12.0) + 44;
            return Stack(
              fit: StackFit.expand,
              children: [
                const PageBackground(),
                Listener(
                  behavior: HitTestBehavior.opaque,
                  onPointerDown: _onDown,
                  onPointerMove: _onMove,
                  onPointerUp: (e) => _onUp(e),
                  onPointerCancel: (e) => _onUp(e, cancelled: true),
                  child: const SizedBox.expand(),
                ),
                IgnorePointer(child: _IntroCopy(copy: _copy, centerY: _h * 0.47)),
                IgnorePointer(child: _HelloCopy(copy: _copy, top: _dockCenter.dy + _dockRadius + 28)),
                IgnorePointer(
                  child: RepaintBoundary(
                    child: CustomPaint(
                      painter: LensPainter(state: _lens, texture: _texture, dpr: _dpr),
                      child: const SizedBox.expand(),
                    ),
                  ),
                ),
                IgnorePointer(child: _DomeLabel(copy: _copy, bottom: labelBottom)),
                IgnorePointer(
                  child: RepaintBoundary(
                    child: CustomPaint(
                      painter: MarbleFieldPainter(world: _world, repaint: _pileTick),
                      child: const SizedBox.expand(),
                    ),
                  ),
                ),
                _HelloActions(
                  copy: _copy,
                  bottom: _padding.bottom + 20,
                  onContact: _openContact,
                  onWork: _openWork,
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _IntroCopy extends StatelessWidget {
  const _IntroCopy({required this.copy, required this.centerY});

  final _Copy copy;
  final double centerY;

  @override
  Widget build(BuildContext context) {
    final headline = '${spelled(projects.length)} projects,\nmade from one phone';
    return AnimatedBuilder(
      animation: copy,
      builder: (context, _) {
        final o = copy.intro;
        if (o <= 0.002) return const SizedBox.shrink();
        return Align(
          alignment: Alignment.topCenter,
          child: Padding(
            padding: EdgeInsets.only(top: math.max(0.0, centerY - 36)),
            child: Text(
              headline,
              textAlign: TextAlign.center,
              style: TextStyles.display(30, color: Palette.text.withValues(alpha: o)).copyWith(height: 1.12),
            ),
          ),
        );
      },
    );
  }
}

class _HelloCopy extends StatelessWidget {
  const _HelloCopy({required this.copy, required this.top});

  final _Copy copy;
  final double top;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: copy,
      builder: (context, _) {
        final o = copy.hello;
        if (o <= 0.002) return const SizedBox.shrink();
        final r = copy.reveal;
        Widget content = Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text.rich(
              TextSpan(
                children: const [
                  TextSpan(text: 'Meet '),
                  TextSpan(text: Profile.firstName, style: TextStyle(fontStyle: FontStyle.italic)),
                ],
                style: TextStyles.display(40, color: Palette.text.withValues(alpha: o)),
              ),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 12),
            Text(
              Profile.tagline,
              textAlign: TextAlign.center,
              style: TextStyles.subhead.copyWith(color: Palette.text2.withValues(alpha: o * clamp01(r * 1.4 - 0.2))),
            ),
          ],
        );
        if (Quality.instance.high && r < 0.99) {
          final sigma = (1 - r) * 8;
          content = ImageFiltered(imageFilter: ui.ImageFilter.blur(sigmaX: sigma, sigmaY: sigma), child: content);
        }
        return Align(
          alignment: Alignment.topCenter,
          child: Padding(
            padding: EdgeInsets.only(top: top),
            child: Transform.translate(offset: Offset(0, (1 - r) * 10), child: content),
          ),
        );
      },
    );
  }
}

class _DomeLabel extends StatelessWidget {
  const _DomeLabel({required this.copy, required this.bottom});

  final _Copy copy;
  final double bottom;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: copy,
      builder: (context, _) {
        final o = copy.label;
        if (o <= 0.002) return const SizedBox.shrink();
        return Align(
          alignment: Alignment.bottomCenter,
          child: Padding(
            padding: EdgeInsets.only(bottom: bottom),
            child: Text(
              'Swipe up to enter',
              style: TextStyles.caption.copyWith(fontSize: 12, letterSpacing: 0.24, color: Palette.text3.withValues(alpha: o)),
            ),
          ),
        );
      },
    );
  }
}

class _HelloActions extends StatelessWidget {
  const _HelloActions({required this.copy, required this.bottom, required this.onContact, required this.onWork});

  final _Copy copy;
  final double bottom;
  final VoidCallback onContact;
  final VoidCallback onWork;

  @override
  Widget build(BuildContext context) {
    final actions = Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SecondaryButton(label: 'Get in touch', icon: LineIcon.mail, onTap: onContact),
        const SizedBox(height: 12),
        PrimaryButton(label: 'See the work', icon: LineIcon.arrowRight, onTap: onWork),
      ],
    );
    return Align(
      alignment: Alignment.bottomCenter,
      child: Padding(
        padding: EdgeInsets.fromLTRB(Space.edge, 0, Space.edge, bottom),
        child: AnimatedBuilder(
          animation: copy,
          child: actions,
          builder: (context, child) {
            final o = copy.buttons;
            if (o <= 0.002) return const SizedBox.shrink();
            return IgnorePointer(
              ignoring: o < 0.6,
              child: Opacity(
                opacity: o,
                child: Transform.translate(offset: Offset(0, (1 - o) * 14), child: child),
              ),
            );
          },
        ),
      ),
    );
  }
}
