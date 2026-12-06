import 'package:flutter/material.dart';

import '../core/theme/naro_colors.dart';
import '../core/theme/naro_text.dart';
import '../core/theme/tokens.dart';

/// System, Light or Dark as one segmented control.
class ThemeModeSelector extends StatelessWidget {
  const ThemeModeSelector({super.key, required this.mode, required this.onChanged});

  final ThemeMode mode;
  final ValueChanged<ThemeMode> onChanged;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    const options = [
      (ThemeMode.system, 'System'),
      (ThemeMode.light, 'Light'),
      (ThemeMode.dark, 'Dark'),
    ];
    return Container(
      height: 44,
      padding: const EdgeInsets.all(Space.x1),
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(Radii.control),
        border: Border.all(color: c.hairline),
      ),
      child: Row(
        children: [
          for (final (value, label) in options)
            Expanded(
              child: Semantics(
                button: true,
                selected: value == mode,
                label: '$label theme',
                excludeSemantics: true,
                onTap: () => onChanged(value),
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () => onChanged(value),
                  child: AnimatedContainer(
                    duration: Motion.quick,
                    curve: Motion.ease,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: value == mode ? c.background : Colors.transparent,
                      // Nested radius: the control's 10 minus its 4 padding.
                      borderRadius: BorderRadius.circular(Radii.control - Space.x1),
                      border: Border.all(color: value == mode ? c.hairline : Colors.transparent),
                    ),
                    child: Text(
                      label,
                      style: t.label.copyWith(
                        fontSize: 14,
                        color: value == mode ? c.textPrimary : c.textSecondary,
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
