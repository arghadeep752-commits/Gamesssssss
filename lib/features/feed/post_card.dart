import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/formatting.dart';
import '../../ui/naro_icon.dart';
import '../../ui/social_widgets.dart';
import '../social/data/models.dart';
import 'photo_viewer.dart';
import 'post_actions.dart';
import 'post_menu.dart';

/// One photo post in a feed: header, photos, actions, likes and caption.
class PostCard extends ConsumerStatefulWidget {
  const PostCard({super.key, required this.post, this.onChanged, this.onRemoved});

  final Post post;
  final ValueChanged<Post>? onChanged;
  final ValueChanged<String>? onRemoved;

  @override
  ConsumerState<PostCard> createState() => _PostCardState();
}

class _PostCardState extends ConsumerState<PostCard> with SingleTickerProviderStateMixin, PostActions<PostCard> {
  late Post _post = widget.post;
  int _page = 0;
  late final AnimationController _burst = AnimationController(vsync: this, duration: const Duration(milliseconds: 700));

  @override
  Post get currentPost => _post;

  @override
  void showPost(Post post) {
    setState(() => _post = post);
    widget.onChanged?.call(post);
  }

  @override
  void didUpdateWidget(PostCard old) {
    super.didUpdateWidget(old);
    if (old.post != widget.post) _post = widget.post;
  }

  @override
  void dispose() {
    _burst.dispose();
    super.dispose();
  }

  void _doubleTapLike() {
    if (!MediaQuery.disableAnimationsOf(context)) _burst.forward(from: 0);
    HapticFeedback.lightImpact();
    toggleLike(true);
  }

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    final post = _post;
    final width = MediaQuery.sizeOf(context).width;
    final aspect = post.media.isEmpty ? 1.0 : post.media.first.feedAspect;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // Header
        Padding(
          padding: const EdgeInsets.fromLTRB(Space.x4, Space.x2, Space.x1, Space.x2),
          child: Row(
            children: [
              GestureDetector(
                onTap: () => context.push('/u/${post.author.username}'),
                child: Avatar(profile: post.author, size: 32),
              ),
              const SizedBox(width: Space.x3),
              Expanded(
                child: GestureDetector(
                  onTap: () => context.push('/u/${post.author.username}'),
                  child: Text.rich(
                    TextSpan(children: [
                      TextSpan(text: post.author.username, style: t.bodyStrong),
                      TextSpan(text: '  ${shortTimeAgo(post.createdAt)}', style: t.meta),
                    ]),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ),
              IconTap(
                glyph: NaroGlyph.more,
                label: 'More options',
                size: 20,
                onTap: () => showPostMenu(context, ref, post, onRemoved: widget.onRemoved, onChanged: showPost),
              ),
            ],
          ),
        ),
        // Photos
        GestureDetector(
          onDoubleTap: _doubleTapLike,
          onTap: () => context.push(
            '/photo',
            extra: PhotoViewerArgs(urls: [for (final m in post.media) m.url], index: _page, altText: post.altText),
          ),
          child: AspectRatio(
            aspectRatio: aspect,
            child: Stack(
              fit: StackFit.expand,
              children: [
                PageView.builder(
                  itemCount: post.media.length,
                  onPageChanged: (index) => setState(() => _page = index),
                  itemBuilder: (context, index) => NetPhoto(
                    url: post.media[index].url,
                    decodeWidth: width,
                    semanticLabel: post.altText.isNotEmpty ? post.altText : 'Photo by ${post.author.username}',
                  ),
                ),
                if (post.media.length > 1)
                  Positioned(
                    top: Space.x3,
                    right: Space.x3,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: Space.x2, vertical: 3),
                      decoration: BoxDecoration(color: const Color(0xB3000000), borderRadius: BorderRadius.circular(Radii.control)),
                      child: Text(
                        '${_page + 1}/${post.media.length}',
                        style: t.meta.copyWith(color: Colors.white),
                      ),
                    ),
                  ),
                IgnorePointer(
                  child: AnimatedBuilder(
                    animation: _burst,
                    builder: (context, _) {
                      final v = _burst.value;
                      if (v == 0 || v == 1) return const SizedBox.shrink();
                      final scale = v < 0.35 ? 0.6 + (v / 0.35) * 0.4 : 1.0;
                      final opacity = v < 0.7 ? 1.0 : 1 - (v - 0.7) / 0.3;
                      return Center(
                        child: Opacity(
                          opacity: opacity.clamp(0.0, 1.0),
                          child: Transform.scale(
                            scale: scale,
                            child: const NaroIcon(NaroGlyph.heartFilled, color: Colors.white, size: 96, weight: 0.1),
                          ),
                        ),
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
        ),
        // Actions
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: Space.x1),
          child: Row(
            children: [
              ToggleIconTap(
                on: post.liked,
                onGlyph: NaroGlyph.heartFilled,
                offGlyph: NaroGlyph.heart,
                onLabel: 'Unlike',
                offLabel: 'Like',
                onTap: () => toggleLike(!post.liked),
              ),
              IconTap(glyph: NaroGlyph.comment, label: 'Comments', onTap: openComments),
              IconTap(glyph: NaroGlyph.send, label: 'Share', onTap: sharePost),
              const Spacer(),
              if (post.media.length > 1) _Dots(count: post.media.length, index: _page),
              const Spacer(),
              ToggleIconTap(
                on: post.saved,
                onGlyph: NaroGlyph.bookmarkFilled,
                offGlyph: NaroGlyph.bookmark,
                onLabel: 'Remove from saved',
                offLabel: 'Save',
                onTap: toggleSave,
              ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(Space.x4, 0, Space.x4, Space.x5),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (post.likeCount > 0)
                GestureDetector(
                  onTap: openLikers,
                  child: Text(plural(post.likeCount, 'like', 'likes'), style: t.bodyStrong.merge(t.tabular)),
                ),
              if (post.caption.isNotEmpty) ...[
                const SizedBox(height: Space.x1),
                CaptionText(username: post.author.username, caption: post.caption),
              ],
              if (post.commentCount > 0) ...[
                const SizedBox(height: Space.x1),
                GestureDetector(
                  onTap: openComments,
                  child: Text(
                    post.commentCount == 1 ? 'View 1 comment' : 'View all ${compactCount(post.commentCount)} comments',
                    style: t.caption,
                  ),
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}

class _Dots extends StatelessWidget {
  const _Dots({required this.count, required this.index});

  final int count;
  final int index;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (var i = 0; i < count && i < 10; i++)
          AnimatedContainer(
            duration: Motion.quick,
            margin: const EdgeInsets.symmetric(horizontal: 2),
            width: 6,
            height: 6,
            decoration: BoxDecoration(shape: BoxShape.circle, color: i == index ? c.textPrimary : c.hairline),
          ),
      ],
    );
  }
}

/// Username in bold, then the caption with tappable #hashtags and @mentions.
class CaptionText extends StatefulWidget {
  const CaptionText({super.key, required this.username, required this.caption, this.color});

  final String username;
  final String caption;
  final Color? color;

  @override
  State<CaptionText> createState() => _CaptionTextState();
}

class _CaptionTextState extends State<CaptionText> {
  static final _token = RegExp(r'([#@][A-Za-z0-9_.]+)');
  final List<TapGestureRecognizer> _recognizers = [];
  bool _expanded = false;

  @override
  void dispose() {
    _clear();
    super.dispose();
  }

  void _clear() {
    for (final r in _recognizers) {
      r.dispose();
    }
    _recognizers.clear();
  }

  @override
  Widget build(BuildContext context) {
    _clear();
    final t = NaroText.of(context);
    final base = t.body.copyWith(color: widget.color);
    final strong = t.bodyStrong.copyWith(color: widget.color);
    final spans = <InlineSpan>[TextSpan(text: '${widget.username} ', style: strong)];
    var last = 0;
    for (final match in _token.allMatches(widget.caption)) {
      if (match.start > last) spans.add(TextSpan(text: widget.caption.substring(last, match.start), style: base));
      final token = match.group(0)!;
      final recognizer = TapGestureRecognizer()
        ..onTap = () {
          final value = token.substring(1).replaceAll(RegExp(r'\.+$'), '');
          context.push(token.startsWith('#') ? '/tag/${value.toLowerCase()}' : '/u/${value.toLowerCase()}');
        };
      _recognizers.add(recognizer);
      spans.add(TextSpan(text: token, style: strong, recognizer: recognizer));
      last = match.end;
    }
    if (last < widget.caption.length) spans.add(TextSpan(text: widget.caption.substring(last), style: base));

    final long = widget.caption.length > 140 || '\n'.allMatches(widget.caption).length > 2;
    return GestureDetector(
      onTap: long && !_expanded ? () => setState(() => _expanded = true) : null,
      child: Text.rich(
        TextSpan(children: spans),
        maxLines: long && !_expanded ? 2 : null,
        overflow: long && !_expanded ? TextOverflow.ellipsis : TextOverflow.clip,
      ),
    );
  }
}

/// A feed placeholder in the shape of a post.
class PostSkeleton extends StatelessWidget {
  const PostSkeleton({super.key});

  @override
  Widget build(BuildContext context) {
    return const Padding(
      padding: EdgeInsets.only(bottom: Space.x6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: EdgeInsets.symmetric(horizontal: Space.x4, vertical: Space.x3),
            child: Row(
              children: [
                SkeletonBox(width: 32, height: 32, circle: true),
                SizedBox(width: Space.x3),
                SkeletonBox(width: 120, height: 12),
              ],
            ),
          ),
          AspectRatio(aspectRatio: 1, child: SkeletonBox(radius: 0)),
          Padding(
            padding: EdgeInsets.fromLTRB(Space.x4, Space.x4, Space.x4, 0),
            child: SkeletonBox(width: 180, height: 12),
          ),
        ],
      ),
    );
  }
}
