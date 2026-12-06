import 'dart:async';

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
import '../social/data/presence.dart';
import '../social/data/social_repository.dart';

/// Your direct message threads, most recent first.
class ConversationsScreen extends ConsumerStatefulWidget {
  const ConversationsScreen({super.key});

  @override
  ConsumerState<ConversationsScreen> createState() => _ConversationsScreenState();
}

class _ConversationsScreenState extends ConsumerState<ConversationsScreen> {
  List<Conversation>? _items;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final items = await ref.read(socialRepositoryProvider).conversations();
      if (mounted) setState(() => _items = items);
    } on SocialFailure catch (failure) {
      if (mounted) setState(() => _error = failure.message);
    }
  }

  Future<void> _open(String path) async {
    await context.push(path);
    if (!mounted) return;
    ref.invalidate(unreadCountsProvider);
    _load();
  }

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    final c = context.naro;
    final me = ref.read(socialRepositoryProvider).currentUserId;
    final online = ref.watch(presenceProvider);
    final items = _items;

    Widget body;
    if (items == null) {
      body = _error == null
          ? const Center(child: CircularProgressIndicator(strokeWidth: 2))
          : Center(child: EmptyState(title: "Couldn't load messages", message: _error!, actionLabel: 'Try again', onAction: _load));
    } else if (items.isEmpty) {
      body = Center(
        child: EmptyState(
          glyph: NaroGlyph.send,
          title: 'No messages yet',
          message: 'Send a private message to someone you follow',
          actionLabel: 'New message',
          onAction: () => _open('/messages/new'),
        ),
      );
    } else {
      body = RefreshIndicator(
        color: c.textPrimary,
        backgroundColor: c.background,
        onRefresh: _load,
        child: ListView.builder(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.symmetric(vertical: Space.x2),
          itemCount: items.length,
          itemBuilder: (context, index) {
            final conversation = items[index];
            final last = conversation.lastMessage;
            final fromMe = last?.senderId == me;
            final preview = last == null
                ? 'Say hi'
                : switch (last.kind) {
                    MessageKind.post => fromMe ? 'You sent a post' : 'Sent a post',
                    MessageKind.storyReply => fromMe
                        ? 'You replied to their story'
                        : 'Replied to your story${last.body.isEmpty ? '' : ': ${last.body.replaceAll('\n', ' ')}'}',
                    MessageKind.storyLike => fromMe ? 'You liked their story' : 'Liked your story',
                    MessageKind.text => '${fromMe ? 'You: ' : ''}${last.body.replaceAll('\n', ' ')}',
                  };
            final active = online.contains(conversation.other.id);
            final unread = conversation.unread;
            return InkWell(
              onTap: () => _open('/messages/${conversation.id}'),
              splashFactory: NoSplash.splashFactory,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: Space.page, vertical: Space.x2),
                child: Row(
                  children: [
                    Stack(
                      clipBehavior: Clip.none,
                      children: [
                        Avatar(profile: conversation.other, size: 52),
                        if (active)
                          Positioned(
                            right: 0,
                            bottom: 0,
                            child: Container(
                              width: 14,
                              height: 14,
                              decoration: BoxDecoration(
                                color: c.textPrimary,
                                shape: BoxShape.circle,
                                border: Border.all(color: c.background, width: 2.5),
                              ),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(width: Space.x3),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(conversation.other.displayName, style: unread ? t.bodyStrong : t.body, maxLines: 1, overflow: TextOverflow.ellipsis),
                          const SizedBox(height: 2),
                          Text.rich(
                            TextSpan(children: [
                              TextSpan(text: preview, style: unread ? t.label.copyWith(fontSize: 14) : t.caption),
                              if (last != null) TextSpan(text: '  ${shortTimeAgo(last.createdAt)}', style: t.meta),
                            ]),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ],
                      ),
                    ),
                    if (unread) ...[
                      const SizedBox(width: Space.x3),
                      Container(width: 8, height: 8, decoration: BoxDecoration(color: c.textPrimary, shape: BoxShape.circle)),
                    ],
                  ],
                ),
              ),
            );
          },
        ),
      );
    }

    return NaroPage(
      title: 'Messages',
      actions: [IconTap(glyph: NaroGlyph.plus, label: 'New message', onTap: () => _open('/messages/new'))],
      body: body,
    );
  }
}

/// Pick someone to message: people you follow, or anyone you search for.
class NewMessageScreen extends ConsumerStatefulWidget {
  const NewMessageScreen({super.key});

  @override
  ConsumerState<NewMessageScreen> createState() => _NewMessageScreenState();
}

class _NewMessageScreenState extends ConsumerState<NewMessageScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  int _run = 0;
  List<ProfileCard> _following = const [];
  List<ProfileCard>? _results;
  String? _opening;

  @override
  void initState() {
    super.initState();
    final repo = ref.read(socialRepositoryProvider);
    final me = repo.currentUserId;
    if (me != null) {
      repo.followList(me, followers: false).then((list) {
        if (mounted) setState(() => _following = list.map((e) => e.card).toList());
      }).catchError((Object _) {});
    }
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  void _onChanged(String text) {
    _debounce?.cancel();
    final query = text.trim();
    if (query.isEmpty) {
      setState(() => _results = null);
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 300), () async {
      final run = ++_run;
      try {
        final found = await ref.read(socialRepositoryProvider).searchProfiles(query);
        if (mounted && run == _run) setState(() => _results = found);
      } on SocialFailure catch (failure) {
        if (mounted && run == _run) showNaroMessage(context, failure.message);
      }
    });
  }

  Future<void> _start(ProfileCard card) async {
    if (_opening != null) return;
    setState(() => _opening = card.id);
    try {
      final id = await ref.read(socialRepositoryProvider).startConversation(card.id);
      if (mounted) context.pushReplacement('/messages/$id');
    } on SocialFailure catch (failure) {
      if (mounted) showNaroMessage(context, failure.message);
    } finally {
      if (mounted) setState(() => _opening = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    final c = context.naro;
    final me = ref.read(socialRepositoryProvider).currentUserId;
    final list = (_results ?? _following).where((p) => p.id != me).toList();

    return NaroPage(
      title: 'New message',
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(Space.page, 0, Space.page, Space.x2),
            child: TextField(
              controller: _search,
              autofocus: true,
              onChanged: _onChanged,
              style: t.body,
              autocorrect: false,
              decoration: InputDecoration(
                hintText: 'Search',
                prefixIcon: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: Space.x3),
                  child: NaroIcon(NaroGlyph.search, color: c.textMuted, size: 18),
                ),
                prefixIconConstraints: const BoxConstraints(minWidth: 40, minHeight: 40),
              ),
            ),
          ),
          if (_results == null && _following.isNotEmpty)
            Align(
              alignment: Alignment.centerLeft,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(Space.page, Space.x2, Space.page, Space.x1),
                child: Text('Following', style: t.meta),
              ),
            ),
          Expanded(
            child: list.isEmpty
                ? Center(
                    child: EmptyState(
                      title: _results == null ? 'Find someone' : 'No one found',
                      message: _results == null ? 'Search by username or name' : 'Try a different username',
                    ),
                  )
                : ListView.builder(
                    keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                    itemCount: list.length,
                    itemBuilder: (context, index) {
                      final card = list[index];
                      return PersonRow(
                        profile: card,
                        onTap: () => _start(card),
                        trailing: _opening == card.id
                            ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
                            : null,
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}
