import 'package:flutter/material.dart';

import '../core/theme/naro_colors.dart';
import '../core/theme/naro_text.dart';
import '../core/theme/tokens.dart';

enum NaroButtonKind {
  /// Solid ink. One per screen.
  primary,

  /// Raised surface with a hairline.
  secondary,
}

/// Full-width button. Presses scale down slightly; nothing glows or bounces.
class NaroButton extends StatefulWidget {
  const NaroButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.kind = NaroButtonKind.primary,
    this.loading = false,
  });

  final String label;
  final VoidCallback? onPressed;
  final NaroButtonKind kind;

  /// Shows a spinner and ignores taps while work is in progress.
  final bool loading;

  @override
  State<NaroButton> createState() => _NaroButtonState();
}

class _NaroButtonState extends State<NaroButton> {
  bool _pressed = false;
  bool _focused = false;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final enabled = widget.onPressed != null && !widget.loading;
    final disabled = widget.onPressed == null && !widget.loading;

    final Color background;
    final Color foreground;
    final Color? border;
    switch (widget.kind) {
      case NaroButtonKind.primary:
        background = disabled ? c.hairline : c.ink;
        foreground = disabled ? c.textMuted : c.onInk;
        border = null;
      case NaroButtonKind.secondary:
        background = c.surface;
        foreground = disabled ? c.textMuted : c.textPrimary;
        border = c.hairline;
    }

    final radius = BorderRadius.circular(Radii.control);
    final still = MediaQuery.disableAnimationsOf(context);

    return Semantics(
      container: true,
      button: true,
      enabled: enabled,
      label: widget.loading ? '${widget.label}, in progress' : widget.label,
      excludeSemantics: true,
      onTap: enabled ? widget.onPressed : null,
      child: AnimatedScale(
        scale: _pressed && !still ? 0.98 : 1,
        duration: Motion.press,
        curve: Motion.ease,
        child: AnimatedContainer(
          duration: Motion.quick,
          curve: Motion.ease,
          height: Sizes.button,
          decoration: BoxDecoration(
            color: background,
            borderRadius: radius,
            border: border == null ? null : Border.all(color: border),
          ),
          foregroundDecoration: _focused
              ? BoxDecoration(
                  borderRadius: radius,
                  border: Border.all(color: c.textPrimary, width: 2),
                )
              : null,
          child: Material(
            type: MaterialType.transparency,
            child: InkWell(
              onTap: enabled ? widget.onPressed : null,
              onHighlightChanged: (value) => setState(() => _pressed = value),
              onFocusChange: (value) => setState(() => _focused = value),
              borderRadius: radius,
              splashFactory: NoSplash.splashFactory,
              overlayColor: WidgetStateProperty.resolveWith((states) {
                if (states.contains(WidgetState.pressed)) return foreground.withValues(alpha: 0.08);
                if (states.contains(WidgetState.hovered)) return foreground.withValues(alpha: 0.04);
                return null;
              }),
              child: Center(
                child: widget.loading
                    ? SizedBox.square(
                        dimension: 18,
                        child: CircularProgressIndicator(strokeWidth: 2, color: foreground),
                      )
                    : Text(widget.label, style: t.button.copyWith(color: foreground)),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// A text-only action, padded to a 48dp touch target.
class NaroLink extends StatelessWidget {
  const NaroLink({super.key, required this.label, required this.onPressed, this.muted = false});

  final String label;
  final VoidCallback? onPressed;

  /// Secondary colour instead of primary.
  final bool muted;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final color = onPressed == null ? c.textMuted : (muted ? c.textSecondary : c.textPrimary);
    return Semantics(
      button: true,
      enabled: onPressed != null,
      label: label,
      excludeSemantics: true,
      onTap: onPressed,
      child: InkWell(
        onTap: onPressed,
        borderRadius: BorderRadius.circular(Radii.control),
        splashFactory: NoSplash.splashFactory,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: Sizes.tapTarget),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: Space.x1),
            child: Center(
              widthFactor: 1,
              child: Text(label, style: NaroText.of(context).link.copyWith(color: color)),
            ),
          ),
        ),
      ),
    );
  }
}
