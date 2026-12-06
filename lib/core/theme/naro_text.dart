import 'package:flutter/widgets.dart';

import 'naro_colors.dart';

/// The type scale. Instrument Sans for the interface, Instrument Serif for the
/// one large headline on the welcome screen. Hierarchy comes from size and
/// colour; weights stay between 400 and 600.
@immutable
class NaroText {
  const NaroText(this.c);

  factory NaroText.of(BuildContext context) => NaroText(context.naro);

  static const sans = 'InstrumentSans';
  static const serif = 'InstrumentSerif';
  static const _tabular = [FontFeature.tabularFigures()];

  final NaroColors c;

  TextStyle get display => TextStyle(
        fontFamily: serif,
        fontSize: 40,
        height: 44 / 40,
        letterSpacing: -0.4,
        fontWeight: FontWeight.w400,
        color: c.textPrimary,
      );

  /// Big serif titles at the top of a screen, like Explore or a profile name.
  TextStyle get screenTitle => TextStyle(
        fontFamily: serif,
        fontSize: 34,
        height: 38 / 34,
        letterSpacing: -0.3,
        fontWeight: FontWeight.w400,
        color: c.textPrimary,
      );

  /// Serif titles in top bars and sheets.
  TextStyle get serifHeading => TextStyle(
        fontFamily: serif,
        fontSize: 26,
        height: 30 / 26,
        letterSpacing: -0.2,
        fontWeight: FontWeight.w400,
        color: c.textPrimary,
      );

  /// Counts on a profile: posts, followers, following.
  TextStyle get stat => TextStyle(
        fontFamily: sans,
        fontSize: 20,
        height: 24 / 20,
        fontWeight: FontWeight.w500,
        color: c.textPrimary,
        fontFeatures: _tabular,
      );

  TextStyle get title => TextStyle(
        fontFamily: sans,
        fontSize: 26,
        height: 32 / 26,
        fontWeight: FontWeight.w500,
        color: c.textPrimary,
      );

  TextStyle get heading => TextStyle(
        fontFamily: sans,
        fontSize: 20,
        height: 26 / 20,
        fontWeight: FontWeight.w500,
        color: c.textPrimary,
      );

  TextStyle get body => TextStyle(
        fontFamily: sans,
        fontSize: 15,
        height: 22 / 15,
        fontWeight: FontWeight.w400,
        color: c.textPrimary,
      );

  TextStyle get bodySecondary => body.copyWith(color: c.textSecondary);

  TextStyle get bodyStrong => body.copyWith(fontWeight: FontWeight.w500);

  TextStyle get input => TextStyle(
        fontFamily: sans,
        fontSize: 16,
        height: 22 / 16,
        fontWeight: FontWeight.w400,
        color: c.textPrimary,
      );

  TextStyle get label => TextStyle(
        fontFamily: sans,
        fontSize: 13,
        height: 18 / 13,
        fontWeight: FontWeight.w500,
        color: c.textPrimary,
      );

  TextStyle get caption => TextStyle(
        fontFamily: sans,
        fontSize: 13,
        height: 18 / 13,
        fontWeight: FontWeight.w400,
        color: c.textSecondary,
      );

  TextStyle get meta => TextStyle(
        fontFamily: sans,
        fontSize: 12,
        height: 16 / 12,
        fontWeight: FontWeight.w400,
        letterSpacing: 0.12,
        color: c.textMuted,
        fontFeatures: _tabular,
      );

  TextStyle get button => TextStyle(
        fontFamily: sans,
        fontSize: 16,
        height: 20 / 16,
        fontWeight: FontWeight.w500,
        color: c.textPrimary,
      );

  TextStyle get link => TextStyle(
        fontFamily: sans,
        fontSize: 14,
        height: 20 / 14,
        fontWeight: FontWeight.w500,
        color: c.textPrimary,
      );

  TextStyle get wordmark => TextStyle(
        fontFamily: sans,
        fontSize: 18,
        height: 1,
        fontWeight: FontWeight.w600,
        letterSpacing: 1.4,
        color: c.textPrimary,
      );

  TextStyle get tabular => const TextStyle(fontFeatures: _tabular);
}
