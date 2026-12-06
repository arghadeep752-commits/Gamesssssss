import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/naro_colors.dart';
import '../../../core/theme/naro_text.dart';
import '../../../ui/formatting.dart';
import '../../../ui/naro_icon.dart';
import '../../../ui/social_widgets.dart';
import '../data/models.dart';

/// One square in a grid of posts. Nanos are marked with a play glyph,
/// albums with a small stack.
class PostTile extends StatelessWidget {
  const PostTile({super.key, required this.post, required this.size, this.onTap});

  final Post post;
  final double size;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final isNano = post.kind == PostKind.nano;
    final label = isNano
        ? 'Nano by ${post.author.username}'
        : (post.altText.isNotEmpty ? post.altText : 'Post by ${post.author.username}');
    return Semantics(
      button: true,
      label: label,
      excludeSemantics: true,
      child: GestureDetector(
        onTap: onTap ?? () => context.push('/p/${post.id}', extra: post),
        child: Stack(
          fit: StackFit.expand,
          children: [
            post.thumbUrl == null
                ? ColoredBox(
                    color: isNano ? const Color(0xFF151515) : c.surface,
                    child: Center(
                      child: NaroIcon(isNano ? NaroGlyph.nano : NaroGlyph.image, color: isNano ? Colors.white54 : c.textMuted, size: 24),
                    ),
                  )
                : NetPhoto(url: post.thumbUrl, decodeWidth: size),
            if (!isNano && post.media.length > 1)
              const Positioned(
                top: 6,
                right: 6,
                child: NaroIcon(NaroGlyph.grid, color: Colors.white, size: 16, weight: 2),
              ),
            // Nanos show how many people watched them.
            if (isNano)
              Positioned(
                left: 6,
                bottom: 6,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const NaroIcon(NaroGlyph.play, color: Colors.white, size: 14),
                    if (post.viewCount > 0) ...[
                      const SizedBox(width: 4),
                      Text(
                        compactCount(post.viewCount),
                        style: NaroText.of(context).meta.copyWith(
                          color: Colors.white,
                          shadows: const [Shadow(color: Color(0x99000000), blurRadius: 4)],
                        ),
                      ),
                    ],
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// A three-column grid of posts with 1dp gaps, as a sliver.
class SliverPostGrid extends StatelessWidget {
  const SliverPostGrid({super.key, required this.posts, this.tallTiles = false, this.onOpen});

  final List<Post> posts;

  /// Nano grids use 9:16 tiles so the covers aren't cropped as much.
  final bool tallTiles;
  final void Function(int index)? onOpen;

  @override
  Widget build(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width / 3;
    return SliverGrid.builder(
      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 3,
        mainAxisSpacing: 1.5,
        crossAxisSpacing: 1.5,
        childAspectRatio: tallTiles ? 9 / 16 : 1,
      ),
      itemCount: posts.length,
      itemBuilder: (context, index) => PostTile(
        key: ValueKey(posts[index].id),
        post: posts[index],
        size: width,
        onTap: onOpen == null ? null : () => onOpen!(index),
      ),
    );
  }
}

/// Grid placeholders while posts load.
class SliverGridSkeleton extends StatelessWidget {
  const SliverGridSkeleton({super.key, this.count = 12});

  final int count;

  @override
  Widget build(BuildContext context) {
    return SliverGrid.builder(
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 3,
        mainAxisSpacing: 1.5,
        crossAxisSpacing: 1.5,
      ),
      itemCount: count,
      itemBuilder: (context, index) => const SkeletonBox(radius: 0),
    );
  }
}
