import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/theme/effects.dart';
import '../core/theme/naro_theme.dart';
import '../core/theme/theme_mode_controller.dart';
import '../core/theme/tokens.dart';
import 'router.dart';

class NaroApp extends ConsumerWidget {
  const NaroApp({super.key});

  static final _light = buildNaroTheme(Brightness.light);
  static final _dark = buildNaroTheme(Brightness.dark);

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final effects = ref.watch(effectsProvider);
    return MaterialApp.router(
      title: 'NARO',
      debugShowCheckedModeBanner: false,
      theme: _light,
      darkTheme: _dark,
      themeMode: ref.watch(themeModeProvider),
      themeAnimationDuration: Motion.theme,
      themeAnimationCurve: Motion.ease,
      routerConfig: ref.watch(routerProvider),
      builder: (context, child) => NaroEffects(enabled: effects, child: child ?? const SizedBox.shrink()),
    );
  }
}
