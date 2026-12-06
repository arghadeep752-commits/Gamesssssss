import 'package:flutter/material.dart';

import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/auth_scaffold.dart';
import 'legal_texts.dart';

/// Reads one of NARO's policies.
class LegalScreen extends StatelessWidget {
  const LegalScreen({super.key, required this.doc});

  final LegalDoc doc;

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    return AuthScaffold(
      title: doc.title,
      subtitle: 'Updated $legalUpdated',
      children: [
        for (final section in doc.sections) ...[
          Semantics(header: true, child: Text(section.heading, style: t.bodyStrong)),
          const SizedBox(height: Space.x2),
          for (final paragraph in section.paragraphs) ...[
            Text(paragraph, style: t.bodySecondary),
            const SizedBox(height: Space.x2),
          ],
          const SizedBox(height: Space.x4),
        ],
      ],
    );
  }
}
