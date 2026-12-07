import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import '../core/quality.dart';
import '../core/tokens.dart';
import '../core/type.dart';
import '../data/profile.dart';
import '../widgets/buttons.dart';
import '../widgets/contact_rows.dart';
import '../widgets/line_icons.dart';

Future<void> showContactSheet(BuildContext context) {
  return showModalBottomSheet<void>(
    context: context,
    backgroundColor: const Color(0x00000000),
    elevation: 0,
    barrierColor: Palette.text.withValues(alpha: 0.22),
    isScrollControlled: true,
    builder: (context) => const ContactSheet(),
  );
}

/// A frosted sheet over the page on strong phones, a solid one on others.
class ContactSheet extends StatelessWidget {
  const ContactSheet({super.key});

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.paddingOf(context).bottom;
    final high = Quality.instance.high;
    Widget panel = Container(
      color: high ? Palette.card.withValues(alpha: 0.84) : Palette.card,
      padding: EdgeInsets.fromLTRB(Space.edge, 12, Space.edge, bottom + 24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Center(
            child: Container(
              width: 36,
              height: 4,
              decoration: BoxDecoration(color: Palette.hairlineStrong, borderRadius: BorderRadius.circular(2)),
            ),
          ),
          const SizedBox(height: 24),
          const Text('Get in touch', style: TextStyles.sectionTitle),
          const SizedBox(height: 8),
          Text('${Profile.fullName}, ${Profile.role.toLowerCase()}', style: TextStyles.body),
          const SizedBox(height: 16),
          const ContactRows(),
          const SizedBox(height: 24),
          PrimaryButton(
            label: 'Copy email',
            icon: LineIcon.copy,
            onTap: () async {
              final navigator = Navigator.of(context);
              await copyValue(context, 'Email', Profile.email);
              navigator.maybePop();
            },
          ),
        ],
      ),
    );
    if (high) {
      panel = BackdropFilter(filter: ui.ImageFilter.blur(sigmaX: 24, sigmaY: 24), child: panel);
    }
    return Material(
      type: MaterialType.transparency,
      child: ClipRRect(
        borderRadius: const BorderRadius.vertical(top: Radius.circular(Radii.panel)),
        child: panel,
      ),
    );
  }
}
