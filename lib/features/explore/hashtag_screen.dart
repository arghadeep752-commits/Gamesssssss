import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme/naro_colors.dart';
import '../../ui/naro_page.dart';
import '../../ui/social_widgets.dart';
import '../social/application/post_pager.dart';
import '../social/data/social_repository.dart';
import '../social/presentation/post_grid.dart';

/// Every post you can see with one hashtag, newest first.
class HashtagScreen extends ConsumerStatefulWidget {
  const HashtagScreen({super.key, required this.tag});

  final String tag;

  @override
  ConsumerState<HashtagScreen> createState() => _HashtagScreenState();
}

class _HashtagScreenState extends ConsumerState<HashtagScreen> {
  late final PostPager _posts =
      PostPager((before) => ref.read(socialRepositoryProvider).hashtagPosts(widget.tag, before: before));
  final _scroll = ScrollController();

  @override
  void initState() {
    super.initState();
    _posts.refresh();
    _scroll.addListener(() {
      if (_scroll.position.extentAfter < 600) _posts.more();
    });
  }

  @override
  void dispose() {
    _scroll.dispose();
    _posts.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    return NaroPage(
      title: '#${widget.tag}',
      body: RefreshIndicator(
        color: c.textPrimary,
        backgroundColor: c.background,
        onRefresh: _posts.refresh,
        child: ListenableBuilder(
          listenable: _posts,
          builder: (context, _) {
            final items = _posts.items;
            return CustomScrollView(
              controller: _scroll,
              physics: const AlwaysScrollableScrollPhysics(),
              slivers: [
                if (!_posts.loaded && _posts.loading)
                  const SliverGridSkeleton()
                else if (items.isEmpty && _posts.error != null)
                  SliverToBoxAdapter(
                    child: EmptyState(
                      title: "Couldn't load posts",
                      message: _posts.error!,
                      actionLabel: 'Try again',
                      onAction: _posts.refresh,
                    ),
                  )
                else if (items.isEmpty)
                  SliverToBoxAdapter(
                    child: EmptyState(title: 'No posts yet', message: 'Posts tagged #${widget.tag} will show up here'),
                  )
                else
                  SliverPostGrid(posts: items),
                const SliverToBoxAdapter(child: SizedBox(height: 48)),
              ],
            );
          },
        ),
      ),
    );
  }
}
