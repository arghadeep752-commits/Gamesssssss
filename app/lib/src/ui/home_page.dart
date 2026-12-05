import 'package:flutter/material.dart';

import '../format.dart';
import '../native.dart';
import '../pc_controller.dart';
import '../settings.dart';
import 'desktop_page.dart';
import 'help_page.dart';
import 'log_page.dart';
import 'settings_page.dart';
import 'theme.dart';
import 'widgets.dart';

class HomePage extends StatefulWidget {
  const HomePage({super.key, required this.pc, required this.settings});

  final PcController pc;
  final AppSettings settings;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  PcController get pc => widget.pc;

  @override
  void initState() {
    super.initState();
    _maybeAutostart();
  }

  Future<void> _maybeAutostart() async {
    if (await Native.takeAutostart()) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _start());
    }
  }

  Resolution _resolution() {
    final d = pc.device;
    final size = MediaQuery.sizeOf(context);
    final w = (d?.screenW ?? 0) > 0 ? d!.screenW : size.width;
    final h = (d?.screenH ?? 0) > 0 ? d!.screenH : size.height;
    return resolutionFor(widget.settings.sizePreset, w, h);
  }

  Future<void> _start() async {
    if (pc.running) {
      _openDesktop();
      return;
    }
    final ok = await pc.start(_resolution());
    if (ok && mounted) _openDesktop();
  }

  void _openDesktop() {
    Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (_) => DesktopPage(pc: pc, settings: widget.settings),
    ));
  }

  void _open(Widget page) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => page));

  Future<void> _confirmStop() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Shut down the PC?'),
        content: const Text('Open programs close. Your files and installed apps are kept.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: CpcColors.danger, minimumSize: const Size(0, 44)),
            onPressed: () => Navigator.pop(c, true),
            child: const Text('Shut down'),
          ),
        ],
      ),
    );
    if (ok == true) await pc.stop();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: AnimatedBuilder(
          animation: Listenable.merge([pc, widget.settings]),
          builder: (context, _) => ListView(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 28),
            children: [
              _header(),
              const SizedBox(height: 18),
              _statusCard(),
              const SizedBox(height: 26),
              const SectionTitle('Comes with'),
              _apps(),
              const SizedBox(height: 10),
              const Text(
                'Plus thousands more programs from the App Store inside your PC - '
                'VLC, GIMP, Inkscape, Blender, Python, VS Code-style editors and more.',
                style: TextStyle(color: CpcColors.muted, fontSize: 13, height: 1.4),
              ),
              const SizedBox(height: 26),
              const SectionTitle('This phone'),
              _phone(),
              const SizedBox(height: 18),
              LinkTile(icon: Icons.menu_book_rounded, label: 'How to use Cloud PC', onTap: () => _open(const HelpPage())),
              const SizedBox(height: 10),
              LinkTile(
                icon: Icons.tune_rounded,
                label: 'Settings',
                onTap: () => _open(SettingsPage(pc: pc, settings: widget.settings)),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _header() => Row(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: Image.asset('assets/icon.png', width: 44, height: 44),
          ),
          const SizedBox(width: 12),
          const Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Cloud PC', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, letterSpacing: 0.2)),
                SizedBox(height: 2),
                Text('Your PC, inside your phone', style: TextStyle(color: CpcColors.muted, fontSize: 13)),
              ],
            ),
          ),
        ],
      );

  Widget _statusCard() {
    final phase = pc.phase;
    String title;
    String text;
    final buttons = <Widget>[];

    switch (phase) {
      case PcPhase.idle:
        if (pc.installed) {
          title = 'Your PC is off';
          text = 'Start it to open the desktop. Your files and apps are where you left them.';
          buttons.add(_primary(Icons.power_settings_new_rounded, 'Start PC', _start));
        } else {
          title = 'Set up your PC';
          text = 'One tap does everything: it downloads the PC system (about 400 MB, use Wi-Fi if you can), '
              'installs it and opens the desktop. This happens only once.';
          buttons.add(_primary(Icons.download_rounded, 'Set up & start', _start));
        }
        break;
      case PcPhase.preparing:
      case PcPhase.downloading:
      case PcPhase.verifying:
      case PcPhase.installing:
        title = phase == PcPhase.installing ? 'Installing your PC' : 'Setting up your PC';
        text = pc.detail;
        buttons.add(_secondary(Icons.close_rounded, 'Cancel', pc.cancel));
        break;
      case PcPhase.booting:
        title = 'Starting your PC';
        text = pc.detail;
        buttons.add(_secondary(Icons.close_rounded, 'Cancel', pc.cancel));
        break;
      case PcPhase.running:
        title = 'Your PC is running';
        text = 'It keeps running in the background until you shut it down.';
        buttons.add(_primary(Icons.open_in_full_rounded, 'Open desktop', _openDesktop));
        buttons.add(_secondary(Icons.power_settings_new_rounded, 'Shut down', _confirmStop));
        break;
      case PcPhase.stopping:
        title = 'Shutting down…';
        text = 'Closing programs.';
        break;
      case PcPhase.error:
        title = 'Something went wrong';
        text = pc.error ?? 'Unknown error';
        buttons.add(_primary(Icons.refresh_rounded, 'Try again', () {
          pc.dismissError();
          _start();
        }));
        buttons.add(_secondary(Icons.article_outlined, 'View log', () => _open(const LogPage())));
        break;
    }

    final showBar = pc.busy;
    return Panel(
      gradient: true,
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              MonitorBadge(on: pc.running, busy: pc.busy),
              const SizedBox(width: 16),
              Expanded(
                child: Text(title, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Text(
            text,
            style: TextStyle(
              color: phase == PcPhase.error ? const Color(0xFFFFC9C9) : const Color(0xFFC9D5EE),
              fontSize: 14,
              height: 1.45,
            ),
          ),
          if (showBar) ...[
            const SizedBox(height: 16),
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: LinearProgressIndicator(
                value: pc.progress,
                minHeight: 8,
                backgroundColor: const Color(0x22FFFFFF),
                color: CpcColors.accent,
              ),
            ),
            if (pc.progress != null) ...[
              const SizedBox(height: 8),
              Text('${(pc.progress! * 100).toStringAsFixed(0)}%',
                  style: const TextStyle(color: CpcColors.muted, fontSize: 12, fontWeight: FontWeight.w600)),
            ],
          ],
          if (buttons.isNotEmpty) ...[
            const SizedBox(height: 18),
            Row(
              children: [
                for (var i = 0; i < buttons.length; i++) ...[
                  if (i > 0) const SizedBox(width: 12),
                  Expanded(child: buttons[i]),
                ],
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _primary(IconData icon, String label, VoidCallback onTap) =>
      FilledButton.icon(onPressed: onTap, icon: Icon(icon), label: Text(label));

  Widget _secondary(IconData icon, String label, VoidCallback onTap) =>
      OutlinedButton.icon(onPressed: onTap, icon: Icon(icon, size: 20), label: Text(label));

  Widget _apps() => const Wrap(
        spacing: 10,
        runSpacing: 10,
        children: [
          AppChip(icon: Icons.public_rounded, label: 'Firefox', color: Color(0xFFFF8A3D)),
          AppChip(icon: Icons.description_rounded, label: 'Word & Excel files', color: Color(0xFF60A5FA)),
          AppChip(icon: Icons.slideshow_rounded, label: 'Presentations', color: Color(0xFFF97316)),
          AppChip(icon: Icons.folder_rounded, label: 'Files', color: Color(0xFFFBBF24)),
          AppChip(icon: Icons.terminal_rounded, label: 'Terminal', color: Color(0xFF34D399)),
          AppChip(icon: Icons.code_rounded, label: 'Code editor', color: Color(0xFFA78BFA)),
          AppChip(icon: Icons.brush_rounded, label: 'Paint', color: Color(0xFFF472B6)),
          AppChip(icon: Icons.storefront_rounded, label: 'App Store', color: Color(0xFF22D3EE)),
          AppChip(icon: Icons.apps_rounded, label: 'Windows apps (beta)', color: Color(0xFF38BDF8)),
        ],
      );

  Widget _phone() {
    final d = pc.device;
    if (d == null) return const SizedBox.shrink();
    final lowRam = d.totalRam > 0 && d.totalRam < 3.5 * 1024 * 1024 * 1024;
    return Panel(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      child: Column(
        children: [
          InfoRow(icon: Icons.smartphone_rounded, label: 'Phone', value: d.model),
          InfoRow(icon: Icons.android_rounded, label: 'Android', value: '${d.release} (${d.abi})'),
          InfoRow(icon: Icons.memory_rounded, label: 'Memory', value: formatBytes(d.totalRam)),
          InfoRow(icon: Icons.sd_storage_rounded, label: 'Free storage', value: formatBytes(d.freeBytes)),
          InfoRow(icon: Icons.developer_board_rounded, label: 'Processor', value: '${d.cpus} cores'),
          if (lowRam)
            const Padding(
              padding: EdgeInsets.only(top: 8, bottom: 4),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.info_outline_rounded, size: 18, color: CpcColors.warning),
                  SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'Your phone has little memory. Close other apps while using the PC, '
                      'and open one big program (like Firefox or Writer) at a time.',
                      style: TextStyle(color: CpcColors.muted, fontSize: 12.5, height: 1.4),
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
