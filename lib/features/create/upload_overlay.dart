import 'package:flutter/material.dart';

import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/naro_button.dart';

/// Covers a composer while its files upload: what's happening, how far it
/// has got, and a way to stop.
class UploadOverlay extends StatelessWidget {
  const UploadOverlay({super.key, required this.title, required this.progress, required this.onCancel});

  final String title;
  final double progress;
  final VoidCallback? onCancel;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final percent = (progress * 100).clamp(0, 100).round();
    return Positioned.fill(
      child: Material(
        color: c.background.withValues(alpha: 0.94),
        child: Center(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: Space.x10),
            child: Semantics(
              liveRegion: true,
              label: '$title, $percent percent',
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(title, style: t.heading, textAlign: TextAlign.center),
                  const SizedBox(height: Space.x5),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(2),
                    child: LinearProgressIndicator(
                      value: progress <= 0 ? null : progress.clamp(0.0, 1.0),
                      minHeight: 3,
                      color: c.textPrimary,
                      backgroundColor: c.hairline,
                    ),
                  ),
                  const SizedBox(height: Space.x3),
                  Text('$percent%', style: t.meta.merge(t.tabular)),
                  const SizedBox(height: Space.x6),
                  NaroLink(label: 'Cancel', onPressed: onCancel, muted: true),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
