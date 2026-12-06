import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import '../core/theme/effects.dart';
import '../core/theme/naro_colors.dart';
import '../core/theme/naro_text.dart';
import '../core/theme/tokens.dart';

/// Frosted, neutral glass for chrome that floats over photos and video: the
/// tab bar, top bars and sheets. Never for cards. Without effects it becomes
/// a plain surface, so it reads the same on slow phones.
class Glass extends StatelessWidget {
  const Glass({
    super.key,
    required this.child,
    this.borderRadius = BorderRadius.zero,
    this.border,
    this.tint,
    this.opacity = 0.72,
    this.blur = 20,
  });

  final Widget child;
  final BorderRadius borderRadius;
  final BoxBorder? border;

  /// Defaults to the page colour.
  final Color? tint;
  final double opacity;
  final double blur;

  @override
  Widget build(BuildContext context) {
    final on = NaroEffects.of(context);
    final base = tint ?? context.naro.background;
    final surface = DecoratedBox(
      decoration: BoxDecoration(
        color: base.withValues(alpha: on ? opacity : 0.96),
        borderRadius: borderRadius,
        border: border,
      ),
      child: child,
    );
    if (!on) {
      return borderRadius == BorderRadius.zero ? surface : ClipRRect(borderRadius: borderRadius, child: surface);
    }
    return ClipRRect(
      borderRadius: borderRadius,
      child: BackdropFilter(
        filter: ui.ImageFilter.blur(sigmaX: blur, sigmaY: blur),
        child: surface,
      ),
    );
  }
}

/// Dark glass for controls laid over photos and video, whatever the theme.
class DarkGlass extends StatelessWidget {
  const DarkGlass({super.key, required this.child, this.borderRadius = const BorderRadius.all(Radius.circular(Radii.control))});

  final Widget child;
  final BorderRadius borderRadius;

  @override
  Widget build(BuildContext context) {
    return Glass(
      tint: Colors.black,
      opacity: 0.38,
      blur: 16,
      borderRadius: borderRadius,
      border: Border.all(color: Colors.white.withValues(alpha: 0.14), width: 0.5),
      child: child,
    );
  }
}

/// A bottom sheet made of glass, with a drag handle and an optional title.
Future<T?> showNaroSheet<T>(
  BuildContext context, {
  required WidgetBuilder builder,
  String? title,
  bool scrollControlled = false,
}) {
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: scrollControlled,
    useSafeArea: true,
    backgroundColor: Colors.transparent,
    elevation: 0,
    barrierColor: Colors.black.withValues(alpha: 0.32),
    builder: (sheet) {
      final c = sheet.naro;
      final t = NaroText.of(sheet);
      return Glass(
        opacity: 0.86,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(Radii.sheet + 4)),
        border: Border(top: BorderSide(color: c.hairline, width: 0.5)),
        child: Material(
          type: MaterialType.transparency,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  margin: const EdgeInsets.only(top: Space.x2, bottom: Space.x3),
                  width: 36,
                  height: 4,
                  decoration: BoxDecoration(color: c.textMuted.withValues(alpha: 0.5), borderRadius: BorderRadius.circular(2)),
                ),
              ),
              if (title != null)
                Padding(
                  padding: const EdgeInsets.fromLTRB(Space.page, 0, Space.page, Space.x3),
                  child: Text(title, style: t.serifHeading),
                ),
              Flexible(child: builder(sheet)),
            ],
          ),
        ),
      );
    },
  );
}
