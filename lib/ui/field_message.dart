import 'package:flutter/widgets.dart';

import '../core/theme/naro_colors.dart';
import '../core/theme/naro_text.dart';
import 'naro_icon.dart';

enum FieldTone { neutral, positive, negative }

/// One line under a field or a form: helper text, a status or an error.
class FieldMessage extends StatelessWidget {
  const FieldMessage(this.text, {super.key, this.tone = FieldTone.neutral});

  const FieldMessage.error(this.text, {super.key}) : tone = FieldTone.negative;

  final String text;
  final FieldTone tone;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final color = switch (tone) {
      FieldTone.negative => c.error,
      FieldTone.positive => c.textPrimary,
      FieldTone.neutral => c.textSecondary,
    };
    final glyph = switch (tone) {
      FieldTone.negative => NaroGlyph.alert,
      FieldTone.positive => NaroGlyph.check,
      FieldTone.neutral => null,
    };
    return Semantics(
      liveRegion: tone != FieldTone.neutral,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (glyph != null) ...[
            Padding(
              padding: const EdgeInsets.only(top: 1),
              child: NaroIcon(glyph, color: color, size: 16),
            ),
            const SizedBox(width: 6),
          ],
          Expanded(
            child: Text(text, style: NaroText.of(context).caption.copyWith(color: color)),
          ),
        ],
      ),
    );
  }
}

/// A rule the user's input has to meet, ticked off as they type.
class ChecklistItem extends StatelessWidget {
  const ChecklistItem({super.key, required this.label, required this.met});

  final String label;
  final bool met;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    return Semantics(
      label: '$label, ${met ? 'done' : 'not yet'}',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(
          children: [
            NaroIcon(met ? NaroGlyph.check : NaroGlyph.dot, color: met ? c.textPrimary : c.textMuted, size: 16),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                label,
                style: NaroText.of(context).caption.copyWith(color: met ? c.textPrimary : c.textSecondary),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
