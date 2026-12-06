import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../core/theme/naro_colors.dart';
import '../core/theme/naro_text.dart';
import '../core/theme/tokens.dart';
import 'auth_scaffold.dart';

/// A secondary screen: back button, a title, optional actions, then the body.
class NaroPage extends StatelessWidget {
  const NaroPage({
    super.key,
    required this.title,
    required this.body,
    this.actions = const [],
    this.showBack = true,
    this.onBack,
    this.bottom,
  });

  final String title;
  final Widget body;
  final List<Widget> actions;
  final bool showBack;
  final VoidCallback? onBack;

  /// Pinned under the body, above the keyboard.
  final Widget? bottom;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: naroSystemBars(Theme.of(context).brightness),
      child: Scaffold(
        backgroundColor: c.background,
        body: SafeArea(
          bottom: bottom == null,
          child: Column(
            children: [
              SizedBox(
                height: Sizes.topBar,
                child: Row(
                  children: [
                    SizedBox(width: showBack ? Space.x1 : Space.page),
                    if (showBack) NaroBackButton(onPressed: onBack),
                    Expanded(
                      child: Semantics(
                        header: true,
                        child: Text(title, style: t.heading, maxLines: 1, overflow: TextOverflow.ellipsis),
                      ),
                    ),
                    ...actions,
                    const SizedBox(width: Space.x1),
                  ],
                ),
              ),
              Expanded(child: body),
              if (bottom != null) bottom!,
            ],
          ),
        ),
      ),
    );
  }
}

/// A small text button for top bars, like "Share" or "Done".
class TopBarAction extends StatelessWidget {
  const TopBarAction({super.key, required this.label, required this.onPressed, this.busy = false});

  final String label;
  final VoidCallback? onPressed;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    if (busy) {
      return const Padding(
        padding: EdgeInsets.symmetric(horizontal: Space.x5),
        child: SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2)),
      );
    }
    return Semantics(
      button: true,
      enabled: onPressed != null,
      label: label,
      excludeSemantics: true,
      child: InkResponse(
        onTap: onPressed,
        radius: 28,
        splashFactory: NoSplash.splashFactory,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: Space.x4, vertical: Space.x3),
          child: Text(label, style: t.link.copyWith(color: onPressed == null ? c.textMuted : c.textPrimary)),
        ),
      ),
    );
  }
}

/// A row in a settings-style list.
class ListRow extends StatelessWidget {
  const ListRow({super.key, required this.title, this.detail, this.trailing, this.onTap, this.destructive = false});

  final String title;
  final String? detail;
  final Widget? trailing;
  final VoidCallback? onTap;
  final bool destructive;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    return InkWell(
      onTap: onTap,
      splashFactory: NoSplash.splashFactory,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: Sizes.field),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: Space.page, vertical: Space.x3),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: t.body.copyWith(color: destructive ? c.error : c.textPrimary)),
                    if (detail != null) ...[
                      const SizedBox(height: 2),
                      Text(detail!, style: t.caption),
                    ],
                  ],
                ),
              ),
              if (trailing != null) ...[const SizedBox(width: Space.x3), trailing!],
            ],
          ),
        ),
      ),
    );
  }
}

/// A quiet label above a group of rows.
class SectionLabel extends StatelessWidget {
  const SectionLabel(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(Space.page, Space.x6, Space.page, Space.x2),
      child: Text(text, style: NaroText.of(context).meta),
    );
  }
}

/// An on/off switch in black and white.
class NaroSwitch extends StatelessWidget {
  const NaroSwitch({super.key, required this.value, required this.onChanged, required this.label});

  final bool value;
  final ValueChanged<bool>? onChanged;
  final String label;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    return Semantics(
      label: label,
      child: Switch(
        value: value,
        onChanged: onChanged,
        thumbColor: WidgetStateProperty.resolveWith((states) => states.contains(WidgetState.selected) ? c.onInk : c.textMuted),
        trackColor: WidgetStateProperty.resolveWith((states) => states.contains(WidgetState.selected) ? c.ink : c.surface),
        trackOutlineColor: WidgetStateProperty.resolveWith(
          (states) => states.contains(WidgetState.selected) ? c.ink : c.hairline,
        ),
      ),
    );
  }
}
