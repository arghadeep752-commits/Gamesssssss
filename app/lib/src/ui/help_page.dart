import 'package:flutter/material.dart';

import 'theme.dart';
import 'widgets.dart';

class HelpPage extends StatelessWidget {
  const HelpPage({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('How to use Cloud PC')),
        body: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
          children: const [
            _Block(
              icon: Icons.desktop_windows_rounded,
              title: 'What it is',
              lines: [
                'A real Linux PC (Debian 13 with the XFCE desktop) running inside your phone. '
                    'It has a Start menu, taskbar, windows, files and PC programs - no account or internet needed after setup.',
              ],
            ),
            _Block(
              icon: Icons.touch_app_rounded,
              title: 'Touch controls',
              rows: [
                ['Tap', 'Left click'],
                ['Long press', 'Right click'],
                ['Two-finger tap', 'Right click'],
                ['Drag', 'Select, move windows, drag files'],
                ['Two-finger drag', 'Scroll'],
                ['Pinch', 'Zoom (in programs that support it)'],
              ],
            ),
            _Block(
              icon: Icons.keyboard_rounded,
              title: 'Keyboard and special keys',
              lines: [
                'Tap the round button on the desktop, then Keyboard. A bar with Esc, Tab, Ctrl, Alt, Shift, Win, '
                    'arrows and F1-F12 appears above it.',
                'Tap Ctrl (or Alt, Shift, Win) once for the next key only; tap twice to keep it held; a third tap releases it. '
                    'Example: Ctrl, then C copies.',
                'A Bluetooth or USB keyboard and mouse also work.',
              ],
            ),
            _Block(
              icon: Icons.content_paste_rounded,
              title: 'Copy and paste',
              lines: [
                'Copy text in the PC and it is on your phone\'s clipboard too.',
                'To paste phone text into the PC: round button > Paste from phone.',
              ],
            ),
            _Block(
              icon: Icons.storefront_rounded,
              title: 'Install more PC software',
              lines: [
                'Open "App Store" on the desktop, search, tick the program and press Apply.',
                'Or open Terminal and type:  apt update  then  apt install vlc gimp inkscape  (any Debian program).',
              ],
            ),
            _Block(
              icon: Icons.apps_rounded,
              title: 'Windows programs (beta)',
              lines: [
                'Open any .exe file - for example one you downloaded with Firefox inside the PC (it is in Downloads), '
                    'or one in Phone Storage. Installers (setup.exe, .msi) work too.',
                'The first time, Windows support (Wine, about 65 MB) sets itself up in a few minutes. '
                    'Programs that need .NET get .NET support the first time you open one (about 45 MB; on phones this can take 10 minutes or more).',
                'Phones use ARM processors, so Windows programs are translated by Box64 and run slower than on a PC. '
                    'Small tools work best; big programs and games will not.',
                'Windows support runs about 10 background processes of its own, so close Firefox or other big programs first on Android 12 and newer.',
              ],
            ),
            _Block(
              icon: Icons.folder_shared_rounded,
              title: 'Your phone\'s files',
              lines: [
                'Open "Phone Storage" on the desktop. Files saved there show up in your phone\'s gallery and file manager. '
                    'Allow storage access when the app asks.',
              ],
            ),
            _Block(
              icon: Icons.bolt_rounded,
              title: 'Tips for speed',
              lines: [
                'Close other phone apps while using the PC.',
                'Open one big program (Firefox, Writer) at a time.',
                'Android 12 and newer let an app run about 32 background processes. When the PC gets close, '
                    'an orange message appears at the top: close windows you are not using.',
                'Settings > Screen size "Big" makes everything larger and lighter to draw.',
                'Picture "Fast" helps if the screen feels slow.',
              ],
            ),
            _Block(
              icon: Icons.build_circle_rounded,
              title: 'If something goes wrong',
              lines: [
                'If the PC stops by itself, Android probably closed it to free memory - start it again.',
                'On Android 12 and newer, Android limits background processes. If the PC keeps stopping, '
                    'turn on Developer options > "Disable child process restrictions" (where your phone has it).',
                'If the PC does not start at all, try Settings > Compatibility mode.',
                'Settings > Reset the PC gives you a fresh PC (files inside the PC are deleted).',
              ],
            ),
          ],
        ),
      );
}

class _Block extends StatelessWidget {
  const _Block({required this.icon, required this.title, this.lines = const [], this.rows = const []});

  final IconData icon;
  final String title;
  final List<String> lines;
  final List<List<String>> rows;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 14),
        child: Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(icon, color: CpcColors.accent),
                  const SizedBox(width: 10),
                  Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                ],
              ),
              const SizedBox(height: 10),
              for (final line in lines)
                Padding(
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Text(line, style: const TextStyle(color: Color(0xFFC9D5EE), height: 1.45, fontSize: 14)),
                ),
              for (final r in rows)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 5),
                  child: Row(
                    children: [
                      SizedBox(
                        width: 130,
                        child: Text(r[0], style: const TextStyle(color: Color(0xFF93C5FD), fontWeight: FontWeight.w600)),
                      ),
                      Expanded(child: Text(r[1], style: const TextStyle(color: Color(0xFFC9D5EE)))),
                    ],
                  ),
                ),
            ],
          ),
        ),
      );
}
