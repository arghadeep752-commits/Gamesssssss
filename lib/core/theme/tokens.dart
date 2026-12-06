import 'package:flutter/animation.dart';

/// Spacing on a 4dp grid.
abstract final class Space {
  static const double x1 = 4;
  static const double x2 = 8;
  static const double x3 = 12;
  static const double x4 = 16;
  static const double x5 = 20;
  static const double x6 = 24;
  static const double x7 = 28;
  static const double x8 = 32;
  static const double x10 = 40;
  static const double x12 = 48;

  /// Side margin for every screen.
  static const double page = 24;
}

abstract final class Radii {
  /// Buttons, fields, rows.
  static const double control = 10;

  /// Bottom sheets and dialogs.
  static const double sheet = 16;
}

abstract final class Sizes {
  static const double button = 48;
  static const double field = 52;
  static const double topBar = 56;
  static const double icon = 20;
  static const double tapTarget = 48;
}

/// One easing curve and a few durations for the whole app.
abstract final class Motion {
  static const Curve ease = Cubic(0.22, 1, 0.36, 1);
  static const Duration press = Duration(milliseconds: 140);
  static const Duration quick = Duration(milliseconds: 180);
  static const Duration theme = Duration(milliseconds: 240);
  static const Duration page = Duration(milliseconds: 300);
  static const Duration enter = Duration(milliseconds: 420);
  static const double rise = 8;
}
