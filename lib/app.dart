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
        // Follow the phone's text size, within what the layouts hold.
        final mq = MediaQuery.of(context);
        return MediaQuery(
          data: mq.copyWith(textScaler: mq.textScaler.clamp(minScaleFactor: 0.9, maxScaleFactor: 1.2)),
          child: DefaultTextStyle(style: TextStyles.body, child: child ?? const SizedBox.shrink()),
        );
      },
      home: home ?? const OnboardingScreen(),
    );
  }
}
