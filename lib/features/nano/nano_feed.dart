import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:video_player/video_player.dart';

import '../../core/theme/effects.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/auth_scaffold.dart';
import '../../ui/formatting.dart';
import '../../ui/glass.dart';
import '../../ui/naro_icon.dart';
import '../../ui/social_widgets.dart';
import '../feed/post_actions.dart';
import '../feed/post_card.dart';
import '../feed/post_menu.dart';
import '../social/application/post_pager.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';

/// Sound on or off for every Nano, remembered while the app is open.
final nanoMutedProvider = StateProvider<bool>((ref) => false);

const _shadow = [Shadow(color: Color(0x99000000), blurRadius: 6)];

/// Full-screen vertical Nanos. Plays the one on screen and keeps at most
/// three players alive (previous, current, next) so low-memory phones cope.
/// Playback pauses when another screen covers it, when its tab is hidden,
/// and when the app goes to the background. Swiping up slides the next Nano
/// over the current one, which sinks back into the stack.
class NanoFeed extends ConsumerStatefulWidget {
  const NanoFeed({
    super.key,
    required this.pager,
    this.initialIndex = 0,
    this.leading,
    this.empty,
    this.onRefresh,
  });

  final PostPager pager;
  final int initialIndex;

  /// Drawn at the top left, like a title or a back button.
  final Widget? leading;
  final Widget? empty;
  final Future<void> Function()? onRefresh;

  @override
  ConsumerState<NanoFeed> createState() => _NanoFeedState();
}

class _NanoFeedState extends ConsumerState<NanoFeed> with WidgetsBindingObserver {
  late final PageController _pages = PageController(initialPage: widget.initialIndex);
  late int _current = widget.initialIndex;
  final Map<String, VideoPlayerController> _players = {};
  final Set<String> _failed = {};
  final Set<String> _counted = {};
  ValueListenable<bool>? _ticker;
  Timer? _viewTimer;
  bool _foreground = true;
  bool _userPaused = false;

  List<Post> get _posts => widget.pager.items;
  bool get _visible => (_ticker?.value ?? true) && _foreground;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    widget.pager.addListener(_onPager);
    WidgetsBinding.instance.addPostFrameCallback((_) => _ensurePlayers());
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // False while a route covers this one or the tab is hidden.
    final ticker = TickerMode.getNotifier(context);
    if (!identical(ticker, _ticker)) {
      _ticker?.removeListener(_sync);
      _ticker = ticker;
      ticker.addListener(_sync);
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _foreground = state == AppLifecycleState.resumed;
    _sync();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    widget.pager.removeListener(_onPager);
    _ticker?.removeListener(_sync);
    _viewTimer?.cancel();
    for (final player in _players.values) {
      player.dispose();
    }
    _players.clear();
    _pages.dispose();
    super.dispose();
  }

  void _onPager() {
    if (!mounted) return;
    if (_posts.isNotEmpty && _current >= _posts.length) _current = _posts.length - 1;
    setState(() {});
    _ensurePlayers();
  }

  bool _isVideo(Post post) => post.media.isNotEmpty && post.media.first.isVideo;

  void _ensurePlayers() {
    if (!mounted) return;
    final posts = _posts;
    final wanted = <String>{};
    for (final i in [_current, _current + 1, _current - 1]) {
      if (i >= 0 && i < posts.length && _isVideo(posts[i])) wanted.add(posts[i].id);
    }
    for (final id in _players.keys.where((id) => !wanted.contains(id)).toList()) {
      _players.remove(id)?.dispose();
    }
    final muted = ref.read(nanoMutedProvider);
    for (final id in wanted) {
      if (_players.containsKey(id) || _failed.contains(id)) continue;
      final post = posts.firstWhere((p) => p.id == id);
      final player = VideoPlayerController.networkUrl(
        Uri.parse(post.media.first.url),
        videoPlayerOptions: VideoPlayerOptions(mixWithOthers: true),
      );
      _players[id] = player;
      player.setLooping(true);
      player.setVolume(muted ? 0 : 1);
      unawaited(_start(id, player));
    }
    _sync();
    _countView();
  }

  Future<void> _start(String id, VideoPlayerController player) async {
    try {
      await player.initialize();
    } catch (_) {
      if (!mounted || _players[id] != player) return;
      _players.remove(id);
      await player.dispose();
      if (mounted) setState(() => _failed.add(id));
      return;
    }
    if (!mounted || _players[id] != player) return;
    setState(() {});
    _sync();
  }

  void _sync() {
    if (!mounted) return;
    final posts = _posts;
    final currentId = _current < posts.length ? posts[_current].id : null;
    _players.forEach((id, player) {
      if (!player.value.isInitialized) return;
      final play = id == currentId && _visible && !_userPaused;
      if (play && !player.value.isPlaying) {
        player.play();
      } else if (!play && player.value.isPlaying) {
        player.pause();
      }
    });
  }

  /// A view counts once someone has watched for two seconds.
  void _countView() {
    _viewTimer?.cancel();
    final posts = _posts;
    if (_current >= posts.length) return;
    final post = posts[_current];
    if (_counted.contains(post.id)) return;
    _viewTimer = Timer(const Duration(seconds: 2), () {
      if (!mounted) return;
      final stillHere = _current < _posts.length && _posts[_current].id == post.id;
      if (!stillHere) return;
      final player = _players[post.id];
      if (player != null && player.value.isPlaying) {
        _counted.add(post.id);
        ref.read(socialRepositoryProvider).markPostViewed(post.id).catchError((Object _) {});
      } else {
        _countView();
      }
    });
  }

  void _onPage(int index) {
    final posts = _posts;
    if (index >= posts.length) return;
    final previous = _current;
    setState(() {
      _current = index;
      _userPaused = false;
    });
    if (previous != index) {
      HapticFeedback.selectionClick();
      final player = _players[posts[index].id];
      if (player != null && player.value.isInitialized) player.seekTo(Duration.zero);
    }
    _ensurePlayers();
    if (index >= posts.length - 3) widget.pager.more();
  }

  void _togglePause() {
    setState(() => _userPaused = !_userPaused);
    _sync();
  }

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    final muted = ref.watch(nanoMutedProvider);
    final effects = NaroEffects.of(context);
    ref.listen<bool>(nanoMutedProvider, (_, value) {
      for (final player in _players.values) {
        player.setVolume(value ? 0 : 1);
      }
    });

    final posts = _posts;
    final pager = widget.pager;
    final white = t.body.copyWith(color: Colors.white);
    Widget body;
    if (posts.isEmpty) {
      if (!pager.loaded && pager.loading) {
        body = const Center(
          child: SizedBox.square(dimension: 22, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)),
        );
      } else if (pager.error != null) {
        body = _DarkMessage(
          title: "Couldn't load Nanos",
          message: pager.error!,
          action: 'Try again',
          onAction: pager.refresh,
        );
      } else {
        body = widget.empty ?? Center(child: Text('Nothing to play', style: white));
      }
    } else {
      body = LayoutBuilder(
        builder: (context, constraints) => PageView.builder(
          controller: _pages,
          scrollDirection: Axis.vertical,
          itemCount: posts.length,
          onPageChanged: _onPage,
          itemBuilder: (context, index) {
            final post = posts[index];
            final view = NanoView(
              key: ValueKey(post.id),
              post: post,
              player: _players[post.id],
              failed: _failed.contains(post.id),
              paused: index == _current && _userPaused,
              onTogglePause: index == _current ? _togglePause : null,
              onChanged: pager.replace,
              onRemoved: pager.remove,
            );
            if (!effects) return view;
            return _DepthPage(controller: _pages, index: index, height: constraints.maxHeight, child: view);
          },
        ),
      );
    }
    if (widget.onRefresh != null) {
      body = RefreshIndicator(
        onRefresh: widget.onRefresh!,
        color: Colors.black,
        backgroundColor: Colors.white,
        edgeOffset: MediaQuery.paddingOf(context).top,
        child: body,
      );
    }

    return ColoredBox(
      color: Colors.black,
      child: Stack(
        fit: StackFit.expand,
        children: [
          body,
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            child: SafeArea(
              bottom: false,
              child: SizedBox(
                height: Sizes.topBar,
                child: Row(
                  children: [
                    if (widget.leading != null) widget.leading!,
                    const Spacer(),
                    if (posts.isNotEmpty)
                      DarkGlass(
                        borderRadius: BorderRadius.circular(22),
                        child: IconTap(
                          glyph: muted ? NaroGlyph.soundOff : NaroGlyph.soundOn,
                          label: muted ? 'Turn sound on' : 'Turn sound off',
                          color: Colors.white,
                          size: 20,
                          onTap: () => ref.read(nanoMutedProvider.notifier).state = !muted,
                        ),
                      ),
                    const SizedBox(width: Space.x3),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// The Nano scrolling away holds its place and sinks back while the next
/// one slides over it, so the feed reads as a stack of clips.
class _DepthPage extends StatelessWidget {
  const _DepthPage({required this.controller, required this.index, required this.height, required this.child});

  final PageController controller;
  final int index;
  final double height;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: controller,
      child: child,
      builder: (context, child) {
        var offset = 0.0;
        if (controller.hasClients && controller.position.haveDimensions) {
          offset = (controller.page ?? index.toDouble()) - index;
        }
        if (offset <= 0 || offset >= 1) return child!;
        return Transform.translate(
          offset: Offset(0, offset * height),
          child: Transform.scale(
            scale: 1 - 0.1 * offset,
            child: Stack(
              fit: StackFit.expand,
              children: [
                child!,
                IgnorePointer(child: ColoredBox(color: Colors.black.withValues(alpha: 0.6 * offset))),
              ],
            ),
          ),
        );
      },
    );
  }
}

/// One Nano on screen: the video (or its cover while loading), the actions
/// down the right side, and who posted it with the caption.
class NanoView extends ConsumerStatefulWidget {
  const NanoView({
    super.key,
    required this.post,
    required this.player,
    required this.failed,
    required this.paused,
    this.onTogglePause,
    this.onChanged,
    this.onRemoved,
  });

  final Post post;
  final VideoPlayerController? player;
  final bool failed;
  final bool paused;
  final VoidCallback? onTogglePause;
  final ValueChanged<Post>? onChanged;
  final ValueChanged<String>? onRemoved;

  @override
  ConsumerState<NanoView> createState() => _NanoViewState();
}

class _NanoViewState extends ConsumerState<NanoView> with SingleTickerProviderStateMixin, PostActions<NanoView> {
  late Post _post = widget.post;
  late final AnimationController _burst = AnimationController(vsync: this, duration: const Duration(milliseconds: 700));

  @override
  Post get currentPost => _post;

  @override
  void showPost(Post post) {
    setState(() => _post = post);
    widget.onChanged?.call(post);
  }

  @override
  void didUpdateWidget(NanoView old) {
    super.didUpdateWidget(old);
    if (old.post != widget.post) _post = widget.post;
  }

  @override
  void dispose() {
    _burst.dispose();
    super.dispose();
  }

  void _doubleTapLike() {
    if (NaroEffects.of(context)) _burst.forward(from: 0);
    HapticFeedback.lightImpact();
    toggleLike(true);
  }

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    final post = _post;
    final player = widget.player;
    final ready = player != null && player.value.isInitialized;
    final cover = post.media.isEmpty ? null : post.media.first.coverUrl;
    final strong = t.bodyStrong.copyWith(color: Colors.white, shadows: _shadow);
    final meta = t.meta.copyWith(color: Colors.white, shadows: _shadow);
    final bottom = MediaQuery.paddingOf(context).bottom;

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: widget.onTogglePause,
      onDoubleTap: _doubleTapLike,
      child: Stack(
        fit: StackFit.expand,
        children: [
          if (!ready && cover != null) NetPhoto(url: cover, decodeWidth: MediaQuery.sizeOf(context).width),
          if (ready) _Video(player: player),
          if (widget.failed)
            Center(child: Text("Couldn't play this Nano", style: t.body.copyWith(color: Colors.white)))
          else if (!ready)
            const Center(
              child: SizedBox.square(dimension: 22, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white70)),
            ),
          if (widget.paused)
            Center(
              child: DarkGlass(
                borderRadius: BorderRadius.circular(40),
                child: const SizedBox.square(
                  dimension: 80,
                  child: Center(child: NaroIcon(NaroGlyph.play, color: Colors.white, size: 36)),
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
          // Actions down the right side.
          Positioned(
            right: Space.x1,
            bottom: Space.x6 + bottom,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                _SideAction(
                  count: post.likeCount,
                  onCountTap: post.likeCount > 0 ? openLikers : null,
                  icon: ToggleIconTap(
                    on: post.liked,
                    onGlyph: NaroGlyph.heartFilled,
                    offGlyph: NaroGlyph.heart,
                    onLabel: 'Unlike',
                    offLabel: 'Like',
                    color: Colors.white,
                    size: 28,
                    onTap: () => toggleLike(!post.liked),
                  ),
                ),
                _SideAction(
                  count: post.commentCount,
                  onCountTap: openComments,
                  icon: IconTap(glyph: NaroGlyph.comment, label: 'Comments', color: Colors.white, size: 28, onTap: openComments),
                ),
                _SideAction(
                  icon: IconTap(glyph: NaroGlyph.send, label: 'Send', color: Colors.white, size: 28, onTap: sharePost),
                ),
                _SideAction(
                  icon: ToggleIconTap(
                    on: post.saved,
                    onGlyph: NaroGlyph.bookmarkFilled,
                    offGlyph: NaroGlyph.bookmark,
                    onLabel: 'Remove from saved',
                    offLabel: 'Save',
                    color: Colors.white,
                    size: 28,
                    onTap: toggleSave,
                  ),
                ),
                _SideAction(
                  icon: IconTap(
                    glyph: NaroGlyph.more,
                    label: 'More options',
                    color: Colors.white,
                    size: 28,
                    onTap: () => showPostMenu(context, ref, post, onRemoved: widget.onRemoved, onChanged: showPost),
                  ),
                ),
              ],
            ),
          ),
          // Who posted it, and the caption.
          Positioned(
            left: Space.x4,
            right: 76,
            bottom: Space.x6 + bottom,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                GestureDetector(
                  onTap: () => context.push('/u/${post.author.username}'),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Avatar(profile: post.author, size: 32),
                      const SizedBox(width: Space.x2),
                      Flexible(child: Text(post.author.username, style: strong, maxLines: 1, overflow: TextOverflow.ellipsis)),
                      Text('  ${shortTimeAgo(post.createdAt)}', style: meta),
                    ],
                  ),
                ),
                if (post.caption.isNotEmpty) ...[
                  const SizedBox(height: Space.x2),
                  DefaultTextStyle.merge(
                    style: const TextStyle(shadows: _shadow),
                    child: CaptionText(username: post.author.username, caption: post.caption, color: Colors.white),
                  ),
                ],
                if (post.viewCount > 0) ...[
                  const SizedBox(height: Space.x1),
                  Text(plural(post.viewCount, 'view', 'views'), style: meta),
                ],
              ],
            ),
          ),
          if (ready) Positioned(left: 0, right: 0, bottom: bottom, child: _Progress(player: player)),
        ],
      ),
    );
  }
}

class _Video extends StatelessWidget {
  const _Video({required this.player});

  final VideoPlayerController player;

  @override
  Widget build(BuildContext context) {
    final size = player.value.size;
    final width = size.width <= 0 ? 9.0 : size.width;
    final height = size.height <= 0 ? 16.0 : size.height;
    // Tall videos fill the screen; wide ones are shown whole.
    final fit = width / height < 0.8 ? BoxFit.cover : BoxFit.contain;
    return ClipRect(
      child: FittedBox(
        fit: fit,
        child: SizedBox(width: width, height: height, child: VideoPlayer(player)),
      ),
    );
  }
}

class _Progress extends StatelessWidget {
  const _Progress({required this.player});

  final VideoPlayerController player;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<VideoPlayerValue>(
      valueListenable: player,
      builder: (context, value, _) {
        final total = value.duration.inMilliseconds;
        final share = total <= 0 ? 0.0 : (value.position.inMilliseconds / total).clamp(0.0, 1.0);
        return SizedBox(
          height: 2,
          child: Stack(
            fit: StackFit.expand,
            children: [
              const ColoredBox(color: Color(0x40FFFFFF)),
              FractionallySizedBox(
                alignment: Alignment.centerLeft,
                widthFactor: share,
                child: const ColoredBox(color: Colors.white),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _SideAction extends StatelessWidget {
  const _SideAction({required this.icon, this.count, this.onCountTap});

  final Widget icon;
  final int? count;
  final VoidCallback? onCountTap;

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    final n = count;
    return Padding(
      padding: const EdgeInsets.only(bottom: Space.x2),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          icon,
          if (n != null)
            GestureDetector(
              onTap: onCountTap,
              child: Text(
                n == 0 ? ' ' : compactCount(n),
                style: t.meta.copyWith(color: Colors.white, shadows: _shadow),
              ),
            ),
        ],
      ),
    );
  }
}

class _DarkMessage extends StatelessWidget {
  const _DarkMessage({required this.title, required this.message, this.action, this.onAction});

  final String title;
  final String message;
  final String? action;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: Space.x10),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(title, style: t.serifHeading.copyWith(color: Colors.white), textAlign: TextAlign.center),
            const SizedBox(height: Space.x2),
            Text(message, style: t.body.copyWith(color: Colors.white70), textAlign: TextAlign.center),
            if (action != null) ...[
              const SizedBox(height: Space.x5),
              OutlinedButton(
                onPressed: onAction,
                style: OutlinedButton.styleFrom(
                  foregroundColor: Colors.white,
                  side: const BorderSide(color: Colors.white54),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Radii.control)),
                ),
                child: Text(action!, style: t.button.copyWith(color: Colors.white)),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// A message for an empty Nano feed with one action, on black.
class NanoEmpty extends StatelessWidget {
  const NanoEmpty({super.key, required this.title, required this.message, this.action, this.onAction});

  final String title;
  final String message;
  final String? action;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) =>
      _DarkMessage(title: title, message: message, action: action, onAction: onAction);
}

class NanoViewerArgs {
  const NanoViewerArgs({required this.posts, this.initialIndex = 0});

  final List<Post> posts;
  final int initialIndex;
}

/// Nanos opened from a grid or a link, with a back button.
class NanoViewerScreen extends StatefulWidget {
  const NanoViewerScreen({super.key, required this.args});

  final NanoViewerArgs args;

  @override
  State<NanoViewerScreen> createState() => _NanoViewerScreenState();
}

class _NanoViewerScreenState extends State<NanoViewerScreen> {
  late final PostPager _pager = PostPager.fixed(widget.args.posts);

  @override
  void dispose() {
    _pager.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    void back() {
      if (context.canPop()) context.pop();
    }

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: naroSystemBars(Brightness.dark),
      child: Scaffold(
        backgroundColor: Colors.black,
        body: NanoFeed(
          pager: _pager,
          initialIndex: widget.args.initialIndex.clamp(0, widget.args.posts.isEmpty ? 0 : widget.args.posts.length - 1),
          leading: Padding(
            padding: const EdgeInsets.only(left: Space.x3),
            child: DarkGlass(
              borderRadius: BorderRadius.circular(22),
              child: IconTap(glyph: NaroGlyph.back, label: 'Back', color: Colors.white, size: 20, onTap: back),
            ),
          ),
          empty: NanoEmpty(
            title: 'Nothing to play',
            message: 'This Nano is no longer available',
            action: 'Go back',
            onAction: back,
          ),
        ),
      ),
    );
  }
}
