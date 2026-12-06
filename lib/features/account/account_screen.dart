import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/theme_mode_controller.dart';
import '../../core/theme/tokens.dart';
import '../../ui/auth_scaffold.dart';
import '../../ui/field_message.dart';
import '../../ui/naro_button.dart';
import '../../ui/naro_mark.dart';
import '../auth/application/auth_session.dart';
import '../auth/data/auth_repository.dart';

/// Where people land once signed in: who they are, the theme, and log out.
class AccountScreen extends ConsumerStatefulWidget {
  const AccountScreen({super.key});

  @override
  ConsumerState<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends ConsumerState<AccountScreen> {
  bool _signingOut = false;
  String? _error;

  Future<void> _signOut() async {
    setState(() {
      _signingOut = true;
      _error = null;
    });
    try {
      await ref.read(authRepositoryProvider).signOut();
    } on AuthFailure catch (failure) {
      if (mounted) setState(() => _error = failure.message);
    } finally {
      if (mounted) setState(() => _signingOut = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final profile = ref.watch(profileProvider);
    final mode = ref.watch(themeModeProvider);

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: naroSystemBars(Theme.of(context).brightness),
      child: Scaffold(
        backgroundColor: c.background,
        body: SafeArea(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(Space.page, Space.x4, Space.page, Space.x6),
            children: [
              const SizedBox(height: Space.x2),
              const Align(alignment: Alignment.centerLeft, child: NaroMark(size: 16)),
              const SizedBox(height: Space.x10),
              profile.when(
                data: (p) => p == null ? const _HeaderPlaceholder() : _ProfileHeader(profile: p),
                loading: () => const _HeaderPlaceholder(),
                error: (error, _) => _HeaderError(onRetry: () => ref.invalidate(profileProvider)),
              ),
              const SizedBox(height: Space.x10),
              const _SectionLabel('Appearance'),
              const SizedBox(height: Space.x3),
              ThemeModeSelector(
                mode: mode,
                onChanged: (value) => ref.read(themeModeProvider.notifier).select(value),
              ),
              const SizedBox(height: Space.x10),
              const _SectionLabel('Account'),
              const SizedBox(height: Space.x1),
              _InfoRow(label: 'Email', value: profile.valueOrNull?.email ?? ''),
              _InfoRow(
                label: 'Visibility',
                value: profile.valueOrNull == null ? '' : (profile.value!.isPrivate ? 'Private' : 'Public'),
                last: true,
              ),
              const SizedBox(height: Space.x8),
              if (_error != null) ...[
                FieldMessage.error(_error!),
                const SizedBox(height: Space.x3),
              ],
              NaroButton(
                label: 'Log out',
                kind: NaroButtonKind.secondary,
                loading: _signingOut,
                onPressed: _signOut,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ProfileHeader extends StatelessWidget {
  const _ProfileHeader({required this.profile});

  final Profile profile;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final name = profile.fullName.isNotEmpty ? profile.fullName : (profile.username ?? profile.email);
    final initial = name.isEmpty ? '?' : name.characters.first.toUpperCase();
    return Row(
      children: [
        Container(
          width: 64,
          height: 64,
          alignment: Alignment.center,
          decoration: BoxDecoration(color: c.surface, shape: BoxShape.circle, border: Border.all(color: c.hairline)),
          child: Text(initial, style: t.heading.copyWith(fontSize: 24)),
        ),
        const SizedBox(width: Space.x4),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(name, style: t.heading, maxLines: 1, overflow: TextOverflow.ellipsis),
              const SizedBox(height: 2),
              Text(
                profile.username == null ? profile.email : '@${profile.username}',
                style: t.bodySecondary,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// Plain blocks in the header's shape while it loads. No shimmer.
class _HeaderPlaceholder extends StatelessWidget {
  const _HeaderPlaceholder();

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    Widget bar(double width, double height) => Container(
          width: width,
          height: height,
          decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(4)),
        );
    return Row(
      children: [
        Container(width: 64, height: 64, decoration: BoxDecoration(color: c.surface, shape: BoxShape.circle)),
        const SizedBox(width: Space.x4),
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [bar(140, 20), const SizedBox(height: Space.x2), bar(96, 16)],
        ),
      ],
    );
  }
}

class _HeaderError extends StatelessWidget {
  const _HeaderError({required this.onRetry});

  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        const Expanded(child: FieldMessage.error("Couldn't load your profile")),
        NaroLink(label: 'Try again', onPressed: onRetry),
      ],
    );
  }
}

class _SectionLabel extends StatelessWidget {
  const _SectionLabel(this.text);

  final String text;

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    return Semantics(header: true, child: Text(text, style: t.label.copyWith(color: context.naro.textSecondary)));
  }
}

class _InfoRow extends StatelessWidget {
  const _InfoRow({required this.label, required this.value, this.last = false});

  final String label;
  final String value;
  final bool last;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    return Container(
      height: Sizes.field,
      decoration: BoxDecoration(
        border: last ? null : Border(bottom: BorderSide(color: c.hairline)),
      ),
      child: Row(
        children: [
          Text(label, style: t.bodySecondary),
          const SizedBox(width: Space.x4),
          Expanded(
            child: Text(
              value,
              style: t.body,
              textAlign: TextAlign.right,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ],
      ),
    );
  }
}

/// System, Light or Dark as one segmented control.
class ThemeModeSelector extends StatelessWidget {
  const ThemeModeSelector({super.key, required this.mode, required this.onChanged});

  final ThemeMode mode;
  final ValueChanged<ThemeMode> onChanged;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    const options = [
      (ThemeMode.system, 'System'),
      (ThemeMode.light, 'Light'),
      (ThemeMode.dark, 'Dark'),
    ];
    return Container(
      height: 44,
      padding: const EdgeInsets.all(Space.x1),
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(Radii.control),
        border: Border.all(color: c.hairline),
      ),
      child: Row(
        children: [
          for (final (value, label) in options)
            Expanded(
              child: Semantics(
                button: true,
                selected: value == mode,
                label: '$label theme',
                excludeSemantics: true,
                onTap: () => onChanged(value),
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () => onChanged(value),
                  child: AnimatedContainer(
                    duration: Motion.quick,
                    curve: Motion.ease,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: value == mode ? c.background : Colors.transparent,
                      // Nested radius: the control's 10 minus its 4 padding.
                      borderRadius: BorderRadius.circular(Radii.control - Space.x1),
                      border: Border.all(color: value == mode ? c.hairline : Colors.transparent),
                    ),
                    child: Text(
                      label,
                      style: t.label.copyWith(
                        fontSize: 14,
                        color: value == mode ? c.textPrimary : c.textSecondary,
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
