import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:share_plus/share_plus.dart';

import '../../ui/social_widgets.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';
import 'comments_sheet.dart';

/// Like, save, share and comments for any widget that shows one post.
/// The screen changes at once and goes back if the server says no.
mixin PostActions<T extends ConsumerStatefulWidget> on ConsumerState<T> {
  Post get currentPost;

  /// Called with the post as it should now be shown.
  void showPost(Post post);

  Future<void> toggleLike(bool liked) async {
    final before = currentPost;
    if (before.liked == liked) return;
    showPost(before.copyWith(liked: liked, likeCount: before.likeCount + (liked ? 1 : -1)));
    try {
      final count = await ref.read(socialRepositoryProvider).setLike(before.id, liked);
      if (mounted) showPost(currentPost.copyWith(likeCount: count));
    } on SocialFailure catch (failure) {
      if (!mounted) return;
      showPost(before);
      showNaroMessage(context, failure.message);
    }
  }

  Future<void> toggleSave() async {
    final before = currentPost;
    showPost(before.copyWith(saved: !before.saved));
    try {
      await ref.read(socialRepositoryProvider).setSave(before.id, !before.saved);
      if (mounted) showNaroMessage(context, before.saved ? 'Removed from saved' : 'Saved to your profile');
    } on SocialFailure catch (failure) {
      if (!mounted) return;
      showPost(before);
      showNaroMessage(context, failure.message);
    }
  }

  Future<void> openComments() => showCommentsSheet(context, currentPost, onCount: (count) {
        if (mounted) showPost(currentPost.copyWith(commentCount: count));
      });

  void sharePost() {
    final post = currentPost;
    final what = post.kind == PostKind.nano ? 'a Nano' : 'a post';
    final link = post.media.isEmpty ? '' : '\n${post.media.first.url}';
    final caption = post.caption.isEmpty ? '' : '\n\n${post.caption}';
    SharePlus.instance.share(ShareParams(text: 'See $what by @${post.author.username} on NARO$caption$link'));
  }
}
