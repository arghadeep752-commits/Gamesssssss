import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/glass.dart';
import '../../ui/naro_button.dart';
import '../../ui/naro_icon.dart';
import '../../ui/social_widgets.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';

/// Send a post or Nano to people in NARO chats, or share it to another app.
Future<void> showSendSheet(BuildContext context, Post post) {
  return showNaroSheet<void>(
    context,
    title: post.kind == PostKind.nano ? 'Send this Nano' : 'Send this post',
    scrollControlled: true,
    builder: (sheet) => _SendSheet(post: post),
  );
}

class _SendSheet extends ConsumerStatefulWidget {
  const _SendSheet({required this.post});

  final Post post;

  @override
  ConsumerState<_SendSheet> createState() => _SendSheetState();
}

class _SendSheetState extends ConsumerState<_SendSheet> {
  final _search = TextEditingController();
  final _note = TextEditingController();
  Timer? _debounce;
  int _run = 0;
  List<ProfileCard> _people = const [];
  List<ProfileCard>? _results;
  final Map<String, ProfileCard> _selected = {};
  bool _loading = true;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    _note.dispose();
    super.dispose();
  }

  /// People you chat with first, then people you follow.
  Future<void> _load() async {
    final repo = ref.read(socialRepositoryProvider);
    final me = repo.currentUserId;
    final people = <String, ProfileCard>{};
    try {
      for (final conversation in await repo.conversations()) {
        people[conversation.other.id] = conversation.other;
      }
      if (me != null) {
        for (final entry in await repo.followList(me, followers: false)) {
          people.putIfAbsent(entry.card.id, () => entry.card);
        }
      }
    } on SocialFailure catch (failure) {
      if (mounted) showNaroMessage(context, failure.message);
    }
    if (mounted) {
      setState(() {
        _people = people.values.where((p) => p.id != me).toList();
        _loading = false;
      });
    }
  }

  void _onSearch(String text) {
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

  void _toggle(ProfileCard card) {
    HapticFeedback.selectionClick();
    setState(() {
      if (_selected.remove(card.id) == null) _selected[card.id] = card;
    });
  }

  Future<void> _send() async {
    if (_selected.isEmpty || _sending) return;
    setState(() => _sending = true);
    final repo = ref.read(socialRepositoryProvider);
    final note = _note.text.trim();
    var sent = 0;
    String? problem;
    for (final card in _selected.values) {
      try {
        final conversation = await repo.startConversation(card.id);
        await repo.sendMessage(conversation, '', kind: MessageKind.post, postId: widget.post.id);
        if (note.isNotEmpty) await repo.sendMessage(conversation, note);
        sent++;
      } on SocialFailure catch (failure) {
        problem = failure.message;
      }
    }
    if (!mounted) return;
    setState(() => _sending = false);
    if (sent > 0) {
      HapticFeedback.lightImpact();
      Navigator.of(context).pop();
      showNaroMessage(context, sent == 1 ? 'Sent' : 'Sent to $sent people');
    } else if (problem != null) {
      showNaroMessage(context, problem);
    }
  }

  void _shareOut() {
    final post = widget.post;
    final what = post.kind == PostKind.nano ? 'a Nano' : 'a post';
    final link = post.media.isEmpty ? '' : '\n${post.media.first.url}';
    final caption = post.caption.isEmpty ? '' : '\n\n${post.caption}';
    SharePlus.instance.share(ShareParams(text: 'See $what by @${post.author.username} on NARO$caption$link'));
  }

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final me = ref.read(socialRepositoryProvider).currentUserId;
    final list = (_results ?? _people).where((p) => p.id != me).toList();
    final height = MediaQuery.sizeOf(context).height * 0.66;

    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SizedBox(
        height: height,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(Space.page, 0, Space.page, Space.x2),
              child: TextField(
                controller: _search,
                onChanged: _onSearch,
                style: t.body,
                autocorrect: false,
                decoration: InputDecoration(
                  hintText: 'Search',
                  isDense: true,
                  prefixIcon: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: Space.x3),
                    child: NaroIcon(NaroGlyph.search, color: c.textMuted, size: 18),
                  ),
                  prefixIconConstraints: const BoxConstraints(minWidth: 40, minHeight: 40),
                ),
              ),
            ),
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator(strokeWidth: 2))
                  : list.isEmpty
                      ? Center(
                          child: EmptyState(
                            title: _results == null ? 'No one to send to yet' : 'No one found',
                            message: _results == null ? 'Follow people or search to find someone' : 'Try a different username',
                          ),
                        )
                      : ListView.builder(
                          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                          itemCount: list.length,
                          itemBuilder: (context, index) {
                            final card = list[index];
                            final picked = _selected.containsKey(card.id);
                            return PersonRow(
                              profile: card,
                              onTap: () => _toggle(card),
                              trailing: AnimatedContainer(
                                duration: Motion.quick,
                                curve: Motion.ease,
                                width: 24,
                                height: 24,
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: picked ? c.ink : Colors.transparent,
                                  border: Border.all(color: picked ? c.ink : c.textMuted, width: 1.5),
                                ),
                                alignment: Alignment.center,
                                child: picked ? NaroIcon(NaroGlyph.check, color: c.onInk, size: 14, weight: 2) : null,
                              ),
                            );
                          },
                        ),
            ),
            Container(
              decoration: BoxDecoration(border: Border(top: BorderSide(color: c.hairline, width: 0.5))),
              padding: EdgeInsets.fromLTRB(Space.page, Space.x3, Space.page, Space.x3 + MediaQuery.paddingOf(context).bottom),
              child: _selected.isEmpty
                  ? InkWell(
                      onTap: _shareOut,
                      borderRadius: BorderRadius.circular(Radii.control),
                      splashFactory: NoSplash.splashFactory,
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: Space.x2),
                        child: Row(
                          children: [
                            Container(
                              width: 40,
                              height: 40,
                              decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: c.hairline)),
                              alignment: Alignment.center,
                              child: NaroIcon(NaroGlyph.send, color: c.textPrimary, size: 18),
                            ),
                            const SizedBox(width: Space.x3),
                            Expanded(child: Text('Share to other apps', style: t.bodyStrong)),
                            NaroIcon(NaroGlyph.chevronRight, color: c.textMuted, size: 18),
                          ],
                        ),
                      ),
                    )
                  : Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        TextField(
                          controller: _note,
                          style: t.body,
                          minLines: 1,
                          maxLines: 3,
                          maxLength: 2000,
                          textCapitalization: TextCapitalization.sentences,
                          decoration: const InputDecoration(hintText: 'Add a message', counterText: '', isDense: true),
                        ),
                        const SizedBox(height: Space.x3),
                        NaroButton(
                          label: _selected.length == 1 ? 'Send' : 'Send to ${_selected.length}',
                          loading: _sending,
                          onPressed: _send,
                        ),
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
