import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/effects.dart';
import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/theme_mode_controller.dart';
import '../../core/theme/tokens.dart';
import '../../ui/formatting.dart';
import '../../ui/naro_icon.dart';
import '../../ui/naro_page.dart';
import '../../ui/social_widgets.dart';
import '../../ui/theme_mode_selector.dart';
import '../auth/data/auth_repository.dart';
import '../feed/post_menu.dart';
import '../shell/app_shell.dart';
import '../social/data/social_repository.dart';

/// Appearance, privacy, account and the legal pages.
class SettingsScreen extends ConsumerStatefulWidget {
  const SettingsScreen({super.key});

  @override
  ConsumerState<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends ConsumerState<SettingsScreen> {
  bool? _private;
  bool _savingPrivacy = false;
  bool _signingOut = false;
  bool _deleting = false;

  Future<void> _setPrivate(bool value) async {
    final before = _private;
    setState(() {
      _private = value;
      _savingPrivacy = true;
    });
    try {
      await ref.read(socialRepositoryProvider).setPrivate(value);
      ref.read(contentVersionProvider.notifier).state++;
      if (mounted) {
        showNaroMessage(context, value ? 'Your account is private' : 'Your account is public');
      }
    } on SocialFailure catch (failure) {
      if (!mounted) return;
      setState(() => _private = before);
      showNaroMessage(context, failure.message);
    } finally {
      if (mounted) setState(() => _savingPrivacy = false);
    }
  }

  Future<void> _signOut() async {
    final yes = await confirm(context, title: 'Log out of NARO?', message: 'You can log back in any time', action: 'Log out');
    if (!yes || !mounted) return;
    setState(() => _signingOut = true);
    try {
      await ref.read(authRepositoryProvider).signOut();
    } on AuthFailure catch (failure) {
      if (mounted) showNaroMessage(context, failure.message);
    } finally {
      if (mounted) setState(() => _signingOut = false);
    }
  }

  Future<void> _deleteAccount() async {
    final yes = await confirm(
      context,
      title: 'Delete your account?',
      message: 'Your profile, photos, Nanos, stories, comments and messages will be deleted for good. This cannot be undone.',
      action: 'Delete',
    );
    if (!yes || !mounted) return;
    final sure = await confirm(
      context,
      title: 'Are you sure?',
      message: 'Tap Delete forever to remove your NARO account now',
      action: 'Delete forever',
    );
    if (!sure || !mounted) return;
    setState(() => _deleting = true);
    try {
      await ref.read(socialRepositoryProvider).deleteAccount();
    } on SocialFailure catch (failure) {
      if (mounted) showNaroMessage(context, failure.message);
    } finally {
      if (mounted) setState(() => _deleting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final me = ref.watch(myProfileProvider).valueOrNull;
    final requests = ref.watch(unreadCountsProvider).valueOrNull?.requests ?? 0;
    final isPrivate = _private ?? me?.card.isPrivate ?? false;
    final busy = _signingOut || _deleting;

    Widget chevron() => NaroIcon(NaroGlyph.chevronRight, color: c.textMuted, size: 18);

    return NaroPage(
      title: 'Settings',
      body: ListView(
        padding: const EdgeInsets.only(bottom: Space.x12),
        children: [
          const SectionLabel('Appearance'),
          Padding(
            padding: const EdgeInsets.fromLTRB(Space.page, 0, Space.page, Space.x2),
            child: ThemeModeSelector(
              mode: ref.watch(themeModeProvider),
              onChanged: (value) => ref.read(themeModeProvider.notifier).select(value),
            ),
          ),
          ListRow(
            title: 'Glass and 3D effects',
            detail: 'Frosted bars, the story cube and the Nano stack. Turn off on slower phones',
            trailing: NaroSwitch(
              label: 'Glass and 3D effects',
              value: ref.watch(effectsProvider),
              onChanged: (value) => ref.read(effectsProvider.notifier).set(value),
            ),
          ),
          const SectionLabel('Your account'),
          ListRow(title: 'Edit profile', trailing: chevron(), onTap: () => context.push('/settings/edit-profile')),
          ListRow(
            title: 'Private account',
            detail: 'Only people you approve can see your photos, Nanos and stories',
            trailing: NaroSwitch(
              label: 'Private account',
              value: isPrivate,
              onChanged: me == null || _savingPrivacy ? null : _setPrivate,
            ),
          ),
          ListRow(
            title: 'Show activity status',
            detail: "People you message can see when you're active. Turning this off hides theirs too",
            trailing: NaroSwitch(
              label: 'Show activity status',
              value: ref.watch(activityStatusProvider),
              onChanged: (value) => ref.read(activityStatusProvider.notifier).set(value),
            ),
          ),
          ListRow(
            title: 'Follow requests',
            trailing: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (requests > 0) Text(compactCount(requests), style: t.bodySecondary),
                const SizedBox(width: Space.x1),
                chevron(),
              ],
            ),
            onTap: () => context.push('/requests'),
          ),
          ListRow(title: 'Saved', detail: 'On your profile, under the bookmark tab', trailing: chevron(), onTap: () => context.go('/profile')),
          ListRow(title: 'Blocked accounts', trailing: chevron(), onTap: () => context.push('/settings/blocked')),
          const SectionLabel('About'),
          ListRow(title: 'Terms of Service', trailing: chevron(), onTap: () => context.push('/legal/terms')),
          ListRow(title: 'Privacy Policy', trailing: chevron(), onTap: () => context.push('/legal/privacy')),
          ListRow(title: 'Community Guidelines', trailing: chevron(), onTap: () => context.push('/legal/guidelines')),
          const SectionLabel('Signed in'),
          if (me != null)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: Space.page, vertical: Space.x2),
              child: Row(
                children: [
                  Avatar(profile: me.card, size: 36),
                  const SizedBox(width: Space.x3),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(me.card.displayName, style: t.bodyStrong),
                        Text('@${me.card.username}', style: t.caption),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ListRow(
            title: _signingOut ? 'Logging out' : 'Log out',
            onTap: busy ? null : _signOut,
          ),
          ListRow(
            title: _deleting ? 'Deleting your account' : 'Delete account',
            destructive: true,
            onTap: busy ? null : _deleteAccount,
          ),
        ],
      ),
    );
  }
}
