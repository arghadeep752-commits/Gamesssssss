import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/auth_scaffold.dart';
import '../../ui/formatting.dart';
import '../../ui/naro_icon.dart';
import '../../ui/social_widgets.dart';
import '../../ui/time_ring.dart';
import '../feed/post_menu.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';

class StoryViewerArgs {
  const StoryViewerArgs({required this.groups, required this.initialGroup});

  final List<StoryGroup> groups;
  final int initialGroup;
}

/// Full-screen stories: tap right for the next one, left for the previous,
/// hold to pause, swipe sideways between people, swipe down to close.
class StoryViewer extends ConsumerStatefulWidget {
  const StoryViewer({super.key, required this.args});

  final StoryViewerArgs args;

  @override
  ConsumerState<StoryViewer> createState() => _StoryViewerState();
}

class _StoryViewerState extends ConsumerState<StoryViewer> with SingleTickerProviderStateMixin {
  static const _duration = Duration(seconds: 5);

  late final PageController _pages = PageController(initialPage: widget.args.initialGroup);
  late final AnimationController _timer = AnimationController(vsync: this, duration: _duration)
    ..addStatusListener((status) {
      if (status == AnimationStatus.completed) _next();
    });
  late int _group = widget.args.initialGroup;
  late final List<int> _index = [for (final g in widget.args.groups) _firstUnseen(g)];
  final Set<String> _deleted = {};
  double _drag = 0;

  static int _firstUnseen(StoryGroup group) {
    final i = group.stories.indexWhere((s) => !s.viewed);
    return i < 0 ? 0 : i;
  }

  List<StoryGroup> get _groups => widget.args.groups;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _show());
  }

  @override
  void dispose() {
    _timer.dispose();
    _pages.dispose();
    super.dispose();
  }

  StoryItem? get _current {
    if (_groups.isEmpty) return null;
    final stories = _groups[_group].stories;
    if (stories.isEmpty) return null;
    return stories[_index[_group].clamp(0, stories.length - 1)];
  }

  void _show() {
    final story = _current;
    if (story == null) return;
    // Fetch the next photo while this one shows.
    final stories = _groups[_group].stories;
    final nextIndex = _index[_group] + 1;
    final next = nextIndex < stories.length
        ? stories[nextIndex]
        : (_group + 1 < _groups.length && _groups[_group + 1].stories.isNotEmpty ? _groups[_group + 1].stories.first : null);
    if (next != null) precacheImage(CachedNetworkImageProvider(next.url), context, onError: (_, _) {});
    ref.read(socialRepositoryProvider).markStoryViewed(story.id).catchError((Object _) {});
    _timer.forward(from: 0);
  }

  void _next() {
    final stories = _groups[_group].stories;
    if (_index[_group] < stories.length - 1) {
      setState(() => _index[_group]++);
      _show();
    } else if (_group < _groups.length - 1) {
      _pages.nextPage(duration: Motion.page, curve: Motion.ease);
    } else {
      _close();
    }
  }

  void _previous() {
    if (_index[_group] > 0) {
      setState(() => _index[_group]--);
      _show();
    } else if (_group > 0) {
      _pages.previousPage(duration: Motion.page, curve: Motion.ease);
    } else {
      _show();
    }
  }

  void _close() {
    if (context.canPop()) context.pop();
  }

  Future<void> _ownerMenu(StoryItem story) async {
    _timer.stop();
    final repo = ref.read(socialRepositoryProvider);
    final action = await showActionSheet<String>(context, actions: [
      ('Seen by', 'viewers', false),
      ('Delete story', 'delete', true),
    ]);
    if (!mounted) return;
    if (action == 'delete') {
      try {
        await repo.deleteStory(story.id);
        _deleted.add(story.id);
        if (mounted) showNaroMessage(context, 'Story deleted');
        _next();
      } on SocialFailure catch (failure) {
        if (mounted) showNaroMessage(context, failure.message);
        _timer.forward();
      }
      return;
    }
    if (action == 'viewers') {
      final viewers = await repo.storyViewers(story.id).catchError((Object _) => <ProfileCard>[]);
      if (!mounted) return;
      await showModalBottomSheet<void>(
        context: context,
        showDragHandle: true,
        builder: (sheet) => SafeArea(
          child: viewers.isEmpty
              ? const EmptyState(title: 'No views yet', message: 'People who see your story show up here')
              : ListView(
                  shrinkWrap: true,
                  children: [for (final v in viewers) PersonRow(profile: v)],
                ),
        ),
      );
    }
    if (mounted) _timer.forward();
  }

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    final me = ref.read(socialRepositoryProvider).currentUserId;

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: naroSystemBars(Brightness.dark),
      child: Scaffold(
        backgroundColor: Colors.black,
        body: GestureDetector(
          onVerticalDragUpdate: (d) => setState(() => _drag = (_drag + d.delta.dy).clamp(0.0, 400.0)),
          onVerticalDragEnd: (d) {
            if (_drag > 120 || (d.primaryVelocity ?? 0) > 700) {
              _close();
            } else {
              setState(() => _drag = 0);
            }
          },
          child: Transform.translate(
            offset: Offset(0, _drag),
            child: PageView.builder(
              controller: _pages,
              itemCount: _groups.length,
              onPageChanged: (page) {
                setState(() => _group = page);
                _show();
              },
              itemBuilder: (context, page) {
                final group = _groups[page];
                final stories = group.stories;
                if (stories.isEmpty) return const SizedBox.shrink();
                final index = _index[page].clamp(0, stories.length - 1);
                final story = stories[index];
                final mine = group.author.id == me;
                return SafeArea(
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(Radii.control),
                        child: _deleted.contains(story.id)
                            ? const ColoredBox(color: Color(0xFF151515))
                            : NetPhoto(url: story.url, fit: BoxFit.contain, semanticLabel: 'Story by ${group.author.username}'),
                      ),
                      // Tap zones
                      Row(
                        children: [
                          Expanded(
                            child: GestureDetector(
                              behavior: HitTestBehavior.opaque,
                              onTap: _previous,
                              onLongPressStart: (_) => _timer.stop(),
                              onLongPressEnd: (_) => _timer.forward(),
                            ),
                          ),
                          Expanded(
                            flex: 2,
                            child: GestureDetector(
                              behavior: HitTestBehavior.opaque,
                              onTap: _next,
                              onLongPressStart: (_) => _timer.stop(),
                              onLongPressEnd: (_) => _timer.forward(),
                            ),
                          ),
                        ],
                      ),
                      // Progress and header
                      Positioned(
                        left: Space.x3,
                        right: Space.x3,
                        top: Space.x2,
                        child: Column(
                          children: [
                            Row(
                              children: [
                                for (var i = 0; i < stories.length; i++)
                                  Expanded(
                                    child: Padding(
                                      padding: const EdgeInsets.symmetric(horizontal: 2),
                                      child: _ProgressSegment(
                                        value: i < index ? 1.0 : (i > index || page != _group ? 0.0 : null),
                                        timer: _timer,
                                      ),
                                    ),
                                  ),
                              ],
                            ),
                            const SizedBox(height: Space.x3),
                            Row(
                              children: [
                                GestureDetector(
                                  onTap: () => context.push('/u/${group.author.username}'),
                                  child: Avatar(profile: group.author, size: 32),
                                ),
                                const SizedBox(width: Space.x2),
                                Expanded(
                                  child: Text.rich(
                                    TextSpan(children: [
                                      TextSpan(text: group.author.username, style: t.label.copyWith(color: Colors.white, fontSize: 14)),
                                      TextSpan(
                                        text: '  ${shortTimeAgo(story.createdAt)}',
                                        style: t.meta.copyWith(color: Colors.white.withValues(alpha: 0.72)),
                                      ),
                                    ]),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                                // The 24-hour ring: how long this story stays up.
                                Semantics(
                                  label: '${(story.remaining * 24).ceil()} hours left',
                                  child: TimeRing(remaining: story.remaining, color: Colors.white, trackColor: Colors.white24, size: 18, strokeWidth: 2),
                                ),
                                if (mine)
                                  IconTap(glyph: NaroGlyph.more, label: 'Story options', color: Colors.white, size: 20, onTap: () => _ownerMenu(story))
                                else
                                  IconTap(glyph: NaroGlyph.more, label: 'Report story', color: Colors.white, size: 20, onTap: () async {
                                    _timer.stop();
                                    await reportFlow(context, ref, targetType: 'story', targetId: story.id);
                                    if (mounted) _timer.forward();
                                  }),
                                IconTap(glyph: NaroGlyph.close, label: 'Close', color: Colors.white, size: 22, onTap: _close),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                );
              },
            ),
          ),
        ),
      ),
    );
  }
}

class _ProgressSegment extends StatelessWidget {
  const _ProgressSegment({required this.value, required this.timer});

  /// Fixed fill, or null to follow the timer.
  final double? value;
  final AnimationController timer;

  @override
  Widget build(BuildContext context) {
    Widget bar(double v) => ClipRRect(
          borderRadius: BorderRadius.circular(1),
          child: SizedBox(
            height: 2,
            child: Stack(
              fit: StackFit.expand,
              children: [
                const ColoredBox(color: Colors.white38),
                FractionallySizedBox(alignment: Alignment.centerLeft, widthFactor: v.clamp(0.0, 1.0), child: const ColoredBox(color: Colors.white)),
              ],
            ),
          ),
        );
    final fixed = value;
    if (fixed != null) return bar(fixed);
    return AnimatedBuilder(animation: timer, builder: (context, _) => bar(timer.value));
  }
}
