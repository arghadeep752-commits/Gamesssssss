import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/tokens.dart';
import '../../ui/naro_icon.dart';
import '../../ui/naro_page.dart';
import '../../ui/social_widgets.dart';
import '../feed/post_menu.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';

/// Followers or following of one account.
class FollowListScreen extends ConsumerStatefulWidget {
  const FollowListScreen({super.key, required this.username, required this.followers});

  final String username;
  final bool followers;

  @override
  ConsumerState<FollowListScreen> createState() => _FollowListScreenState();
}

class _FollowListScreenState extends ConsumerState<FollowListScreen> {
  List<FollowEntry>? _entries;
  ProfileDetail? _owner;
  String? _error;
  final Map<String, FollowState> _states = {};
  final Set<String> _busy = {};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final repo = ref.read(socialRepositoryProvider);
      final owner = _owner ?? await repo.profile(username: widget.username);
      if (owner == null) {
        if (mounted) setState(() => _error = "This account isn't available");
        return;
      }
      final entries = await repo.followList(owner.card.id, followers: widget.followers);
      if (!mounted) return;
      setState(() {
        _owner = owner;
        _entries = entries;
        _states
          ..clear()
          ..addEntries(entries.map((e) => MapEntry(e.card.id, e.following)));
      });
    } on SocialFailure catch (failure) {
      if (mounted) setState(() => _error = failure.message);
    }
  }

  Future<void> _toggle(ProfileCard card) async {
    final repo = ref.read(socialRepositoryProvider);
    final current = _states[card.id] ?? FollowState.none;
    if (current == FollowState.accepted) {
      final yes = await confirm(
        context,
        title: 'Unfollow @${card.username}?',
        message: "Their posts won't show in your feed anymore",
        action: 'Unfollow',
      );
      if (!yes || !mounted) return;
    }
    setState(() => _busy.add(card.id));
    try {
      if (current == FollowState.none) {
        final next = await repo.follow(card.id);
        if (mounted) setState(() => _states[card.id] = next);
      } else {
        await repo.unfollow(card.id);
        if (mounted) setState(() => _states[card.id] = FollowState.none);
      }
      ref.read(contentVersionProvider.notifier).state++;
    } on SocialFailure catch (failure) {
      if (mounted) showNaroMessage(context, failure.message);
    } finally {
      if (mounted) setState(() => _busy.remove(card.id));
    }
  }

  Future<void> _remove(ProfileCard card) async {
    final yes = await confirm(
      context,
      title: 'Remove follower?',
      message: "NARO won't tell @${card.username} they were removed",
      action: 'Remove',
    );
    if (!yes || !mounted) return;
    setState(() => _busy.add(card.id));
    try {
      await ref.read(socialRepositoryProvider).removeFollower(card.id);
      if (mounted) setState(() => _entries = _entries?.where((e) => e.card.id != card.id).toList());
      ref.read(contentVersionProvider.notifier).state++;
    } on SocialFailure catch (failure) {
      if (mounted) showNaroMessage(context, failure.message);
    } finally {
      if (mounted) setState(() => _busy.remove(card.id));
    }
  }

  @override
  Widget build(BuildContext context) {
    final me = ref.read(socialRepositoryProvider).currentUserId;
    final entries = _entries;
    final ownList = _owner?.isMe ?? false;
    final title = widget.followers ? 'Followers' : 'Following';

    Widget body;
    if (entries == null) {
      body = _error == null
          ? const Center(child: CircularProgressIndicator(strokeWidth: 2))
          : Center(child: EmptyState(title: "Couldn't load $title", message: _error!, actionLabel: 'Try again', onAction: _load));
    } else if (entries.isEmpty) {
      body = Center(
        child: EmptyState(
          title: widget.followers ? 'No followers yet' : 'Not following anyone yet',
          message: widget.followers
              ? 'People who follow @${widget.username} will show up here'
              : 'Accounts @${widget.username} follows will show up here',
        ),
      );
    } else {
      body = RefreshIndicator(
        onRefresh: _load,
        child: ListView.builder(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.symmetric(vertical: Space.x2),
          itemCount: entries.length,
          itemBuilder: (context, index) {
            final card = entries[index].card;
            Widget? trailing;
            if (card.id != me) {
              trailing = ownList && widget.followers
                  ? SmallButton(label: 'Remove', busy: _busy.contains(card.id), onPressed: () => _remove(card))
                  : FollowButton(
                      state: _states[card.id] ?? FollowState.none,
                      busy: _busy.contains(card.id),
                      onPressed: () => _toggle(card),
                    );
            }
            return PersonRow(profile: card, trailing: trailing, onTap: () => context.push('/u/${card.username}'));
          },
        ),
      );
    }
    return NaroPage(title: title, body: body);
  }
}

/// People asking to follow your private account.
class FollowRequestsScreen extends ConsumerStatefulWidget {
  const FollowRequestsScreen({super.key});

  @override
  ConsumerState<FollowRequestsScreen> createState() => _FollowRequestsScreenState();
}

class _FollowRequestsScreenState extends ConsumerState<FollowRequestsScreen> {
  List<ProfileCard>? _requests;
  String? _error;
  final Set<String> _busy = {};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final requests = await ref.read(socialRepositoryProvider).followRequests();
      if (mounted) setState(() => _requests = requests);
    } on SocialFailure catch (failure) {
      if (mounted) setState(() => _error = failure.message);
    }
  }

  Future<void> _respond(ProfileCard card, bool accept) async {
    setState(() => _busy.add(card.id));
    try {
      await ref.read(socialRepositoryProvider).respondToRequest(card.id, accept: accept);
      if (!mounted) return;
      setState(() => _requests = _requests?.where((c) => c.id != card.id).toList());
      ref.invalidate(unreadCountsProvider);
      ref.read(contentVersionProvider.notifier).state++;
      showNaroMessage(context, accept ? '@${card.username} can now see your posts' : 'Request removed');
    } on SocialFailure catch (failure) {
      if (mounted) showNaroMessage(context, failure.message);
    } finally {
      if (mounted) setState(() => _busy.remove(card.id));
    }
  }

  @override
  Widget build(BuildContext context) {
    final requests = _requests;
    Widget body;
    if (requests == null) {
      body = _error == null
          ? const Center(child: CircularProgressIndicator(strokeWidth: 2))
          : Center(child: EmptyState(title: "Couldn't load requests", message: _error!, actionLabel: 'Try again', onAction: _load));
    } else if (requests.isEmpty) {
      body = const Center(
        child: EmptyState(
          glyph: NaroGlyph.lock,
          title: 'No requests',
          message: 'When your account is private, people who ask to follow you show up here',
        ),
      );
    } else {
      body = RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.symmetric(vertical: Space.x2),
          children: [
            for (final card in requests)
              PersonRow(
                profile: card,
                onTap: () => context.push('/u/${card.username}'),
                trailing: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    SmallButton(
                      label: 'Confirm',
                      primary: true,
                      busy: _busy.contains(card.id),
                      onPressed: () => _respond(card, true),
                    ),
                    const SizedBox(width: Space.x2),
                    SmallButton(label: 'Delete', onPressed: _busy.contains(card.id) ? null : () => _respond(card, false)),
                  ],
                ),
              ),
          ],
        ),
      );
    }
    return NaroPage(title: 'Follow requests', body: body);
  }
}

/// Accounts you've blocked, so you can unblock them.
class BlockedAccountsScreen extends ConsumerStatefulWidget {
  const BlockedAccountsScreen({super.key});

  @override
  ConsumerState<BlockedAccountsScreen> createState() => _BlockedAccountsScreenState();
}

class _BlockedAccountsScreenState extends ConsumerState<BlockedAccountsScreen> {
  List<ProfileCard>? _blocked;
  String? _error;
  final Set<String> _busy = {};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final blocked = await ref.read(socialRepositoryProvider).blockedProfiles();
      if (mounted) setState(() => _blocked = blocked);
    } on SocialFailure catch (failure) {
      if (mounted) setState(() => _error = failure.message);
    }
  }

  Future<void> _unblock(ProfileCard card) async {
    setState(() => _busy.add(card.id));
    try {
      await ref.read(socialRepositoryProvider).unblock(card.id);
      if (!mounted) return;
      setState(() => _blocked = _blocked?.where((c) => c.id != card.id).toList());
      ref.read(contentVersionProvider.notifier).state++;
      showNaroMessage(context, '@${card.username} unblocked');
    } on SocialFailure catch (failure) {
      if (mounted) showNaroMessage(context, failure.message);
    } finally {
      if (mounted) setState(() => _busy.remove(card.id));
    }
  }

  @override
  Widget build(BuildContext context) {
    final blocked = _blocked;
    Widget body;
    if (blocked == null) {
      body = _error == null
          ? const Center(child: CircularProgressIndicator(strokeWidth: 2))
          : Center(child: EmptyState(title: "Couldn't load", message: _error!, actionLabel: 'Try again', onAction: _load));
    } else if (blocked.isEmpty) {
      body = const Center(
        child: EmptyState(title: 'No blocked accounts', message: "When you block someone, they'll show up here"),
      );
    } else {
      body = ListView(
        padding: const EdgeInsets.symmetric(vertical: Space.x2),
        children: [
          for (final card in blocked)
            PersonRow(
              profile: card,
              trailing: SmallButton(label: 'Unblock', busy: _busy.contains(card.id), onPressed: () => _unblock(card)),
            ),
        ],
      );
    }
    return NaroPage(title: 'Blocked accounts', body: body);
  }
}
