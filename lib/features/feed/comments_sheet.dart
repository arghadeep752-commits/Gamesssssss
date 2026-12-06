import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/formatting.dart';
import '../../ui/glass.dart';
import '../../ui/naro_icon.dart';
import '../../ui/social_widgets.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';
import 'post_menu.dart';

/// Opens the comments for [post]; [onCount] hears about every change.
Future<void> showCommentsSheet(BuildContext context, Post post, {ValueChanged<int>? onCount}) {
  return showNaroSheet<void>(
    context,
    scrollControlled: true,
    builder: (sheet) => _CommentsSheet(post: post, onCount: onCount),
  );
}

class _CommentsSheet extends ConsumerStatefulWidget {
  const _CommentsSheet({required this.post, this.onCount});

  final Post post;
  final ValueChanged<int>? onCount;

  @override
  ConsumerState<_CommentsSheet> createState() => _CommentsSheetState();
}

class _CommentsSheetState extends ConsumerState<_CommentsSheet> {
  final _input = TextEditingController();
  final _focus = FocusNode();
  List<Comment>? _comments;
  String? _error;
  Comment? _replyTo;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _input.dispose();
    _focus.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final list = await ref.read(socialRepositoryProvider).comments(widget.post.id);
      if (mounted) setState(() => _comments = list);
    } on SocialFailure catch (failure) {
      if (mounted) setState(() => _error = failure.message);
    }
  }

  Future<void> _send() async {
    final body = _input.text.trim();
    if (body.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      final comment = await ref.read(socialRepositoryProvider).addComment(widget.post.id, body, parentId: _replyTo?.id);
      if (!mounted) return;
      _input.clear();
      setState(() {
        _comments = [...?_comments, comment];
        _replyTo = null;
      });
      widget.onCount?.call(_comments!.length);
    } on SocialFailure catch (failure) {
      if (mounted) showNaroMessage(context, failure.message);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _like(Comment comment) async {
    final liked = !comment.liked;
    void put(Comment next) {
      setState(() => _comments = [for (final c in _comments ?? const <Comment>[]) c.id == next.id ? next : c]);
    }

    put(comment.copyWith(liked: liked, likeCount: comment.likeCount + (liked ? 1 : -1)));
    try {
      final count = await ref.read(socialRepositoryProvider).setCommentLike(comment.id, liked);
      if (mounted) put(comment.copyWith(liked: liked, likeCount: count));
    } on SocialFailure catch (failure) {
      if (!mounted) return;
      put(comment);
      showNaroMessage(context, failure.message);
    }
  }

  Future<void> _options(Comment comment) async {
    final mine = comment.author.id == ref.read(socialRepositoryProvider).currentUserId;
    final action = await showActionSheet<String>(
      context,
      actions: [
        ('Reply', 'reply', false),
        if (comment.canDelete) ('Delete', 'delete', true),
        if (!mine) ('Report', 'report', true),
      ],
    );
    if (!mounted || action == null) return;
    if (action == 'reply') {
      setState(() => _replyTo = comment);
      _focus.requestFocus();
    } else if (action == 'report') {
      await reportFlow(context, ref, targetType: 'comment', targetId: comment.id);
    } else if (action == 'delete') {
      try {
        await ref.read(socialRepositoryProvider).deleteComment(comment.id);
        if (mounted) {
          setState(() => _comments = _comments?.where((c) => c.id != comment.id && c.parentId != comment.id).toList());
          widget.onCount?.call(_comments?.length ?? 0);
        }
      } on SocialFailure catch (failure) {
        if (mounted) showNaroMessage(context, failure.message);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final comments = _comments;
    final top = comments?.where((x) => x.parentId == null).toList() ?? const <Comment>[];
    return Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        child: SizedBox(
          height: MediaQuery.sizeOf(context).height * 0.72,
          child: Column(
            children: [
              Text('Comments', style: t.bodyStrong),
              const SizedBox(height: Space.x3),
              Divider(height: 1, color: c.hairline),
              Expanded(
                child: comments == null
                    ? (_error != null
                        ? Center(child: EmptyState(title: "Couldn't load comments", message: _error!, actionLabel: 'Try again', onAction: _load))
                        : const Center(child: CircularProgressIndicator(strokeWidth: 2)))
                    : comments.isEmpty
                        ? const Center(
                            child: EmptyState(
                              title: 'No comments yet',
                              message: 'Start the conversation',
                              glyph: NaroGlyph.comment,
                            ),
                          )
                        : ListView(
                            padding: const EdgeInsets.symmetric(vertical: Space.x2),
                            children: [
                              for (final comment in top) ...[
                                _CommentRow(comment: comment, onLike: () => _like(comment), onLongPress: () => _options(comment), onReply: () {
                                  setState(() => _replyTo = comment);
                                  _focus.requestFocus();
                                }),
                                for (final reply in comments.where((x) => x.parentId == comment.id))
                                  Padding(
                                    padding: const EdgeInsets.only(left: 44),
                                    child: _CommentRow(comment: reply, onLike: () => _like(reply), onLongPress: () => _options(reply), onReply: () {
                                      setState(() => _replyTo = reply);
                                      _focus.requestFocus();
                                    }),
                                  ),
                              ],
                            ],
                          ),
              ),
              if (_replyTo != null)
                Container(
                  color: c.surface,
                  padding: const EdgeInsets.fromLTRB(Space.page, Space.x2, Space.x2, Space.x2),
                  child: Row(
                    children: [
                      Expanded(child: Text('Replying to @${_replyTo!.author.username}', style: t.caption)),
                      IconTap(glyph: NaroGlyph.close, label: 'Cancel reply', size: 18, onTap: () => setState(() => _replyTo = null)),
                    ],
                  ),
                ),
              Divider(height: 1, color: c.hairline),
              SafeArea(
                top: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(Space.x4, Space.x2, Space.x2, Space.x2),
                  child: Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _input,
                          focusNode: _focus,
                          style: t.body,
                          minLines: 1,
                          maxLines: 4,
                          maxLength: 1000,
                          textCapitalization: TextCapitalization.sentences,
                          decoration: InputDecoration(
                            hintText: _replyTo == null ? 'Add a comment' : 'Add a reply',
                            counterText: '',
                            isDense: true,
                            contentPadding: const EdgeInsets.symmetric(horizontal: Space.x4, vertical: 11),
                            border: OutlineInputBorder(borderRadius: BorderRadius.circular(22), borderSide: BorderSide(color: c.hairline)),
                            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(22), borderSide: BorderSide(color: c.hairline)),
                            focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(22), borderSide: BorderSide(color: c.textPrimary)),
                          ),
                          onSubmitted: (_) => _send(),
                        ),
                      ),
                      const SizedBox(width: Space.x1),
                      _sending
                          ? const SizedBox(width: 44, child: Center(child: SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))))
                          : IconTap(glyph: NaroGlyph.send, label: 'Post comment', onTap: _send),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
    );
  }
}

class _CommentRow extends StatelessWidget {
  const _CommentRow({required this.comment, required this.onLike, required this.onLongPress, required this.onReply});

  final Comment comment;
  final VoidCallback onLike;
  final VoidCallback onLongPress;
  final VoidCallback onReply;

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    return InkWell(
      onLongPress: onLongPress,
      splashFactory: NoSplash.splashFactory,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: Space.x4, vertical: Space.x2),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            GestureDetector(
              onTap: () => context.push('/u/${comment.author.username}'),
              child: Avatar(profile: comment.author, size: 32),
            ),
            const SizedBox(width: Space.x3),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text.rich(TextSpan(children: [
                    TextSpan(text: comment.author.username, style: t.label),
                    TextSpan(text: '  ${shortTimeAgo(comment.createdAt)}', style: t.meta),
                  ])),
                  const SizedBox(height: 2),
                  Text(comment.body, style: t.body),
                  GestureDetector(
                    onTap: onReply,
                    child: Padding(
                      padding: const EdgeInsets.only(top: Space.x1),
                      child: Text('Reply', style: t.meta.copyWith(fontWeight: FontWeight.w500)),
                    ),
                  ),
                ],
              ),
            ),
            Column(
              children: [
                ToggleIconTap(
                  on: comment.liked,
                  onGlyph: NaroGlyph.heartFilled,
                  offGlyph: NaroGlyph.heart,
                  onLabel: 'Unlike comment',
                  offLabel: 'Like comment',
                  size: 16,
                  onTap: onLike,
                ),
                if (comment.likeCount > 0)
                  Transform.translate(
                    offset: const Offset(0, -10),
                    child: Text(compactCount(comment.likeCount), style: t.meta),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
