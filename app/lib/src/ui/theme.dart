import 'package:flutter/material.dart';

class CpcColors {
  static const background = Color(0xFF0A0F1E);
  static const surface = Color(0xFF111A31);
  static const surfaceHigh = Color(0xFF17223F);
  static const line = Color(0x1FFFFFFF);
  static const primary = Color(0xFF3B82F6);
  static const accent = Color(0xFF22D3EE);
  static const text = Color(0xFFE8EEFC);
  static const muted = Color(0xFF9FB0D0);
  static const success = Color(0xFF34D399);
  static const warning = Color(0xFFFBBF24);
  static const danger = Color(0xFFF87171);
}

ThemeData buildTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: CpcColors.primary,
    brightness: Brightness.dark,
  ).copyWith(
    primary: CpcColors.primary,
    secondary: CpcColors.accent,
    surface: CpcColors.surface,
    error: CpcColors.danger,
  );
  final base = ThemeData(useMaterial3: true, colorScheme: scheme, brightness: Brightness.dark);
  return base.copyWith(
    scaffoldBackgroundColor: CpcColors.background,
    appBarTheme: const AppBarTheme(
      backgroundColor: CpcColors.background,
      foregroundColor: CpcColors.text,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
    ),
    textTheme: base.textTheme.apply(bodyColor: CpcColors.text, displayColor: CpcColors.text),
    cardTheme: const CardThemeData(color: CpcColors.surface, elevation: 0, margin: EdgeInsets.zero),
    dividerTheme: const DividerThemeData(color: CpcColors.line, space: 1),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: CpcColors.primary,
        foregroundColor: Colors.white,
        minimumSize: const Size(0, 52),
        textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: CpcColors.text,
        minimumSize: const Size(0, 52),
        side: const BorderSide(color: Color(0x33FFFFFF)),
        textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
    ),
    snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating),
    switchTheme: SwitchThemeData(
      thumbColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? Colors.white : null),
      trackColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? CpcColors.primary : null),
    ),
  );
}
