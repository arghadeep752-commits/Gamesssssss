import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/tokens.dart';
import '../../ui/glass.dart';
import '../../ui/naro_icon.dart';
import '../../ui/social_widgets.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';

/// Everyone who liked [post], newest first, with a follow button each.
Future<void> showLikersSheet(BuildContext context, Post post) {
  return showNaroSheet<void>(
    context,
    title: 'Likes',
    scrollControlled: true,
    builder: (sheet) => _LikersList(post: post),
  );
}

class _LikersList extends ConsumerStatefulWidget {
  const _LikersList({required this.post});

  final Post post;

  @override
  ConsumerState<_LikersList> createState() => _LikersListState();
}

class _LikersListState extends ConsumerState<_LikersList> {
  List<FollowEntry>? _people;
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
      final people = await ref.read(socialRepositoryProvider).postLikers(widget.post.id);
      if (!mounted) return;
      setState(() {
        _people = people;
        for (final p in people) {
          _states[p.card.id] = p.following;
        }
      });
    } on SocialFailure catch (failure) {
      if (mounted) setState(() => _error = failure.message);
    }
  }

  Future<void> _toggle(ProfileCard card) async {
    final repo = ref.read(socialRepositoryProvider);
    final current = _states[card.id] ?? FollowState.none;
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

  @override
  Widget build(BuildContext context) {
    final me = ref.read(socialRepositoryProvider).currentUserId;
    final people = _people;
    final height = MediaQuery.sizeOf(context).height * 0.6;
    Widget body;
    if (people == null) {
      body = _error == null
          ? const Center(child: CircularProgressIndicator(strokeWidth: 2))
          : Center(child: EmptyState(title: "Couldn't load likes", message: _error!, actionLabel: 'Try again', onAction: _load));
    } else if (people.isEmpty) {
      body = const Center(
        child: EmptyState(glyph: NaroGlyph.heart, title: 'No likes yet', message: 'People who like this post show up here'),
      );
    } else {
      body = ListView.builder(
        padding: EdgeInsets.only(bottom: MediaQuery.paddingOf(context).bottom + Space.x4),
        itemCount: people.length,
        itemBuilder: (context, index) {
          final card = people[index].card;
          return PersonRow(
            profile: card,
            onTap: () {
              final router = GoRouter.of(context);
              Navigator.of(context).pop();
              router.push('/u/${card.username}');
            },
            trailing: card.id == me
                ? null
                : FollowButton(
                    state: _states[card.id] ?? FollowState.none,
                    busy: _busy.contains(card.id),
                    onPressed: () => _toggle(card),
                  ),
          );
        },
      );
    }
    return SizedBox(height: height, child: body);
  }
}
