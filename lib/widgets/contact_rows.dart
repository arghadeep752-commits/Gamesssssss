import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';

import '../core/tokens.dart';
import '../core/type.dart';
import '../data/profile.dart';
import 'buttons.dart';
import 'line_icons.dart';
import 'surfaces.dart';
import 'toast.dart';

/// Email, GitHub and Instagram rows. A tap copies the value.
class ContactRows extends StatelessWidget {
  const ContactRows({super.key});

  @override
  Widget build(BuildContext context) {
    return const Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _ContactRow(label: 'Email', value: Profile.email),
        Hairline(),
        _ContactRow(label: 'GitHub', value: Profile.github),
        Hairline(),
        _ContactRow(label: 'Instagram', value: Profile.instagram),
      ],
    );
  }
}

Future<void> copyValue(BuildContext context, String label, String value) async {
  await Clipboard.setData(ClipboardData(text: value));
  if (context.mounted) showToast(context, '$label copied');
}

class _ContactRow extends StatelessWidget {
  const _ContactRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Pressable(
      onTap: () => copyValue(context, label, value),
      label: 'Copy $label',
      scale: 0.99,
      child: SizedBox(
        height: 56,
        child: Row(
          children: [
            SizedBox(width: 92, child: Text(label, style: TextStyles.caption.copyWith(color: Palette.text3))),
            Expanded(
              child: Text(value, style: TextStyles.bodyStrong, maxLines: 1, overflow: TextOverflow.ellipsis),
            ),
            const SizedBox(width: 12),
            const LineIconView(LineIcon.copy, size: 16, color: Palette.text3),
          ],
        ),
      ),
    );
  }
}
