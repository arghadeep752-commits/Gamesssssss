import 'package:flutter/material.dart';

import 'naro_colors.dart';
import 'naro_text.dart';
import 'tokens.dart';

/// Builds the light or dark theme from NARO's colour roles. Material defaults
/// that add tint, ripples or elevation overlays are switched off so screens
/// stay flat black and white.
ThemeData buildNaroTheme(Brightness brightness) {
  final c = brightness == Brightness.dark ? NaroColors.dark : NaroColors.light;
  final t = NaroText(c);

  final scheme = ColorScheme(
    brightness: brightness,
    primary: c.ink,
    onPrimary: c.onInk,
    secondary: c.ink,
    onSecondary: c.onInk,
    error: c.error,
    onError: c.onInk,
    surface: c.background,
    onSurface: c.textPrimary,
    onSurfaceVariant: c.textSecondary,
    surfaceContainerLowest: c.background,
    surfaceContainerLow: c.background,
    surfaceContainer: c.background,
    surfaceContainerHigh: c.background,
    surfaceContainerHighest: c.surface,
    outline: c.hairline,
    outlineVariant: c.hairline,
    surfaceTint: Colors.transparent,
    shadow: Colors.black,
  );

  WidgetStateProperty<Color?> selectable(Color selected, Color idle, {Color? disabled}) {
    return WidgetStateProperty.resolveWith((states) {
      if (states.contains(WidgetState.disabled)) return disabled ?? c.textMuted;
      if (states.contains(WidgetState.selected)) return selected;
      return idle;
    });
  }

  final fieldBorder = OutlineInputBorder(
    borderRadius: BorderRadius.circular(Radii.control),
    borderSide: BorderSide(color: c.hairline),
  );

  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: scheme,
    scaffoldBackgroundColor: c.background,
    canvasColor: c.background,
    fontFamily: NaroText.sans,
    splashFactory: NoSplash.splashFactory,
    highlightColor: Colors.transparent,
    hoverColor: c.textPrimary.withValues(alpha: 0.04),
    focusColor: c.textPrimary.withValues(alpha: 0.08),
    dividerColor: c.hairline,
    extensions: [c],
    textSelectionTheme: TextSelectionThemeData(
      cursorColor: c.ink,
      selectionColor: c.ink.withValues(alpha: 0.16),
      selectionHandleColor: c.ink,
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: c.ink),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: c.surface,
      hintStyle: t.input.copyWith(color: c.textMuted),
      contentPadding: const EdgeInsets.symmetric(horizontal: Space.x4, vertical: 15),
      border: fieldBorder,
      enabledBorder: fieldBorder,
      focusedBorder: fieldBorder.copyWith(borderSide: BorderSide(color: c.ink, width: 1.5)),
      errorBorder: fieldBorder.copyWith(borderSide: BorderSide(color: c.error, width: 1.5)),
      focusedErrorBorder: fieldBorder.copyWith(borderSide: BorderSide(color: c.error, width: 1.5)),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: c.textPrimary,
        textStyle: t.link,
        overlayColor: c.textPrimary,
      ),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: c.background,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(Radii.sheet),
        side: BorderSide(color: c.hairline),
      ),
    ),
    datePickerTheme: DatePickerThemeData(
      backgroundColor: c.background,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(Radii.sheet),
        side: BorderSide(color: c.hairline),
      ),
      headerBackgroundColor: c.background,
      headerForegroundColor: c.textPrimary,
      headerHeadlineStyle: t.title,
      headerHelpStyle: t.caption,
      dividerColor: c.hairline,
      weekdayStyle: t.meta,
      dayStyle: t.body.copyWith(fontFeatures: t.tabular.fontFeatures),
      yearStyle: t.body.copyWith(fontFeatures: t.tabular.fontFeatures),
      dayForegroundColor: selectable(c.onInk, c.textPrimary),
      dayBackgroundColor: selectable(c.ink, Colors.transparent, disabled: Colors.transparent),
      dayOverlayColor: WidgetStatePropertyAll(c.textPrimary.withValues(alpha: 0.06)),
      todayForegroundColor: selectable(c.onInk, c.textPrimary),
      todayBackgroundColor: selectable(c.ink, Colors.transparent),
      todayBorder: BorderSide(color: c.textPrimary),
      yearForegroundColor: selectable(c.onInk, c.textPrimary),
      yearBackgroundColor: selectable(c.ink, Colors.transparent, disabled: Colors.transparent),
      yearOverlayColor: WidgetStatePropertyAll(c.textPrimary.withValues(alpha: 0.06)),
      cancelButtonStyle: TextButton.styleFrom(foregroundColor: c.textSecondary, textStyle: t.link),
      confirmButtonStyle: TextButton.styleFrom(foregroundColor: c.textPrimary, textStyle: t.link),
    ),
    pageTransitionsTheme: const PageTransitionsTheme(
      builders: {
        TargetPlatform.android: NaroPageTransitionsBuilder(),
        TargetPlatform.iOS: NaroPageTransitionsBuilder(),
        TargetPlatform.linux: NaroPageTransitionsBuilder(),
        TargetPlatform.macOS: NaroPageTransitionsBuilder(),
        TargetPlatform.windows: NaroPageTransitionsBuilder(),
        TargetPlatform.fuchsia: NaroPageTransitionsBuilder(),
      },
    ),
  );
}

/// A short fade and slide on the app's one easing curve.
class NaroPageTransitionsBuilder extends PageTransitionsBuilder {
  const NaroPageTransitionsBuilder();

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    final curved = CurvedAnimation(
      parent: animation,
      curve: Motion.ease,
      reverseCurve: Curves.easeInCubic,
    );
    // The screen underneath steps back a little as the new one arrives, so
    // the two read as one layer on top of another.
    final behind = CurvedAnimation(
      parent: secondaryAnimation,
      curve: Motion.ease,
      reverseCurve: Curves.easeInCubic,
    );
    return SlideTransition(
      position: Tween<Offset>(begin: Offset.zero, end: const Offset(-0.06, 0)).animate(behind),
      child: FadeTransition(
        opacity: curved,
        child: SlideTransition(
          position: Tween<Offset>(begin: const Offset(0.08, 0), end: Offset.zero).animate(curved),
          child: child,
        ),
      ),
    );
  }
}
