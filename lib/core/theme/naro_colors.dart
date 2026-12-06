import 'package:flutter/material.dart';

/// NARO's colour roles. The surfaces stay pure black and white; content
/// (photos and videos) carries the colour.
@immutable
class NaroColors extends ThemeExtension<NaroColors> {
  const NaroColors({
    required this.background,
    required this.surface,
    required this.hairline,
    required this.textPrimary,
    required this.textSecondary,
    required this.textMuted,
    required this.ink,
    required this.onInk,
    required this.error,
  });

  /// Page background.
  final Color background;

  /// Fields, secondary buttons and other raised areas.
  final Color surface;

  /// Borders and dividers.
  final Color hairline;

  /// Headlines and body text.
  final Color textPrimary;

  /// Supporting text that still has to be read: subtitles, helper text.
  final Color textSecondary;

  /// Placeholders, counters and meta only.
  final Color textMuted;

  /// The one accent: primary buttons, focus, selection.
  final Color ink;

  /// Text and icons on [ink].
  final Color onInk;

  /// Errors only.
  final Color error;

  static const light = NaroColors(
    background: Color(0xFFFFFFFF),
    surface: Color(0xFFF7F7F7),
    hairline: Color(0xFFEAEAEA),
    textPrimary: Color(0xFF111111),
    textSecondary: Color(0xFF595959),
    textMuted: Color(0xFF777777),
    ink: Color(0xFF111111),
    onInk: Color(0xFFFFFFFF),
    error: Color(0xFFC9302C),
  );

  static const dark = NaroColors(
    background: Color(0xFF080808),
    surface: Color(0xFF151515),
    hairline: Color(0xFF292929),
    textPrimary: Color(0xFFFFFFFF),
    textSecondary: Color(0xFFA0A0A0),
    textMuted: Color(0xFF7A7A7A),
    ink: Color(0xFFFFFFFF),
    onInk: Color(0xFF080808),
    error: Color(0xFFF2555A),
  );

  @override
  NaroColors copyWith({
    Color? background,
    Color? surface,
    Color? hairline,
    Color? textPrimary,
    Color? textSecondary,
    Color? textMuted,
    Color? ink,
    Color? onInk,
    Color? error,
  }) {
    return NaroColors(
      background: background ?? this.background,
      surface: surface ?? this.surface,
      hairline: hairline ?? this.hairline,
      textPrimary: textPrimary ?? this.textPrimary,
      textSecondary: textSecondary ?? this.textSecondary,
      textMuted: textMuted ?? this.textMuted,
      ink: ink ?? this.ink,
      onInk: onInk ?? this.onInk,
      error: error ?? this.error,
    );
  }

  @override
  NaroColors lerp(ThemeExtension<NaroColors>? other, double t) {
    if (other is! NaroColors) return this;
    return NaroColors(
      background: Color.lerp(background, other.background, t)!,
      surface: Color.lerp(surface, other.surface, t)!,
      hairline: Color.lerp(hairline, other.hairline, t)!,
      textPrimary: Color.lerp(textPrimary, other.textPrimary, t)!,
      textSecondary: Color.lerp(textSecondary, other.textSecondary, t)!,
      textMuted: Color.lerp(textMuted, other.textMuted, t)!,
      ink: Color.lerp(ink, other.ink, t)!,
      onInk: Color.lerp(onInk, other.onInk, t)!,
      error: Color.lerp(error, other.error, t)!,
    );
  }
}

extension NaroColorsX on BuildContext {
  NaroColors get naro => Theme.of(this).extension<NaroColors>() ?? NaroColors.light;
}
