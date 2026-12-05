import 'package:flutter/material.dart';

import 'theme.dart';

class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(left: 2, bottom: 10),
        child: Text(
          text.toUpperCase(),
          style: const TextStyle(
            color: CpcColors.muted,
            fontSize: 12,
            fontWeight: FontWeight.w700,
            letterSpacing: 1.1,
          ),
        ),
      );
}

/// Rounded panel used across the app.
class Panel extends StatelessWidget {
  const Panel({super.key, required this.child, this.padding = const EdgeInsets.all(18), this.gradient = false});

  final Widget child;
  final EdgeInsets padding;
  final bool gradient;

  @override
  Widget build(BuildContext context) => Container(
        padding: padding,
        decoration: BoxDecoration(
          color: gradient ? null : CpcColors.surface,
          gradient: gradient
              ? const LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [Color(0xFF15254A), Color(0xFF0F1A33)],
                )
              : null,
          borderRadius: BorderRadius.circular(22),
          border: Border.all(color: gradient ? const Color(0x403B82F6) : CpcColors.line),
        ),
        child: child,
      );
}

/// The app's monitor badge; glows green while the PC runs.
class MonitorBadge extends StatelessWidget {
  const MonitorBadge({super.key, required this.on, this.busy = false, this.size = 64});

  final bool on;
  final bool busy;
  final double size;

  @override
  Widget build(BuildContext context) => SizedBox(
        width: size,
        height: size,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            Container(
              width: size,
              height: size,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(size * 0.28),
                gradient: const LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [Color(0xFF2563EB), Color(0xFF06B6D4)],
                ),
                boxShadow: [
                  BoxShadow(
                    color: (on ? CpcColors.success : CpcColors.primary).withValues(alpha: 0.35),
                    blurRadius: 22,
                    spreadRadius: -4,
                  ),
                ],
              ),
              child: Icon(Icons.desktop_windows_rounded, color: Colors.white, size: size * 0.5),
            ),
            Positioned(
              right: -3,
              bottom: -3,
              child: Container(
                width: size * 0.3,
                height: size * 0.3,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: on ? CpcColors.success : (busy ? CpcColors.warning : const Color(0xFF475569)),
                  border: Border.all(color: CpcColors.background, width: 3),
                ),
              ),
            ),
          ],
        ),
      );
}

class AppChip extends StatelessWidget {
  const AppChip({super.key, required this.icon, required this.label, required this.color});

  final IconData icon;
  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(
          color: CpcColors.surface,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: CpcColors.line),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 30,
              height: 30,
              decoration: BoxDecoration(color: color.withValues(alpha: 0.18), borderRadius: BorderRadius.circular(9)),
              child: Icon(icon, size: 18, color: color),
            ),
            const SizedBox(width: 10),
            Text(label, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
          ],
        ),
      );
}

class InfoRow extends StatelessWidget {
  const InfoRow({super.key, required this.icon, required this.label, required this.value});

  final IconData icon;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 7),
        child: Row(
          children: [
            Icon(icon, size: 20, color: CpcColors.muted),
            const SizedBox(width: 12),
            Text(label, style: const TextStyle(color: CpcColors.muted, fontSize: 14)),
            const Spacer(),
            Flexible(
              child: Text(
                value,
                textAlign: TextAlign.right,
                style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
      );
}

class LinkTile extends StatelessWidget {
  const LinkTile({super.key, required this.icon, required this.label, required this.onTap});

  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Material(
        color: CpcColors.surface,
        borderRadius: BorderRadius.circular(16),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: onTap,
          child: Container(
            height: 58,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: CpcColors.line),
            ),
            child: Row(
              children: [
                Icon(icon, color: CpcColors.accent),
                const SizedBox(width: 12),
                Expanded(child: Text(label, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15))),
                const Icon(Icons.chevron_right_rounded, color: CpcColors.muted),
              ],
            ),
          ),
        ),
      );
}
