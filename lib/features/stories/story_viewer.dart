import 'dart:math' as math;

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/effects.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/auth_scaffold.dart';
import '../../ui/formatting.dart';
import '../../ui/glass.dart';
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
/// hold to pause, swipe sideways between people (the screen turns like a
/// cube), swipe down to close. Others' stories take a reply or a like, which
/// arrive in your chat with them; your own show who has seen them.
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
  final Set<String> _liked = {};
  final Map<String, List<ProfileCard>> _viewers = {};
  final _reply = TextEditingController();
  final _replyFocus = FocusNode();
  bool _sending = false;
  double _drag = 0;

  static int _firstUnseen(StoryGroup group) {
    final i = group.stories.indexWhere((s) => !s.viewed);
    return i < 0 ? 0 : i;
  }

  List<StoryGroup> get _groups => widget.args.groups;
  String? get _me => ref.read(socialRepositoryProvider).currentUserId;

  @override
  void initState() {
    super.initState();
    _replyFocus.addListener(() {
      if (_replyFocus.hasFocus) {
        _timer.stop();
      } else if (!_sending) {
        _timer.forward();
      }
      setState(() {});
    });
    WidgetsBinding.instance.addPostFrameCallback((_) => _show());
  }

  @override
  void dispose() {
    _timer.dispose();
    _pages.dispose();
    _reply.dispose();
    _replyFocus.dispose();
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
    final repo = ref.read(socialRepositoryProvider);
    repo.markStoryViewed(story.id).catchError((Object _) {});
    if (_groups[_group].author.id == _me && !_viewers.containsKey(story.id)) {
      repo.storyViewers(story.id).then((viewers) {
        if (mounted) setState(() => _viewers[story.id] = viewers);
      }).catchError((Object _) {});
    }
    _reply.clear();
    _timer.forward(from: 0);
  }

  void _next() {
    final stories = _groups[_group].stories;
    if (_index[_group] < stories.length - 1) {
      setState(() => _index[_group]++);
      _show();
    } else if (_group < _groups.length - 1) {
      _pages.nextPage(duration: const Duration(milliseconds: 420), curve: Motion.ease);
    } else {
      _close();
    }
  }

  void _previous() {
    if (_index[_group] > 0) {
      setState(() => _index[_group]--);
      _show();
    } else if (_group > 0) {
      _pages.previousPage(duration: const Duration(milliseconds: 420), curve: Motion.ease);
    } else {
      _show();
    }
  }

  void _close() {
    if (context.canPop()) context.pop();
  }

  Future<void> _send(StoryGroup group, StoryItem story, {required bool like}) async {
    final text = _reply.text.trim();
    if (!like && text.isEmpty) return;
    if (like && _liked.contains(story.id)) return;
    setState(() {
      _sending = true;
      if (like) _liked.add(story.id);
    });
    HapticFeedback.lightImpact();
    final repo = ref.read(socialRepositoryProvider);
    try {
      final conversation = await repo.startConversation(group.author.id);
      await repo.sendMessage(
        conversation,
        like ? '' : text,
        kind: like ? MessageKind.storyLike : MessageKind.storyReply,
        storyId: story.id,
      );
      if (!mounted) return;
      if (!like) {
        _reply.clear();
        _replyFocus.unfocus();
      }
      showNaroMessage(context, like ? 'Liked ${group.author.username}\'s story' : 'Reply sent');
    } on SocialFailure catch (failure) {
      if (!mounted) return;
      setState(() => _liked.remove(story.id));
      showNaroMessage(context, failure.message);
    } finally {
      if (mounted) setState(() => _sending = false);
      if (mounted && !_replyFocus.hasFocus) _timer.forward();
    }
  }

  Future<void> _showViewers(StoryItem story) async {
    _timer.stop();
    final viewers = _viewers[story.id] ??
        await ref.read(socialRepositoryProvider).storyViewers(story.id).catchError((Object _) => <ProfileCard>[]);
    if (!mounted) return;
    await showNaroSheet<void>(
      context,
      title: viewers.isEmpty ? 'Seen by' : 'Seen by ${viewers.length}',
      builder: (sheet) => SafeArea(
        top: false,
        child: viewers.isEmpty
            ? const EmptyState(title: 'No views yet', message: 'People who see your story show up here')
            : ListView(
                shrinkWrap: true,
                children: [for (final v in viewers) PersonRow(profile: v)],
              ),
      ),
    );
    if (mounted) _timer.forward();
  }

  Future<void> _ownerMenu(StoryItem story) async {
    _timer.stop();
    final action = await showActionSheet<String>(context, actions: [
      ('Seen by', 'viewers', false),
      ('Delete story', 'delete', true),
    ]);
    if (!mounted) return;
    if (action == 'delete') {
      final yes = await confirm(context, title: 'Delete this story?', message: "It'll disappear for everyone right away", action: 'Delete');
      if (!yes || !mounted) {
        _timer.forward();
        return;
      }
      try {
        await ref.read(socialRepositoryProvider).deleteStory(story.id);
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
      await _showViewers(story);
      return;
    }
    _timer.forward();
  }

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    final me = _me;
    final effects = NaroEffects.of(context);

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: naroSystemBars(Brightness.dark),
      child: Scaffold(
        backgroundColor: Colors.black,
        body: GestureDetector(
          onVerticalDragUpdate: _replyFocus.hasFocus ? null : (d) => setState(() => _drag = (_drag + d.delta.dy).clamp(0.0, 400.0)),
          onVerticalDragEnd: _replyFocus.hasFocus
              ? null
              : (d) {
                  if (_drag > 120 || (d.primaryVelocity ?? 0) > 700) {
                    _close();
                  } else {
                    setState(() => _drag = 0);
                  }
                },
          child: Transform.translate(
            offset: Offset(0, _drag),
            child: Transform.scale(
              scale: 1 - (_drag / 400) * 0.08,
              child: PageView.builder(
                controller: _pages,
                itemCount: _groups.length,
                onPageChanged: (page) {
                  setState(() => _group = page);
                  _replyFocus.unfocus();
                  _show();
                },
                itemBuilder: (context, page) {
                  final content = _page(context, t, page, me);
                  return effects ? _CubeFace(controller: _pages, index: page, child: content) : content;
                },
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _page(BuildContext context, NaroText t, int page, String? me) {
    final group = _groups[page];
    final stories = group.stories;
    if (stories.isEmpty) return const SizedBox.shrink();
    final index = _index[page].clamp(0, stories.length - 1);
    final story = stories[index];
    final mine = group.author.id == me;
    final viewers = _viewers[story.id];

    return SafeArea(
      child: Column(
        children: [
          Expanded(
            child: Stack(
              fit: StackFit.expand,
              children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(Radii.sheet),
                  child: _deleted.contains(story.id)
                      ? const ColoredBox(color: Color(0xFF151515))
                      : NetPhoto(url: story.url, fit: BoxFit.cover, semanticLabel: 'Story by ${group.author.username}'),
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
                                TextSpan(
                                  text: group.author.username,
                                  style: t.label.copyWith(color: Colors.white, fontSize: 14, shadows: _shadow),
                                ),
                                TextSpan(
                                  text: '  ${shortTimeAgo(story.createdAt)}',
                                  style: t.meta.copyWith(color: Colors.white.withValues(alpha: 0.8), shadows: _shadow),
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
                          IconTap(
                            glyph: NaroGlyph.more,
                            label: mine ? 'Story options' : 'Report story',
                            color: Colors.white,
                            size: 20,
                            onTap: () async {
                              if (mine) {
                                await _ownerMenu(story);
                              } else {
                                _timer.stop();
                                await reportFlow(context, ref, targetType: 'story', targetId: story.id);
                                if (mounted) _timer.forward();
                              }
                            },
                          ),
                          IconTap(glyph: NaroGlyph.close, label: 'Close', color: Colors.white, size: 22, onTap: _close),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          // Reply and like for others; who has seen it for you.
          Padding(
            padding: const EdgeInsets.fromLTRB(Space.x3, Space.x3, Space.x3, Space.x2),
            child: mine
                ? Align(
                    alignment: Alignment.centerLeft,
                    child: GestureDetector(
                      onTap: () => _showViewers(story),
                      child: DarkGlass(
                        borderRadius: BorderRadius.circular(22),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: Space.x4, vertical: Space.x3),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const NaroIcon(NaroGlyph.eye, color: Colors.white, size: 18),
                              const SizedBox(width: Space.x2),
                              Text(
                                viewers == null ? 'Seen by' : (viewers.isEmpty ? 'No views yet' : 'Seen by ${compactCount(viewers.length)}'),
                                style: t.label.copyWith(color: Colors.white, fontSize: 14),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  )
                : Row(
                    children: [
                      Expanded(
                        child: DarkGlass(
                          borderRadius: BorderRadius.circular(24),
                          child: TextField(
                            controller: _reply,
                            focusNode: _replyFocus,
                            enabled: !_sending,
                            style: t.body.copyWith(color: Colors.white),
                            cursorColor: Colors.white,
                            textCapitalization: TextCapitalization.sentences,
                            maxLength: 2000,
                            textInputAction: TextInputAction.send,
                            onSubmitted: (_) => _send(group, story, like: false),
                            decoration: InputDecoration(
                              hintText: 'Reply to ${group.author.username}',
                              hintStyle: t.body.copyWith(color: Colors.white70),
                              counterText: '',
                              filled: false,
                              isDense: true,
                              contentPadding: const EdgeInsets.symmetric(horizontal: Space.x5, vertical: 13),
                              border: InputBorder.none,
                              enabledBorder: InputBorder.none,
                              focusedBorder: InputBorder.none,
                              disabledBorder: InputBorder.none,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: Space.x1),
                      if (_replyFocus.hasFocus)
                        IconTap(
                          glyph: NaroGlyph.send,
                          label: 'Send reply',
                          color: Colors.white,
                          onTap: _sending ? null : () => _send(group, story, like: false),
                        )
                      else
                        ToggleIconTap(
                          on: _liked.contains(story.id),
                          onGlyph: NaroGlyph.heartFilled,
                          offGlyph: NaroGlyph.heart,
                          onLabel: 'Story liked',
                          offLabel: 'Like story',
                          color: Colors.white,
                          size: 26,
                          onTap: () => _send(group, story, like: true),
                        ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }
}

const _shadow = [Shadow(color: Color(0x80000000), blurRadius: 6)];

/// One face of the story cube. The face coming in turns from the side on a
/// hinge at the shared edge, and darkens as it turns away from the light.
class _CubeFace extends StatelessWidget {
  const _CubeFace({required this.controller, required this.index, required this.child});

  final PageController controller;
  final int index;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: controller,
      child: child,
      builder: (context, child) {
        var offset = 0.0;
        if (controller.hasClients && controller.position.haveDimensions) {
          offset = index - (controller.page ?? index.toDouble());
        }
        offset = offset.clamp(-1.0, 1.0);
        if (offset == 0) return child!;
        return Transform(
          alignment: offset > 0 ? Alignment.centerLeft : Alignment.centerRight,
          transform: Matrix4.identity()
            ..setEntry(3, 2, 0.0012)
            ..rotateY(-offset * math.pi / 2),
          child: Stack(
            fit: StackFit.expand,
            children: [
              child!,
              IgnorePointer(child: ColoredBox(color: Colors.black.withValues(alpha: 0.5 * offset.abs()))),
            ],
          ),
        );
      },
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
