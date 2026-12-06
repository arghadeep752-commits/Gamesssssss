import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../core/theme/naro_colors.dart';
import '../core/theme/naro_text.dart';
import '../core/theme/tokens.dart';
import 'naro_icon.dart';

/// Status and navigation bar icons that suit the current theme.
SystemUiOverlayStyle naroSystemBars(Brightness brightness) {
  final dark = brightness == Brightness.dark;
  return SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarIconBrightness: dark ? Brightness.light : Brightness.dark,
    statusBarBrightness: dark ? Brightness.dark : Brightness.light,
    systemNavigationBarColor: Colors.transparent,
    systemNavigationBarIconBrightness: dark ? Brightness.light : Brightness.dark,
    systemNavigationBarContrastEnforced: false,
  );
}

/// Layout shared by the form screens: a back button, an optional step count,
/// the title and subtitle, then the form. An optional footer stays at the
/// bottom.
class AuthScaffold extends StatelessWidget {
  const AuthScaffold({
    super.key,
    required this.title,
    required this.children,
    this.subtitle,
    this.stepLabel,
    this.onBack,
    this.footer,
    this.showBack = true,
  });

  final String title;
  final String? subtitle;
  final List<Widget> children;

  /// Like "2 of 5".
  final String? stepLabel;
  final VoidCallback? onBack;
  final Widget? footer;
  final bool showBack;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: naroSystemBars(Theme.of(context).brightness),
      child: Scaffold(
        backgroundColor: c.background,
        body: SafeArea(
          child: Column(
            children: [
              SizedBox(
                height: Sizes.topBar,
                child: Row(
                  children: [
                    const SizedBox(width: 10),
                    if (showBack) NaroBackButton(onPressed: onBack),
                    const Spacer(),
                    if (stepLabel != null)
                      Padding(
                        padding: const EdgeInsets.only(right: Space.page),
                        child: Text(stepLabel!, style: t.meta),
                      ),
                  ],
                ),
              ),
              Expanded(
                child: SingleChildScrollView(
                  keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                  padding: const EdgeInsets.fromLTRB(Space.page, Space.x3, Space.page, Space.x6),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Semantics(header: true, child: Text(title, style: t.title)),
                      if (subtitle != null) ...[
                        const SizedBox(height: Space.x2),
                        Text(subtitle!, style: t.bodySecondary),
                      ],
                      const SizedBox(height: Space.x8),
                      ...children,
                    ],
                  ),
                ),
              ),
              if (footer != null)
                Padding(
                  padding: const EdgeInsets.fromLTRB(Space.page, Space.x2, Space.page, Space.x3),
                  child: footer,
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Back arrow in a 48dp target, lined up with the 24dp page margin.
class NaroBackButton extends StatelessWidget {
  const NaroBackButton({super.key, this.onPressed});

  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    void goBack() {
      if (onPressed != null) {
        onPressed!();
      } else if (context.canPop()) {
        context.pop();
      } else {
        context.go('/welcome');
      }
    }

    return Semantics(
      button: true,
      label: 'Back',
      excludeSemantics: true,
      onTap: goBack,
      child: InkResponse(
        onTap: goBack,
        radius: 22,
        splashFactory: NoSplash.splashFactory,
        child: SizedBox.square(
          dimension: Sizes.tapTarget,
          child: Center(child: NaroIcon(NaroGlyph.back, color: c.textPrimary)),
        ),
      ),
    );
  }
}
