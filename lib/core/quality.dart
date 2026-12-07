import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/scheduler.dart';

enum Tier { low, high }

/// Picks how much visual work the phone can take, and keeps checking.
///
/// It starts from the screen: phones with an HD-class panel at 60 Hz (like
/// the Galaxy A21s) start on [Tier.low]; 1080p and higher-refresh phones start
/// on [Tier.high]. Then it watches real frame timings while things move and
/// drops to [Tier.low] if the raster thread can't keep up, so a strong phone
/// keeps every effect and a weak one stays smooth.
class Quality extends ChangeNotifier {
  Quality._();

  static final Quality instance = Quality._();

  Tier _tier = Tier.high;
  bool _decided = false;
  bool _watching = false;
  final List<int> _raster = <int>[];

  Tier get tier => _tier;
  bool get high => _tier == Tier.high;
  bool get low => _tier == Tier.low;

  /// Device-pixel cap for offscreen images (marbles, lens texture).
  double imageScale(double dpr) => high ? (dpr > 3.0 ? 3.0 : dpr) : (dpr > 2.0 ? 2.0 : dpr);

  void decide(ui.FlutterView view) {
    if (_decided) return;
    _decided = true;
    final shortest = view.physicalSize.shortestSide;
    double rate = 60;
    try {
      rate = view.display.refreshRate;
    } catch (_) {
      // Some embedders don't report a display; assume 60 Hz.
    }
    _tier = (shortest > 0 && shortest < 900 && rate < 75) ? Tier.low : Tier.high;
    _watch();
  }

  /// Lets tests and the reduced-motion setting pin a tier.
  void force(Tier tier) {
    _decided = true;
    if (_tier != tier) {
      _tier = tier;
      notifyListeners();
    }
  }

  void _watch() {
    if (_watching) return;
    _watching = true;
    SchedulerBinding.instance.addTimingsCallback(_onTimings);
  }

  void _onTimings(List<ui.FrameTiming> timings) {
    for (final t in timings) {
      _raster.add(t.rasterDuration.inMicroseconds);
    }
    if (_raster.length < 120) return;
    SchedulerBinding.instance.removeTimingsCallback(_onTimings);
    _watching = false;
    final sorted = List<int>.of(_raster)..sort();
    final index = (sorted.length * 0.9).floor();
    final p90 = sorted[index >= sorted.length ? sorted.length - 1 : index];
    _raster.clear();
    // Over ~14 ms of raster work on one frame in ten means dropped frames on a
    // 60 Hz screen. Step down once; never step back up mid-session.
    if (_tier == Tier.high && p90 > 14000) {
      _tier = Tier.low;
      notifyListeners();
    }
  }
}
