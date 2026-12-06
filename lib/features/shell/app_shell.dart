import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/naro_theme.dart';
import '../../core/theme/tokens.dart';
import '../../ui/auth_scaffold.dart';
import '../../ui/naro_icon.dart';
import '../../ui/social_widgets.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';

/// The signed-in person's own profile card, for the tab bar and Home.
final myProfileProvider = FutureProvider.autoDispose<ProfileDetail?>((ref) {
  ref.watch(contentVersionProvider);
  final repo = ref.watch(socialRepositoryProvider);
  final id = repo.currentUserId;
  return id == null ? Future.value(null) : repo.profile(id: id);
});

/// The five tabs. Home, Explore, Nano and Profile keep their state; Create
/// opens a sheet.
class AppShell extends ConsumerWidget {
  const AppShell({super.key, required this.shell});

  final StatefulNavigationShell shell;

  // Bar slots: Home, Explore, Create, Nano, Profile. Branches skip Create.
  static const _branchForSlot = {0: 0, 1: 1, 3: 2, 4: 3};

  void _select(BuildContext context, WidgetRef ref, int slot) {
    if (slot == 2) {
      showCreateSheet(context);
      return;
    }
    final branch = _branchForSlot[slot]!;
    ref.read(currentTabProvider.notifier).state = branch;
    shell.goBranch(branch, initialLocation: branch == shell.currentIndex);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final onNano = shell.currentIndex == 2;
    final bar = _TabBar(
      branch: shell.currentIndex,
      profile: ref.watch(myProfileProvider).valueOrNull?.card,
      onSelect: (slot) => _select(context, ref, slot),
    );
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: naroSystemBars(onNano ? Brightness.dark : Theme.of(context).brightness),
      child: Scaffold(
        body: shell,
        bottomNavigationBar: onNano ? Theme(data: buildNaroTheme(Brightness.dark), child: bar) : bar,
      ),
    );
  }
}

class _TabBar extends StatelessWidget {
  const _TabBar({required this.branch, required this.profile, required this.onSelect});

  final int branch;
  final ProfileCard? profile;
  final ValueChanged<int> onSelect;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final slot = switch (branch) { 0 => 0, 1 => 1, 2 => 3, _ => 4 };
    Widget item(int index, NaroGlyph glyph, String label) {
      final selected = slot == index;
      return Expanded(
        child: Semantics(
          button: true,
          selected: selected,
          label: label,
          excludeSemantics: true,
          onTap: () => onSelect(index),
          child: InkResponse(
            onTap: () => onSelect(index),
            radius: 28,
            splashFactory: NoSplash.splashFactory,
            child: Center(
              child: NaroIcon(
                glyph,
                color: selected ? c.textPrimary : c.textSecondary,
                size: 26,
                weight: selected ? 2.2 : 1.5,
              ),
            ),
          ),
        ),
      );
    }

    final profileSelected = slot == 4;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.background,
        border: Border(top: BorderSide(color: c.hairline, width: 0.5)),
      ),
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: 56,
          child: Row(
            children: [
              item(0, NaroGlyph.home, 'Home'),
              item(1, NaroGlyph.search, 'Explore'),
              item(2, NaroGlyph.create, 'Create'),
              item(3, NaroGlyph.nano, 'Nano'),
              Expanded(
                child: Semantics(
                  button: true,
                  selected: profileSelected,
                  label: 'Profile',
                  excludeSemantics: true,
                  onTap: () => onSelect(4),
                  child: InkResponse(
                    onTap: () => onSelect(4),
                    radius: 28,
                    splashFactory: NoSplash.splashFactory,
                    child: Center(
                      child: Container(
                        padding: const EdgeInsets.all(2),
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          border: Border.all(color: profileSelected ? c.textPrimary : Colors.transparent, width: 1.5),
                        ),
                        child: Avatar(profile: profile, size: 24),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// What can be made: a post, a story or a Nano.
Future<void> showCreateSheet(BuildContext context) {
  return showModalBottomSheet<void>(
    context: context,
    backgroundColor: context.naro.background,
    showDragHandle: true,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(Radii.sheet))),
    builder: (sheet) {
      final t = NaroText.of(sheet);
      final c = sheet.naro;
      Widget option(NaroGlyph glyph, String title, String detail, String route) {
        return InkWell(
          onTap: () {
            Navigator.of(sheet).pop();
            context.push(route);
          },
          splashFactory: NoSplash.splashFactory,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: Space.page, vertical: Space.x3),
            child: Row(
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(Radii.control)),
                  alignment: Alignment.center,
                  child: NaroIcon(glyph, color: c.textPrimary, size: 22),
                ),
                const SizedBox(width: Space.x4),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title, style: t.bodyStrong),
                      Text(detail, style: t.caption),
                    ],
                  ),
                ),
              ],
            ),
          ),
        );
      }

      return SafeArea(
        child: Padding(
          padding: const EdgeInsets.only(bottom: Space.x3),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(Space.page, 0, Space.page, Space.x3),
                child: Text('Create', style: t.heading),
              ),
              option(NaroGlyph.image, 'Post', 'Up to 10 photos on your profile and in followers\' feeds', '/create/post'),
              option(NaroGlyph.camera, 'Story', 'A photo that disappears after 24 hours', '/create/story'),
              option(NaroGlyph.nano, 'Nano', 'A short vertical video, up to a minute', '/create/nano'),
            ],
          ),
        ),
      );
    },
  );
}
