import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/glass.dart';
import '../../ui/naro_icon.dart';
import '../../ui/naro_mark.dart';
import '../../ui/social_widgets.dart';
import '../shell/app_shell.dart';
import '../social/application/post_pager.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';
import '../stories/story_viewer.dart';
import 'post_card.dart';

class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> {
  late final PostPager _feed = PostPager((before) => ref.read(socialRepositoryProvider).homeFeed(before: before));
  final _scroll = ScrollController();
  List<StoryGroup> _stories = const [];
  List<ProfileCard> _suggested = const [];

  @override
  void initState() {
    super.initState();
    _scroll.addListener(() {
      if (_scroll.position.extentAfter < 900) _feed.more();
    });
    _refresh();
  }

  @override
  void dispose() {
    _scroll.dispose();
    _feed.dispose();
    super.dispose();
  }

  Future<void> _refresh() async {
    final repo = ref.read(socialRepositoryProvider);
    ref.invalidate(unreadCountsProvider);
    await Future.wait([
      _feed.refresh(),
      repo.storyTray().then((value) {
        if (mounted) setState(() => _stories = value);
      }).catchError((Object _) {}),
      repo.suggestedProfiles().then((value) {
        if (mounted) setState(() => _suggested = value);
      }).catchError((Object _) {}),
    ]);
  }

  Future<void> _openStories(int index) async {
    await context.push('/stories', extra: StoryViewerArgs(groups: _stories, initialGroup: index));
    if (mounted) {
      final fresh = await ref.read(socialRepositoryProvider).storyTray().catchError((Object _) => _stories);
      if (mounted) setState(() => _stories = fresh);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    ref.listen(contentVersionProvider, (_, _) => _refresh());
    final unread = ref.watch(unreadCountsProvider).valueOrNull ?? const UnreadCounts();
    final me = ref.watch(myProfileProvider).valueOrNull;

    final insets = MediaQuery.paddingOf(context);
    return Scaffold(
      backgroundColor: c.background,
      body: RefreshIndicator(
          color: c.textPrimary,
          backgroundColor: c.background,
          edgeOffset: insets.top,
          onRefresh: _refresh,
          child: ListenableBuilder(
            listenable: _feed,
            builder: (context, _) {
              final items = _feed.items;
              return CustomScrollView(
                controller: _scroll,
                physics: const AlwaysScrollableScrollPhysics(),
                slivers: [
                  // Frosted so the feed shows through as it scrolls under.
                  SliverAppBar(
                    floating: true,
                    snap: true,
                    backgroundColor: Colors.transparent,
                    surfaceTintColor: Colors.transparent,
                    scrolledUnderElevation: 0,
                    elevation: 0,
                    flexibleSpace: Glass(
                      border: Border(bottom: BorderSide(color: c.hairline, width: 0.5)),
                      child: const SizedBox.expand(),
                    ),
                    titleSpacing: Space.page,
                    toolbarHeight: 56,
                    title: const Align(alignment: Alignment.centerLeft, child: NaroMark(size: 20)),
                    actions: [
                      IconTap(
                        glyph: NaroGlyph.heart,
                        label: 'Notifications',
                        badge: unread.notifications > 0,
                        onTap: () async {
                          await context.push('/notifications');
                          if (mounted) ref.invalidate(unreadCountsProvider);
                        },
                      ),
                      IconTap(
                        glyph: NaroGlyph.send,
                        label: 'Messages',
                        badge: unread.messages > 0,
                        onTap: () async {
                          await context.push('/messages');
                          if (mounted) ref.invalidate(unreadCountsProvider);
                        },
                      ),
                      const SizedBox(width: Space.x2),
                    ],
                  ),
                  SliverToBoxAdapter(
                    child: _StoriesTray(
                      me: me?.card,
                      groups: _stories,
                      onOpen: _openStories,
                      onAdd: () => context.push('/create/story'),
                    ),
                  ),
                  SliverToBoxAdapter(child: Divider(height: 1, thickness: 0.5, color: c.hairline)),
                  if (!_feed.loaded && _feed.loading)
                    const SliverToBoxAdapter(child: Column(children: [PostSkeleton(), PostSkeleton()]))
                  else if (items.isEmpty && _feed.error != null)
                    SliverToBoxAdapter(
                      child: EmptyState(
                        title: "Couldn't load your feed",
                        message: _feed.error!,
                        actionLabel: 'Try again',
                        onAction: _refresh,
                      ),
                    )
                  else if (items.isEmpty)
                    SliverToBoxAdapter(child: _EmptyFeed(suggested: _suggested, onChanged: _refresh))
                  else
                    SliverList.builder(
                      itemCount: items.length + 1,
                      itemBuilder: (context, index) {
                        if (index == items.length) {
                          return Padding(
                            padding: const EdgeInsets.symmetric(vertical: Space.x6),
                            child: Center(
                              child: _feed.loadingMore
                                  ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))
                                  : _feed.done && items.length > 3
                                      ? Text("You're all caught up", style: NaroText.of(context).caption)
                                      : const SizedBox.shrink(),
                            ),
                          );
                        }
                        final post = items[index];
                        return PostCard(
                          key: ValueKey(post.id),
                          post: post,
                          onChanged: _feed.replace,
                          onRemoved: _feed.remove,
                        );
                      },
                    ),
                  // Room to scroll the last post clear of the tab bar.
                  SliverToBoxAdapter(child: SizedBox(height: insets.bottom + Space.x4)),
                ],
              );
            },
          ),
      ),
    );
  }
}

class _StoriesTray extends StatelessWidget {
  const _StoriesTray({required this.me, required this.groups, required this.onOpen, required this.onAdd});

  final ProfileCard? me;
  final List<StoryGroup> groups;
  final ValueChanged<int> onOpen;
  final VoidCallback onAdd;

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    final mineIndex = groups.indexWhere((g) => g.author.id == me?.id);
    final others = [
      for (var i = 0; i < groups.length; i++)
        if (i != mineIndex) i,
    ];

    Widget bubble({required Widget avatar, required String label, required VoidCallback onTap, VoidCallback? onLongPress, required String semantics}) {
      return Semantics(
        button: true,
        label: semantics,
        excludeSemantics: true,
        child: GestureDetector(
          onTap: onTap,
          onLongPress: onLongPress,
          child: SizedBox(
            width: 76,
            child: Column(
              children: [
                avatar,
                const SizedBox(height: Space.x1),
                Text(label, style: t.meta.copyWith(color: context.naro.textPrimary), maxLines: 1, overflow: TextOverflow.ellipsis),
              ],
            ),
          ),
        ),
      );
    }

    return SizedBox(
      height: 104,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: Space.x3, vertical: Space.x2),
        children: [
          bubble(
            avatar: StoryAvatar(
              profile: me,
              remaining: mineIndex >= 0 ? groups[mineIndex].remaining : 0.0,
              showAdd: mineIndex < 0,
            ),
            label: 'Your story',
            semantics: mineIndex >= 0 ? 'Your story. Long press to add another' : 'Add to your story',
            onTap: mineIndex >= 0 ? () => onOpen(mineIndex) : onAdd,
            onLongPress: onAdd,
          ),
          for (final i in others)
            bubble(
              avatar: StoryAvatar(profile: groups[i].author, remaining: groups[i].remaining, seen: groups[i].allViewed),
              label: groups[i].author.username,
              semantics: "${groups[i].author.username}'s story${groups[i].allViewed ? ', seen' : ''}",
              onTap: () => onOpen(i),
            ),
        ],
      ),
    );
  }
}

class _EmptyFeed extends ConsumerStatefulWidget {
  const _EmptyFeed({required this.suggested, required this.onChanged});

  final List<ProfileCard> suggested;
  final VoidCallback onChanged;

  @override
  ConsumerState<_EmptyFeed> createState() => _EmptyFeedState();
}

class _EmptyFeedState extends ConsumerState<_EmptyFeed> {
  final Map<String, FollowState> _states = {};
  final Set<String> _busy = {};

  Future<void> _toggle(ProfileCard card) async {
    final repo = ref.read(socialRepositoryProvider);
    final current = _states[card.id] ?? FollowState.none;
    setState(() => _busy.add(card.id));
    try {
      if (current == FollowState.none) {
        final next = await repo.follow(card.id);
        if (mounted) setState(() => _states[card.id] = next);
        if (next == FollowState.accepted) widget.onChanged();
      } else {
        await repo.unfollow(card.id);
        if (mounted) setState(() => _states[card.id] = FollowState.none);
      }
    } on SocialFailure catch (failure) {
      if (mounted) showNaroMessage(context, failure.message);
    } finally {
      if (mounted) setState(() => _busy.remove(card.id));
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        EmptyState(
          glyph: NaroGlyph.home,
          title: 'Your feed is quiet',
          message: widget.suggested.isEmpty
              ? 'Share your first post, or find people to follow in Explore'
              : 'Follow people to see their photos here, or share your first post',
          actionLabel: 'Share a post',
          onAction: () => context.push('/create/post'),
        ),
        if (widget.suggested.isNotEmpty) ...[
          Padding(
            padding: const EdgeInsets.fromLTRB(Space.page, 0, Space.page, Space.x2),
            child: Text('Suggested for you', style: t.bodyStrong),
          ),
          for (final card in widget.suggested)
            PersonRow(
              profile: card,
              onTap: () => context.push('/u/${card.username}'),
              trailing: FollowButton(
                state: _states[card.id] ?? FollowState.none,
                busy: _busy.contains(card.id),
                onPressed: () => _toggle(card),
              ),
            ),
          const SizedBox(height: Space.x8),
        ],
      ],
    );
  }
}
