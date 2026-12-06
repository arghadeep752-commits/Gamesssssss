import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/formatting.dart';
import '../../ui/naro_icon.dart';
import '../../ui/naro_page.dart';
import '../../ui/social_widgets.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';

/// Likes, comments, follows and requests, newest first.
class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  List<AppNotification>? _items;
  String? _error;
  final Map<String, FollowState> _follow = {};
  final Map<int, String> _handled = {};
  final Set<String> _busy = {};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    final repo = ref.read(socialRepositoryProvider);
    try {
      final items = await repo.notifications();
      if (!mounted) return;
      setState(() {
        _items = items;
        for (final n in items) {
          _follow[n.actor.id] = n.actorFollowing;
        }
      });
      if (items.any((n) => !n.read)) {
        await repo.markNotificationsRead();
        ref.invalidate(unreadCountsProvider);
      }
    } on SocialFailure catch (failure) {
      if (mounted) setState(() => _error = failure.message);
    }
  }

  Future<void> _toggleFollow(ProfileCard actor) async {
    final repo = ref.read(socialRepositoryProvider);
    final current = _follow[actor.id] ?? FollowState.none;
    setState(() => _busy.add(actor.id));
    try {
      if (current == FollowState.none) {
        final next = await repo.follow(actor.id);
        if (mounted) setState(() => _follow[actor.id] = next);
      } else {
        await repo.unfollow(actor.id);
        if (mounted) setState(() => _follow[actor.id] = FollowState.none);
      }
      ref.read(contentVersionProvider.notifier).state++;
    } on SocialFailure catch (failure) {
      if (mounted) showNaroMessage(context, failure.message);
    } finally {
      if (mounted) setState(() => _busy.remove(actor.id));
    }
  }

  Future<void> _respond(AppNotification n, bool accept) async {
    setState(() => _busy.add(n.actor.id));
    try {
      await ref.read(socialRepositoryProvider).respondToRequest(n.actor.id, accept: accept);
      if (!mounted) return;
      setState(() => _handled[n.id] = accept ? 'Confirmed' : 'Removed');
      ref.invalidate(unreadCountsProvider);
      ref.read(contentVersionProvider.notifier).state++;
    } on SocialFailure catch (failure) {
      if (mounted) showNaroMessage(context, failure.message);
    } finally {
      if (mounted) setState(() => _busy.remove(n.actor.id));
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    final c = context.naro;
    final items = _items;
    final requests = ref.watch(unreadCountsProvider).valueOrNull?.requests ?? 0;

    Widget body;
    if (items == null) {
      body = _error == null
          ? const Center(child: CircularProgressIndicator(strokeWidth: 2))
          : Center(
              child: EmptyState(title: "Couldn't load activity", message: _error!, actionLabel: 'Try again', onAction: _load),
            );
    } else {
      final fresh = items.where((n) => !n.read).toList();
      final earlier = items.where((n) => n.read).toList();
      body = RefreshIndicator(
        color: c.textPrimary,
        backgroundColor: c.background,
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.only(bottom: Space.x10),
          children: [
            if (requests > 0)
              InkWell(
                onTap: () async {
                  await context.push('/requests');
                  if (mounted) ref.invalidate(unreadCountsProvider);
                },
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: Space.page, vertical: Space.x3),
                  child: Row(
                    children: [
                      Container(
                        width: 44,
                        height: 44,
                        decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: c.hairline)),
                        alignment: Alignment.center,
                        child: NaroIcon(NaroGlyph.lock, color: c.textPrimary, size: 20),
                      ),
                      const SizedBox(width: Space.x3),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('Follow requests', style: t.bodyStrong),
                            Text('Approve or ignore requests', style: t.caption),
                          ],
                        ),
                      ),
                      Text(compactCount(requests), style: t.bodySecondary),
                      const SizedBox(width: Space.x1),
                      NaroIcon(NaroGlyph.chevronRight, color: c.textMuted, size: 18),
                    ],
                  ),
                ),
              ),
            if (items.isEmpty)
              const EmptyState(
                glyph: NaroGlyph.heart,
                title: 'No activity yet',
                message: 'Likes, comments and new followers will show up here',
              ),
            if (fresh.isNotEmpty) ...[
              const SectionLabel('New'),
              for (final n in fresh) _row(n),
            ],
            if (earlier.isNotEmpty) ...[
              const SectionLabel('Earlier'),
              for (final n in earlier) _row(n),
            ],
          ],
        ),
      );
    }
    return NaroPage(title: 'Activity', body: body);
  }

  Widget _row(AppNotification n) {
    final t = NaroText.of(context);
    final c = context.naro;
    final what = n.postIsNano ? 'Nano' : 'post';
    final quote = (n.comment ?? '').replaceAll('\n', ' ');
    final text = switch (n.type) {
      NotificationType.like => 'liked your $what',
      NotificationType.comment => quote.isEmpty ? 'commented on your $what' : 'commented: $quote',
      NotificationType.reply => quote.isEmpty ? 'replied to your comment' : 'replied: $quote',
      NotificationType.follow => 'started following you',
      NotificationType.followRequest => 'asked to follow you',
      NotificationType.followAccept => 'accepted your follow request',
      NotificationType.mention => quote.isEmpty ? 'mentioned you in a $what' : 'mentioned you: $quote',
      NotificationType.commentLike => quote.isEmpty ? 'liked your comment' : 'liked your comment: $quote',
    };
    final aboutPost = n.postId != null &&
        (n.type == NotificationType.like ||
            n.type == NotificationType.comment ||
            n.type == NotificationType.reply ||
            n.type == NotificationType.mention ||
            n.type == NotificationType.commentLike);

    Widget? trailing;
    if (aboutPost) {
      final thumb = n.postThumb;
      trailing = SizedBox.square(
        dimension: 44,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(4),
          child: thumb == null
              ? ColoredBox(
                  color: n.postIsNano ? const Color(0xFF151515) : c.surface,
                  child: Center(
                    child: NaroIcon(n.postIsNano ? NaroGlyph.play : NaroGlyph.image, color: n.postIsNano ? Colors.white : c.textMuted, size: 16),
                  ),
                )
              : NetPhoto(url: mediaUrl(thumb), decodeWidth: 44),
        ),
      );
    } else if (n.type == NotificationType.followRequest) {
      final handled = _handled[n.id];
      trailing = handled != null
          ? Text(handled, style: t.caption)
          : Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                SmallButton(label: 'Confirm', primary: true, busy: _busy.contains(n.actor.id), onPressed: () => _respond(n, true)),
                const SizedBox(width: Space.x2),
                SmallButton(label: 'Delete', onPressed: _busy.contains(n.actor.id) ? null : () => _respond(n, false)),
              ],
            );
    } else if (n.type == NotificationType.follow) {
      trailing = FollowButton(
        state: _follow[n.actor.id] ?? FollowState.none,
        busy: _busy.contains(n.actor.id),
        onPressed: () => _toggleFollow(n.actor),
      );
    }

    void open() {
      if (aboutPost) {
        context.push('/p/${n.postId}');
      } else {
        context.push('/u/${n.actor.username}');
      }
    }

    return InkWell(
      onTap: open,
      splashFactory: NoSplash.splashFactory,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: Space.page, vertical: Space.x2),
        child: Row(
          children: [
            GestureDetector(
              onTap: () => context.push('/u/${n.actor.username}'),
              child: Avatar(profile: n.actor, size: 44),
            ),
            const SizedBox(width: Space.x3),
            Expanded(
              child: Text.rich(
                TextSpan(children: [
                  TextSpan(text: n.actor.username, style: t.bodyStrong),
                  TextSpan(text: ' $text', style: t.body),
                  TextSpan(text: ' ${shortTimeAgo(n.createdAt)}', style: t.meta),
                ]),
                maxLines: 3,
                overflow: TextOverflow.ellipsis,
              ),
            ),
            if (trailing != null) ...[const SizedBox(width: Space.x3), trailing],
          ],
        ),
      ),
    );
  }
}
