import 'package:flutter/material.dart';

import 'core/quality.dart';
import 'core/tokens.dart';
import 'core/type.dart';
import 'screens/onboarding_screen.dart';

class PortfolioApp extends StatelessWidget {
  const PortfolioApp({super.key, this.home});

  /// Screen to open on, for tests. Defaults to the opening.
  final Widget? home;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Portfolio',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: Palette.accent,
          brightness: Brightness.light,
          surface: Palette.page,
        ),
        scaffoldBackgroundColor: Palette.page,
        fontFamily: Fonts.sans,
        splashFactory: NoSplash.splashFactory,
        highlightColor: const Color(0x00000000),
      ),
      builder: (context, child) {
        Quality.instance.decide(View.of(context));
        return DefaultTextStyle(style: TextStyles.body, child: child ?? const SizedBox.shrink());
      },
      home: home ?? const OnboardingScreen(),
    );
  }
}
