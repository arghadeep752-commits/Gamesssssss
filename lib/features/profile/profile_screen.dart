import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/auth_scaffold.dart';
import '../../ui/formatting.dart';
import '../../ui/naro_icon.dart';
import '../../ui/social_widgets.dart';
import '../feed/post_menu.dart';
import '../nano/nano_feed.dart';
import '../shell/app_shell.dart';
import '../social/application/post_pager.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';
import '../social/presentation/post_grid.dart';

/// A profile: yours on the Profile tab (no [username]), or someone else's.
class ProfileScreen extends ConsumerStatefulWidget {
  const ProfileScreen({super.key, this.username});

  final String? username;

  @override
  ConsumerState<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends ConsumerState<ProfileScreen> {
  ProfileDetail? _profile;
  bool _loading = true;
  bool _missing = false;
  String? _error;
  int _tab = 0;
  bool _followBusy = false;
  bool _messageBusy = false;
  final _scroll = ScrollController();

  late final PostPager _photos =
      PostPager((before) => _repo.profilePosts(_profile!.card.id, PostKind.photo, before: before));
  late final PostPager _nanos =
      PostPager((before) => _repo.profilePosts(_profile!.card.id, PostKind.nano, before: before));
  late final PostPager _saved = PostPager((before) => _repo.savedPosts(before: before));

  SocialRepository get _repo => ref.read(socialRepositoryProvider);
  bool get _isTab => widget.username == null;

  PostPager get _active => switch (_tab) {
        1 => _nanos,
        2 => _saved,
        _ => _photos,
      };

  @override
  void initState() {
    super.initState();
    _scroll.addListener(() {
      if (_scroll.position.extentAfter < 600) _active.more();
    });
    _load();
  }

  @override
  void dispose() {
    _scroll.dispose();
    _photos.dispose();
    _nanos.dispose();
    _saved.dispose();
    super.dispose();
  }

  Future<ProfileDetail?> _fetch() {
    final repo = _repo;
    return _isTab ? repo.profile(id: repo.currentUserId) : repo.profile(username: widget.username);
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final profile = await _fetch();
      if (!mounted) return;
      setState(() {
        _profile = profile;
        _missing = profile == null;
      });
      await _loadPosts();
    } on SocialFailure catch (failure) {
      if (mounted) setState(() => _error = failure.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _loadPosts() async {
    final profile = _profile;
    if (profile == null || !profile.canView || profile.blocked) return;
    await Future.wait([
      _photos.refresh(),
      _nanos.refresh(),
      if (profile.isMe) _saved.refresh(),
    ]);
  }

  /// Refetches the header after following, blocking and so on.
  Future<void> _reloadHeader() async {
    final before = _profile;
    try {
      final profile = await _fetch();
      if (!mounted) return;
      setState(() {
        _profile = profile;
        _missing = profile == null;
      });
      if (profile != null && profile.canView && !(before?.canView ?? false)) await _loadPosts();
    } on SocialFailure catch (failure) {
      if (mounted) showNaroMessage(context, failure.message);
    }
  }

  Future<void> _toggleFollow() async {
    final profile = _profile;
    if (profile == null) return;
    final following = profile.following;
    if (following == FollowState.accepted) {
      final yes = await confirm(
        context,
        title: 'Unfollow @${profile.card.username}?',
        message: profile.card.isPrivate
            ? "You'll have to ask again to see their photos and Nanos"
            : "Their posts won't show in your feed anymore",
        action: 'Unfollow',
      );
      if (!yes || !mounted) return;
    }
    setState(() => _followBusy = true);
    try {
      if (following == FollowState.none) {
        await _repo.follow(profile.card.id);
      } else {
        await _repo.unfollow(profile.card.id);
      }
      await _reloadHeader();
      ref.read(contentVersionProvider.notifier).state++;
    } on SocialFailure catch (failure) {
      if (mounted) showNaroMessage(context, failure.message);
    } finally {
      if (mounted) setState(() => _followBusy = false);
    }
  }

  Future<void> _message() async {
    final profile = _profile;
    if (profile == null) return;
    setState(() => _messageBusy = true);
    try {
      final id = await _repo.startConversation(profile.card.id);
      if (mounted) context.push('/messages/$id');
    } on SocialFailure catch (failure) {
      if (mounted) showNaroMessage(context, failure.message);
    } finally {
      if (mounted) setState(() => _messageBusy = false);
    }
  }

  Future<void> _setBlocked(bool block) async {
    final profile = _profile;
    if (profile == null) return;
    if (block) {
      final yes = await confirm(
        context,
        title: 'Block @${profile.card.username}?',
        message: "They won't be able to find your profile, see your posts or message you. NARO won't tell them.",
        action: 'Block',
      );
      if (!yes || !mounted) return;
    }
    try {
      if (block) {
        await _repo.block(profile.card.id);
      } else {
        await _repo.unblock(profile.card.id);
      }
      _photos.items.clear();
      _nanos.items.clear();
      await _reloadHeader();
      if (!block) await _loadPosts();
      ref.read(contentVersionProvider.notifier).state++;
      if (mounted) showNaroMessage(context, block ? 'Blocked' : 'Unblocked');
    } on SocialFailure catch (failure) {
      if (mounted) showNaroMessage(context, failure.message);
    }
  }

  Future<void> _removeFollower() async {
    final profile = _profile;
    if (profile == null) return;
    final yes = await confirm(
      context,
      title: 'Remove follower?',
      message: "NARO won't tell @${profile.card.username} they were removed",
      action: 'Remove',
    );
    if (!yes || !mounted) return;
    try {
      await _repo.removeFollower(profile.card.id);
      await _reloadHeader();
    } on SocialFailure catch (failure) {
      if (mounted) showNaroMessage(context, failure.message);
    }
  }

  Future<void> _moreMenu() async {
    final profile = _profile;
    if (profile == null) return;
    final action = await showActionSheet<String>(
      context,
      actions: [
        ('Copy username', 'copy', false),
        if (profile.followsMe) ('Remove follower', 'remove', true),
        if (profile.blocked) ('Unblock', 'unblock', false) else ('Block', 'block', true),
        ('Report', 'report', true),
      ],
    );
    if (!mounted || action == null) return;
    switch (action) {
      case 'copy':
        await Clipboard.setData(ClipboardData(text: '@${profile.card.username}'));
        if (mounted) showNaroMessage(context, 'Username copied');
      case 'remove':
        await _removeFollower();
      case 'block':
        await _setBlocked(true);
      case 'unblock':
        await _setBlocked(false);
      case 'report':
        await reportFlow(context, ref, targetType: 'profile', targetId: profile.card.id);
    }
  }

  void _shareProfile() {
    final profile = _profile;
    if (profile == null) return;
    SharePlus.instance.share(ShareParams(text: 'Find ${profile.card.displayName} on NARO: @${profile.card.username}'));
  }

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    ref.listen(contentVersionProvider, (_, _) {
      if (_isTab) _load();
    });
    final requests = _isTab ? (ref.watch(unreadCountsProvider).valueOrNull?.requests ?? 0) : 0;
    final profile = _profile;
    final title = profile?.card.username ?? widget.username ?? ref.watch(myProfileProvider).valueOrNull?.card.username ?? '';

    final topBar = SizedBox(
      height: Sizes.topBar,
      child: Row(
        children: [
          if (_isTab)
            const SizedBox(width: Space.page)
          else ...[
            const SizedBox(width: Space.x1),
            const NaroBackButton(),
          ],
          if (profile?.card.isPrivate ?? false) ...[
            NaroIcon(NaroGlyph.lock, color: c.textPrimary, size: 16),
            const SizedBox(width: Space.x1),
          ],
          Expanded(
            child: Semantics(
              header: true,
              child: Text(title, style: t.heading, maxLines: 1, overflow: TextOverflow.ellipsis),
            ),
          ),
          if (_isTab) ...[
            IconTap(glyph: NaroGlyph.create, label: 'Create', onTap: () => showCreateSheet(context)),
            IconTap(glyph: NaroGlyph.menu, label: 'Settings', badge: requests > 0, onTap: () => context.push('/settings')),
          ] else if (profile != null && !profile.isMe)
            IconTap(glyph: NaroGlyph.more, label: 'More options', onTap: _moreMenu),
          const SizedBox(width: Space.x1),
        ],
      ),
    );

    Widget body;
    if (profile == null) {
      body = _loading
          ? const _ProfileSkeleton()
          : Center(
              child: _missing
                  ? const EmptyState(title: "This account isn't available", message: 'The link may be broken, or the account was removed')
                  : EmptyState(
                      title: "Couldn't load this profile",
                      message: _error ?? 'Please try again',
                      actionLabel: 'Try again',
                      onAction: _load,
                    ),
            );
    } else {
      final active = _active;
      body = RefreshIndicator(
        color: c.textPrimary,
        backgroundColor: c.background,
        onRefresh: _load,
        child: ListenableBuilder(
          listenable: Listenable.merge([_photos, _nanos, _saved]),
          builder: (context, _) => CustomScrollView(
            controller: _scroll,
            physics: const AlwaysScrollableScrollPhysics(),
            slivers: [
              SliverToBoxAdapter(
                child: _Header(
                  profile: profile,
                  followBusy: _followBusy,
                  messageBusy: _messageBusy,
                  onFollow: _toggleFollow,
                  onMessage: _message,
                  onUnblock: () => _setBlocked(false),
                  onEdit: () async {
                    await context.push('/settings/edit-profile');
                    if (mounted) _reloadHeader();
                  },
                  onShare: _shareProfile,
                ),
              ),
              if (_isTab && requests > 0)
                SliverToBoxAdapter(
                  child: InkWell(
                    onTap: () => context.push('/requests'),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: Space.page, vertical: Space.x3),
                      child: Row(
                        children: [
                          Expanded(child: Text('Follow requests', style: t.bodyStrong)),
                          Text(compactCount(requests), style: t.bodySecondary),
                          const SizedBox(width: Space.x1),
                          NaroIcon(NaroGlyph.chevronRight, color: c.textMuted, size: 18),
                        ],
                      ),
                    ),
                  ),
                ),
              if (profile.blocked)
                SliverToBoxAdapter(
                  child: EmptyState(
                    title: 'You blocked this account',
                    message: "You won't see each other's posts, and they can't message you",
                    actionLabel: 'Unblock',
                    onAction: () => _setBlocked(false),
                  ),
                )
              else if (!profile.canView)
                const SliverToBoxAdapter(
                  child: EmptyState(
                    glyph: NaroGlyph.lock,
                    title: 'This account is private',
                    message: 'Follow this account to see their photos and Nanos',
                  ),
                )
              else ...[
                SliverPersistentHeader(
                  pinned: true,
                  delegate: _TabsDelegate(
                    index: _tab,
                    showSaved: profile.isMe,
                    colors: c,
                    onSelect: (index) {
                      setState(() => _tab = index);
                      final pager = _active;
                      if (!pager.loaded && !pager.loading) pager.refresh();
                    },
                  ),
                ),
                if (!active.loaded && active.loading)
                  const SliverGridSkeleton(count: 9)
                else if (active.items.isEmpty && active.error != null)
                  SliverToBoxAdapter(
                    child: EmptyState(
                      title: "Couldn't load posts",
                      message: active.error!,
                      actionLabel: 'Try again',
                      onAction: active.refresh,
                    ),
                  )
                else if (active.items.isEmpty)
                  SliverToBoxAdapter(child: _EmptyTab(tab: _tab, own: profile.isMe))
                else
                  SliverPostGrid(
                    posts: active.items,
                    tallTiles: _tab == 1,
                    onOpen: _tab == 1
                        ? (index) => context.push('/nanos', extra: NanoViewerArgs(posts: List.of(_nanos.items), initialIndex: index))
                        : null,
                  ),
                SliverToBoxAdapter(
                  child: SizedBox(
                    height: 72,
                    child: Center(
                      child: active.loadingMore
                          ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))
                          : const SizedBox.shrink(),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      );
    }

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: naroSystemBars(Theme.of(context).brightness),
      child: Scaffold(
        backgroundColor: c.background,
        body: SafeArea(
          bottom: !_isTab,
          child: Column(children: [topBar, Expanded(child: body)]),
        ),
      ),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({
    required this.profile,
    required this.followBusy,
    required this.messageBusy,
    required this.onFollow,
    required this.onMessage,
    required this.onUnblock,
    required this.onEdit,
    required this.onShare,
  });

  final ProfileDetail profile;
  final bool followBusy;
  final bool messageBusy;
  final VoidCallback onFollow;
  final VoidCallback onMessage;
  final VoidCallback onUnblock;
  final VoidCallback onEdit;
  final VoidCallback onShare;

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    final card = profile.card;
    final canOpenLists = profile.canView && !profile.blocked;

    Widget stat(String label, int value, String? route) {
      final content = Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(compactCount(value), style: t.heading.merge(t.tabular)),
          const SizedBox(height: 2),
          Text(label, style: t.caption),
        ],
      );
      return Expanded(
        child: route == null
            ? content
            : Semantics(
                button: true,
                label: '${compactCount(value)} $label',
                excludeSemantics: true,
                child: GestureDetector(behavior: HitTestBehavior.opaque, onTap: () => context.push(route), child: content),
              ),
      );
    }

    return Padding(
      padding: const EdgeInsets.fromLTRB(Space.page, Space.x2, Space.page, Space.x4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Avatar(profile: card, size: 84),
              const SizedBox(width: Space.x4),
              stat('Posts', profile.postCount + profile.nanoCount, null),
              stat('Followers', profile.followerCount, canOpenLists ? '/u/${card.username}/followers' : null),
              stat('Following', profile.followingCount, canOpenLists ? '/u/${card.username}/following' : null),
            ],
          ),
          const SizedBox(height: Space.x3),
          if (card.fullName.trim().isNotEmpty) Text(card.fullName.trim(), style: t.bodyStrong),
          if (profile.bio.isNotEmpty) ...[
            const SizedBox(height: 2),
            Text(profile.bio, style: t.body),
          ],
          if (profile.website.isNotEmpty) ...[
            const SizedBox(height: 2),
            GestureDetector(
              onTap: () async {
                await Clipboard.setData(ClipboardData(text: profile.website));
                if (context.mounted) showNaroMessage(context, 'Link copied');
              },
              child: Text(
                profile.website.replaceFirst(RegExp(r'^https?://'), ''),
                style: t.bodyStrong,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
          if (!profile.isMe && profile.followsMe) ...[
            const SizedBox(height: Space.x1),
            Text('Follows you', style: t.meta),
          ],
          const SizedBox(height: Space.x4),
          if (profile.isMe)
            Row(
              children: [
                Expanded(child: _SmallButton(label: 'Edit profile', onPressed: onEdit)),
                const SizedBox(width: Space.x2),
                Expanded(child: _SmallButton(label: 'Share profile', onPressed: onShare)),
              ],
            )
          else if (profile.blocked)
            _SmallButton(label: 'Unblock', onPressed: onUnblock)
          else
            Row(
              children: [
                Expanded(
                  child: FollowButton(
                    state: profile.following,
                    busy: followBusy,
                    expand: true,
                    onPressed: onFollow,
                  ),
                ),
                const SizedBox(width: Space.x2),
                Expanded(child: _SmallButton(label: 'Message', busy: messageBusy, onPressed: onMessage)),
              ],
            ),
        ],
      ),
    );
  }
}

class _SmallButton extends StatelessWidget {
  const _SmallButton({required this.label, required this.onPressed, this.busy = false});

  final String label;
  final VoidCallback onPressed;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    return Semantics(
      button: true,
      label: label,
      excludeSemantics: true,
      child: Material(
        color: c.surface,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8), side: BorderSide(color: c.hairline)),
        child: InkWell(
          onTap: busy ? null : onPressed,
          borderRadius: BorderRadius.circular(8),
          splashFactory: NoSplash.splashFactory,
          child: Container(
            height: 34,
            alignment: Alignment.center,
            child: busy
                ? const SizedBox.square(dimension: 14, child: CircularProgressIndicator(strokeWidth: 1.5))
                : Text(label, style: t.label.copyWith(fontSize: 14)),
          ),
        ),
      ),
    );
  }
}

class _TabsDelegate extends SliverPersistentHeaderDelegate {
  _TabsDelegate({required this.index, required this.showSaved, required this.colors, required this.onSelect});

  final int index;
  final bool showSaved;
  final NaroColors colors;
  final ValueChanged<int> onSelect;

  @override
  double get minExtent => 44;

  @override
  double get maxExtent => 44;

  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlapsContent) {
    final tabs = [
      (NaroGlyph.grid, 'Photos'),
      (NaroGlyph.nano, 'Nanos'),
      if (showSaved) (NaroGlyph.bookmark, 'Saved'),
    ];
    return Container(
      decoration: BoxDecoration(
        color: colors.background,
        border: Border(bottom: BorderSide(color: colors.hairline, width: 0.5)),
      ),
      child: Row(
        children: [
          for (var i = 0; i < tabs.length; i++)
            Expanded(
              child: Semantics(
                button: true,
                selected: i == index,
                label: tabs[i].$2,
                excludeSemantics: true,
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () => onSelect(i),
                  child: Stack(
                    alignment: Alignment.center,
                    children: [
                      NaroIcon(tabs[i].$1, color: i == index ? colors.textPrimary : colors.textMuted, size: 22),
                      if (i == index)
                        Positioned(left: 0, right: 0, bottom: 0, child: Container(height: 1.5, color: colors.textPrimary)),
                    ],
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  @override
  bool shouldRebuild(_TabsDelegate oldDelegate) =>
      oldDelegate.index != index || oldDelegate.showSaved != showSaved || oldDelegate.colors != colors;
}

class _EmptyTab extends StatelessWidget {
  const _EmptyTab({required this.tab, required this.own});

  final int tab;
  final bool own;

  @override
  Widget build(BuildContext context) {
    return switch (tab) {
      1 => EmptyState(
          glyph: NaroGlyph.nano,
          title: own ? 'Make your first Nano' : 'No Nanos yet',
          message: own ? 'Short vertical videos, up to a minute' : 'Their short videos will show up here',
          actionLabel: own ? 'Make a Nano' : null,
          onAction: own ? () => context.push('/create/nano') : null,
        ),
      2 => const EmptyState(
          glyph: NaroGlyph.bookmark,
          title: 'Nothing saved yet',
          message: 'Save posts to find them here. Only you can see what you save.',
        ),
      _ => EmptyState(
          glyph: NaroGlyph.camera,
          title: own ? 'Share your first photo' : 'No posts yet',
          message: own ? 'Your photos will show up here and in your followers\' feeds' : 'Their photos will show up here',
          actionLabel: own ? 'Share a photo' : null,
          onAction: own ? () => context.push('/create/post') : null,
        ),
    };
  }
}

class _ProfileSkeleton extends StatelessWidget {
  const _ProfileSkeleton();

  @override
  Widget build(BuildContext context) {
    return const Padding(
      padding: EdgeInsets.fromLTRB(Space.page, Space.x2, Space.page, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              SkeletonBox(width: 84, height: 84, circle: true),
              SizedBox(width: Space.x6),
              Expanded(child: SkeletonBox(height: 36)),
            ],
          ),
          SizedBox(height: Space.x4),
          SkeletonBox(width: 140, height: 12),
          SizedBox(height: Space.x2),
          SkeletonBox(width: 220, height: 12),
          SizedBox(height: Space.x5),
          SkeletonBox(height: 34, radius: 8),
        ],
      ),
    );
  }
}
