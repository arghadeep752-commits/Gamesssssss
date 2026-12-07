import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';

import '../core/tokens.dart';
import '../core/type.dart';
import 'line_icons.dart';

/// A press that scales down a touch and nothing more.
class Pressable extends StatefulWidget {
  const Pressable({super.key, required this.child, required this.onTap, this.scale = 0.98, this.label});

  final Widget child;
  final VoidCallback? onTap;
  final double scale;
  final String? label;

  @override
  State<Pressable> createState() => _PressableState();
}

class _PressableState extends State<Pressable> {
  bool _down = false;

  void _set(bool v) {
    if (_down != v) setState(() => _down = v);
  }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: widget.label,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTapDown: widget.onTap == null ? null : (_) => _set(true),
        onTapUp: widget.onTap == null ? null : (_) => _set(false),
        onTapCancel: () => _set(false),
        onTap: widget.onTap == null
            ? null
            : () {
                HapticFeedback.selectionClick();
                widget.onTap!();
              },
        child: AnimatedScale(
          scale: _down ? widget.scale : 1.0,
          duration: Motion.feedback,
          curve: Motion.ease,
          child: AnimatedOpacity(
            opacity: _down ? 0.88 : 1.0,
            duration: Motion.feedback,
            curve: Motion.ease,
            child: widget.child,
          ),
        ),
      ),
    );
  }
}

/// The one primary action on a screen: warm near-black, off-white label.
class PrimaryButton extends StatelessWidget {
  const PrimaryButton({super.key, required this.label, required this.onTap, this.icon});

  final String label;
  final LineIcon? icon;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Pressable(
      onTap: onTap,
      label: label,
      child: Container(
        height: 52,
        decoration: BoxDecoration(
          color: Palette.dark,
          borderRadius: BorderRadius.circular(14),
          boxShadow: const [
            BoxShadow(color: Color(0x1F2B1A12), blurRadius: 16, offset: Offset(0, 6)),
          ],
        ),
        child: _ButtonLabel(label: label, icon: icon, color: Palette.onDark),
      ),
    );
  }
}

/// The secondary action: a raised light surface with a hairline.
class SecondaryButton extends StatelessWidget {
  const SecondaryButton({super.key, required this.label, required this.onTap, this.icon});

  final String label;
  final LineIcon? icon;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Pressable(
      onTap: onTap,
      label: label,
      child: Container(
        height: 52,
        decoration: BoxDecoration(
          color: const Color(0xC7FFFFFF),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: Palette.hairline),
          boxShadow: const [
            BoxShadow(color: Color(0x0F2B1A12), blurRadius: 12, offset: Offset(0, 4)),
          ],
        ),
        child: _ButtonLabel(label: label, icon: icon, color: Palette.text),
      ),
    );
  }
}

class _ButtonLabel extends StatelessWidget {
  const _ButtonLabel({required this.label, required this.color, this.icon});

  final String label;
  final LineIcon? icon;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (icon != null) ...[
          LineIconView(icon!, size: 16, color: color),
          const SizedBox(width: 8),
        ],
        Text(label, style: TextStyles.button.copyWith(color: color)),
      ],
    );
  }
}

/// A quiet text action, like "Contact" in a top bar.
class TextAction extends StatelessWidget {
  const TextAction({super.key, required this.label, required this.onTap});

  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Pressable(
      onTap: onTap,
      label: label,
      scale: 0.97,
      child: SizedBox(
        height: 44,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Center(child: Text(label, style: TextStyles.label)),
        ),
      ),
    );
  }
}

/// A round icon button with a 44 px touch target.
class IconAction extends StatelessWidget {
  const IconAction({super.key, required this.icon, required this.onTap, required this.label});

  final LineIcon icon;
  final VoidCallback onTap;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Pressable(
      onTap: onTap,
      label: label,
      scale: 0.94,
      child: SizedBox.square(
        dimension: 44,
        child: Center(
          child: Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              color: const Color(0x99FFFFFF),
              shape: BoxShape.circle,
              border: Border.all(color: Palette.hairline),
            ),
            child: Center(child: LineIconView(icon, size: 18, color: Palette.text)),
          ),
        ),
      ),
    );
  }
}
