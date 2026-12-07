import 'dart:ui' show FontFeature;

import 'package:flutter/painting.dart';

import 'tokens.dart';

/// Type scale. Instrument Serif for headlines only, Instrument Sans for the
/// interface, IBM Plex Mono for figures and meta. Weights 400 and 500, 600 at
/// most. Hierarchy comes from size and colour.
abstract final class Fonts {
  static const serif = 'InstrumentSerif';
  static const sans = 'InstrumentSans';
  static const mono = 'PlexMono';
}

abstract final class TextStyles {
  /// Large serif headline. Display sizes get a little negative tracking.
  static TextStyle display(double size, {Color color = Palette.text, FontStyle style = FontStyle.normal}) {
    return TextStyle(
      fontFamily: Fonts.serif,
      fontSize: size,
      height: 1.06,
      fontWeight: FontWeight.w400,
      fontStyle: style,
      letterSpacing: size >= 56 ? -0.03 * size : (size >= 40 ? -0.02 * size : 0),
      color: color,
    );
  }

  static const pageTitle = TextStyle(
    fontFamily: Fonts.serif,
    fontSize: 44,
    height: 1.04,
    letterSpacing: -0.88,
    color: Palette.text,
  );

  static const sectionTitle = TextStyle(
    fontFamily: Fonts.serif,
    fontSize: 30,
    height: 1.1,
    color: Palette.text,
  );

  static const cardTitle = TextStyle(
    fontFamily: Fonts.serif,
    fontSize: 30,
    height: 1.08,
    color: Palette.text,
  );

  static const subhead = TextStyle(
    fontFamily: Fonts.serif,
    fontSize: 20,
    height: 1.3,
    color: Palette.text2,
  );

  static const body = TextStyle(
    fontFamily: Fonts.sans,
    fontSize: 15,
    height: 22 / 15,
    fontWeight: FontWeight.w400,
    color: Palette.text2,
  );

  static const bodyStrong = TextStyle(
    fontFamily: Fonts.sans,
    fontSize: 15,
    height: 22 / 15,
    fontWeight: FontWeight.w500,
    color: Palette.text,
  );

  static const lead = TextStyle(
    fontFamily: Fonts.sans,
    fontSize: 17,
    height: 26 / 17,
    fontWeight: FontWeight.w400,
    color: Palette.text2,
  );

  static const label = TextStyle(
    fontFamily: Fonts.sans,
    fontSize: 14,
    height: 20 / 14,
    fontWeight: FontWeight.w500,
    color: Palette.text,
  );

  static const caption = TextStyle(
    fontFamily: Fonts.sans,
    fontSize: 13,
    height: 18 / 13,
    fontWeight: FontWeight.w400,
    color: Palette.text2,
  );

  static const button = TextStyle(
    fontFamily: Fonts.sans,
    fontSize: 15,
    height: 1.2,
    fontWeight: FontWeight.w500,
    color: Palette.text,
  );

  /// Small mono meta: counts, years, branches. Tabular figures.
  static const meta = TextStyle(
    fontFamily: Fonts.mono,
    fontSize: 12,
    height: 16 / 12,
    fontWeight: FontWeight.w400,
    letterSpacing: 0.12,
    color: Palette.text3,
    fontFeatures: [FontFeature.tabularFigures()],
  );
}
