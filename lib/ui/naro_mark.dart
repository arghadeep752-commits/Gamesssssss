import 'package:flutter/widgets.dart';

import '../core/theme/naro_colors.dart';
import '../core/theme/naro_text.dart';
import 'time_ring.dart';

/// The NARO logo: the 24-hour ring with a sixth gone, then the wordmark.
class NaroMark extends StatelessWidget {
  const NaroMark({super.key, this.color, this.size = 18});

  /// Defaults to the primary text colour.
  final Color? color;
  final double size;

  /// Four hours into a day: the same moment the app icon shows.
  static const double ringRemaining = 5 / 6;

  @override
  Widget build(BuildContext context) {
    final ink = color ?? context.naro.textPrimary;
    return Semantics(
      label: 'NARO',
      child: ExcludeSemantics(
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            TimeRing(remaining: ringRemaining, color: ink, size: size, strokeWidth: size * 0.22),
            SizedBox(width: size * 0.45),
            Text('NARO', style: NaroText.of(context).wordmark.copyWith(color: ink, fontSize: size)),
          ],
        ),
      ),
    );
  }
}
