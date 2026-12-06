import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../ui/naro_page.dart';
import '../../ui/social_widgets.dart';
import '../nano/nano_feed.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';
import 'post_card.dart';

/// One post on its own, opened from a grid, a notification or a link.
/// Shows what's in hand at once and refreshes it from the server.
class PostDetailScreen extends ConsumerStatefulWidget {
  const PostDetailScreen({super.key, required this.postId, this.initial});

  final String postId;
  final Post? initial;

  @override
  ConsumerState<PostDetailScreen> createState() => _PostDetailScreenState();
}

class _PostDetailScreenState extends ConsumerState<PostDetailScreen> {
  late Post? _post = widget.initial;
  bool _loading = true;
  bool _gone = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final post = await ref.read(socialRepositoryProvider).post(widget.postId);
      if (!mounted) return;
      setState(() {
        _post = post;
        _gone = post == null;
      });
    } on SocialFailure catch (failure) {
      if (mounted) setState(() => _error = failure.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final post = _post;
    if (post != null && post.kind == PostKind.nano && !_gone) {
      return NanoViewerScreen(key: ValueKey(post.id), args: NanoViewerArgs(posts: [post]));
    }
    return NaroPage(
      title: 'Post',
      body: _gone
          ? const Center(
              child: EmptyState(title: 'This post is gone', message: 'It may have been deleted, or the account is private'),
            )
          : post == null
              ? (_loading
                  ? const Center(child: CircularProgressIndicator(strokeWidth: 2))
                  : Center(
                      child: EmptyState(
                        title: "Couldn't load this post",
                        message: _error ?? 'Please try again',
                        actionLabel: 'Try again',
                        onAction: _load,
                      ),
                    ))
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    children: [
                      PostCard(
                        key: ValueKey(post.id),
                        post: post,
                        onChanged: (updated) => _post = updated,
                        onRemoved: (_) {
                          if (context.canPop()) context.pop();
                        },
                      ),
                    ],
                  ),
                ),
    );
  }
}
