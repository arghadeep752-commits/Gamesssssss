import 'package:flutter/material.dart';

import '../native.dart';
import '../pc_controller.dart';
import '../settings.dart';
import 'help_page.dart';
import 'log_page.dart';
import 'theme.dart';
import 'widgets.dart';

class SettingsPage extends StatelessWidget {
  const SettingsPage({super.key, required this.pc, required this.settings});

  final PcController pc;
  final AppSettings settings;

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final d = pc.device;
    final sw = (d?.screenW ?? 0) > 0 ? d!.screenW.toDouble() : size.width;
    final sh = (d?.screenH ?? 0) > 0 ? d!.screenH.toDouble() : size.height;

    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: AnimatedBuilder(
        animation: Listenable.merge([settings, pc]),
        builder: (context, _) => ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
          children: [
            const SectionTitle('Screen size'),
            Panel(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Column(
                children: [
                  for (final p in sizePresets)
                    RadioListTile<String>(
                      value: p.id,
                      // ignore: deprecated_member_use
                      groupValue: settings.sizePreset,
                      // ignore: deprecated_member_use
                      onChanged: (v) {
                        if (v != null) settings.sizePreset = v;
                      },
                      title: Text('${p.title}  ·  ${resolutionFor(p.id, sw, sh)}'),
                      subtitle: Text(p.subtitle, style: const TextStyle(color: CpcColors.muted)),
                    ),
                ],
              ),
            ),
            const Padding(
              padding: EdgeInsets.fromLTRB(4, 8, 4, 0),
              child: Text(
                'Used the next time the desktop opens. You can also change it any time from the round menu button on the desktop.',
                style: TextStyle(color: CpcColors.muted, fontSize: 12.5, height: 1.4),
              ),
            ),
            const SizedBox(height: 22),
            const SectionTitle('Picture'),
            Panel(
              padding: const EdgeInsets.all(14),
              child: SegmentedButton<int>(
                segments: const [
                  ButtonSegment(value: 3, label: Text('Fast'), icon: Icon(Icons.speed_rounded)),
                  ButtonSegment(value: 6, label: Text('Balanced')),
                  ButtonSegment(value: 9, label: Text('Sharp'), icon: Icon(Icons.hd_rounded)),
                ],
                selected: {settings.quality <= 4 ? 3 : (settings.quality >= 8 ? 9 : 6)},
                onSelectionChanged: (s) => settings.quality = s.first,
              ),
            ),
            const SizedBox(height: 22),
            const SectionTitle('Options'),
            Panel(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Column(
                children: [
                  SwitchListTile(
                    value: settings.keepScreenOn,
                    onChanged: (v) => settings.keepScreenOn = v,
                    title: const Text('Keep screen on'),
                    subtitle: const Text('While the desktop is open', style: TextStyle(color: CpcColors.muted)),
                  ),
                  SwitchListTile(
                    value: settings.shareStorage,
                    onChanged: (v) async {
                      settings.shareStorage = v;
                      if (v) await Native.requestStorage();
                    },
                    title: const Text('Phone storage in the PC'),
                    subtitle: const Text('Shows your phone files as "Phone Storage" (restart the PC to apply)',
                        style: TextStyle(color: CpcColors.muted)),
                  ),
                  SwitchListTile(
                    value: settings.compatMode,
                    onChanged: (v) => settings.compatMode = v,
                    title: const Text('Compatibility mode'),
                    subtitle: const Text('Turn on only if the PC does not start on your phone. Slower.',
                        style: TextStyle(color: CpcColors.muted)),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 22),
            const SectionTitle('Help & maintenance'),
            LinkTile(
              icon: Icons.menu_book_rounded,
              label: 'How to use Cloud PC',
              onTap: () => Navigator.push(context, MaterialPageRoute<void>(builder: (_) => const HelpPage())),
            ),
            const SizedBox(height: 10),
            LinkTile(
              icon: Icons.article_outlined,
              label: 'View PC log',
              onTap: () => Navigator.push(context, MaterialPageRoute<void>(builder: (_) => const LogPage())),
            ),
            const SizedBox(height: 10),
            LinkTile(icon: Icons.restart_alt_rounded, label: 'Reset the PC', onTap: () => _confirmReset(context)),
            const SizedBox(height: 22),
            const SectionTitle('About'),
            Panel(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              child: Column(
                children: [
                  const InfoRow(icon: Icons.info_outline_rounded, label: 'App', value: 'Cloud PC 1.0'),
                  const InfoRow(icon: Icons.computer_rounded, label: 'PC system', value: 'Debian 13 · XFCE'),
                  InfoRow(
                    icon: Icons.check_circle_outline_rounded,
                    label: 'Installed',
                    value: pc.installed ? 'Yes' : 'Not yet',
                  ),
                  Align(
                    alignment: Alignment.centerLeft,
                    child: TextButton(
                      onPressed: () => showLicensePage(
                        context: context,
                        applicationName: 'Cloud PC',
                        applicationLegalese: 'Uses proot (GPL-2.0) and talloc (LGPL-3.0) from Termux, '
                            'noVNC (MPL-2.0), and Debian packages under their own licenses.',
                      ),
                      child: const Text('Open-source licenses'),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _confirmReset(BuildContext context) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Reset the PC?'),
        content: const Text(
          'This deletes the PC system and everything saved inside it (files in the PC\'s home folder and installed apps). '
          'Files in Phone Storage are not touched. The next start downloads the system again.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: CpcColors.danger, minimumSize: const Size(0, 44)),
            onPressed: () => Navigator.pop(c, true),
            child: const Text('Delete and reset'),
          ),
        ],
      ),
    );
    if (ok == true) {
      await pc.reset();
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('The PC was reset.')));
      }
    }
  }
}
