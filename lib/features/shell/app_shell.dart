import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/effects.dart';
import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/naro_theme.dart';
import '../../core/theme/tokens.dart';
import '../../ui/auth_scaffold.dart';
import '../../ui/glass.dart';
import '../../ui/naro_icon.dart';
import '../../ui/social_widgets.dart';
import '../social/data/models.dart';
import '../social/data/presence.dart';
import '../social/data/social_repository.dart';

/// The signed-in person's own profile card, for the tab bar and Home.
final myProfileProvider = FutureProvider.autoDispose<ProfileDetail?>((ref) {
  ref.watch(contentVersionProvider);
  final repo = ref.watch(socialRepositoryProvider);
  final id = repo.currentUserId;
  return id == null ? Future.value(null) : repo.profile(id: id);
});

/// Height of the tab bar above the phone's own navigation area.
const tabBarHeight = 56.0;

/// The five tabs. Home, Explore, Nano and Profile keep their state; Create
/// opens a sheet. Content scrolls under the glass tab bar.
class AppShell extends ConsumerStatefulWidget {
  const AppShell({super.key, required this.shell});

  final StatefulNavigationShell shell;

  @override
  ConsumerState<AppShell> createState() => _AppShellState();
}

class _AppShellState extends ConsumerState<AppShell> with SingleTickerProviderStateMixin {
  // Bar slots: Home, Explore, Create, Nano, Profile. Branches skip Create.
  static const _branchForSlot = {0: 0, 1: 1, 3: 2, 4: 3};
  static final _dark = buildNaroTheme(Brightness.dark);

  late final AnimationController _switch = AnimationController(vsync: this, duration: Motion.page, value: 1);
  late final Animation<double> _fade = CurvedAnimation(parent: _switch, curve: Motion.ease);

  @override
  void dispose() {
    _switch.dispose();
    super.dispose();
  }

  void _select(int slot) {
    HapticFeedback.selectionClick();
    if (slot == 2) {
      showCreateSheet(context);
      return;
    }
    final branch = _branchForSlot[slot]!;
    final same = branch == widget.shell.currentIndex;
    ref.read(currentTabProvider.notifier).state = branch;
    widget.shell.goBranch(branch, initialLocation: same);
    // A short fade through when the tab changes, not when it's tapped again.
    if (!same && NaroEffects.of(context)) _switch.forward(from: 0);
  }

  @override
  Widget build(BuildContext context) {
    // Keeps "Active now" sharing alive while you're signed in, without
    // rebuilding the shell every time someone comes or goes.
    ref.listen(presenceProvider, (_, _) {});
    final onNano = widget.shell.currentIndex == 2;
    final bar = _TabBar(
      branch: widget.shell.currentIndex,
      profile: ref.watch(myProfileProvider).valueOrNull?.card,
      onSelect: _select,
    );
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: naroSystemBars(onNano ? Brightness.dark : Theme.of(context).brightness),
      child: Scaffold(
        extendBody: true,
        body: FadeTransition(
          opacity: Tween<double>(begin: 0.4, end: 1).animate(_fade),
          child: SlideTransition(
            position: Tween<Offset>(begin: const Offset(0, 0.012), end: Offset.zero).animate(_fade),
            child: widget.shell,
          ),
        ),
        bottomNavigationBar: onNano ? Theme(data: _dark, child: bar) : bar,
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

    Widget item(int index, String label, Widget Function(bool selected) icon) {
      final selected = slot == index;
      return Expanded(
        child: Semantics(
          button: true,
          selected: selected,
          label: label,
          excludeSemantics: true,
          onTap: () => onSelect(index),
          child: _PressScale(
            onTap: () => onSelect(index),
            child: Center(child: icon(selected)),
          ),
        ),
      );
    }

    Widget glyph(NaroGlyph g, bool selected) => AnimatedSwitcher(
          duration: Motion.quick,
          switchInCurve: Motion.ease,
          child: NaroIcon(
            g,
            key: ValueKey(selected),
            color: selected ? c.textPrimary : c.textSecondary,
            size: 26,
            weight: selected ? 2.2 : 1.5,
          ),
        );

    return Glass(
      border: Border(top: BorderSide(color: c.hairline, width: 0.5)),
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: tabBarHeight,
          child: Row(
            children: [
              item(0, 'Home', (s) => glyph(NaroGlyph.home, s)),
              item(1, 'Explore', (s) => glyph(NaroGlyph.search, s)),
              item(2, 'Create', (s) => glyph(NaroGlyph.create, s)),
              item(3, 'Nano', (s) => glyph(NaroGlyph.nano, s)),
              item(
                4,
                'Profile',
                (selected) => AnimatedContainer(
                  duration: Motion.quick,
                  curve: Motion.ease,
                  padding: const EdgeInsets.all(2),
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    border: Border.all(color: selected ? c.textPrimary : Colors.transparent, width: 1.5),
                  ),
                  child: Avatar(profile: profile, size: 24),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Shrinks a touch while pressed, so taps feel physical.
class _PressScale extends StatefulWidget {
  const _PressScale({required this.child, required this.onTap});

  final Widget child;
  final VoidCallback onTap;

  @override
  State<_PressScale> createState() => _PressScaleState();
}

class _PressScaleState extends State<_PressScale> {
  bool _down = false;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTapDown: (_) => setState(() => _down = true),
      onTapUp: (_) => setState(() => _down = false),
      onTapCancel: () => setState(() => _down = false),
      onTap: widget.onTap,
      child: AnimatedScale(
        scale: _down ? 0.88 : 1,
        duration: Motion.press,
        curve: Motion.ease,
        child: widget.child,
      ),
    );
  }
}

/// What can be made: a post, a story or a Nano.
Future<void> showCreateSheet(BuildContext context) {
  return showNaroSheet<void>(
    context,
    title: 'Create',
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
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(
                    color: c.surface.withValues(alpha: 0.8),
                    borderRadius: BorderRadius.circular(Radii.control + 2),
                    border: Border.all(color: c.hairline, width: 0.5),
                  ),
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
                NaroIcon(NaroGlyph.chevronRight, color: c.textMuted, size: 18),
              ],
            ),
          ),
        );
      }

      return SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.only(bottom: Space.x3),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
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
