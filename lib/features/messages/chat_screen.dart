import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/formatting.dart';
import '../../ui/glass.dart';
import '../../ui/naro_icon.dart';
import '../../ui/naro_page.dart';
import '../../ui/social_widgets.dart';
import '../feed/post_menu.dart';
import '../nano/nano_feed.dart';
import '../social/data/models.dart';
import '../social/data/presence.dart';
import '../social/data/social_repository.dart';

class _Pending {
  _Pending(this.localId, this.body);

  final int localId;
  final String body;
  bool failed = false;
}

/// One conversation. New messages and unsends arrive live, you see when the
/// other person is typing or has NARO open, and "Seen" shows under your
/// latest message once they've read it. Shared posts and story replies show
/// as cards.
class ChatScreen extends ConsumerStatefulWidget {
  const ChatScreen({super.key, required this.conversationId});

  final String conversationId;

  @override
  ConsumerState<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends ConsumerState<ChatScreen> with WidgetsBindingObserver {
  final _input = TextEditingController();
  final _scroll = ScrollController();
  final List<ChatMessage> _messages = [];
  final List<_Pending> _pending = [];
  ConversationInfo? _info;
  bool _loading = true;
  bool _loadingOlder = false;
  bool _noMore = false;
  bool _typing = false;
  String? _error;
  int _nextLocalId = 0;
  StreamSubscription<ChatMessage>? _live;
  StreamSubscription<String>? _unsent;
  StreamSubscription<String>? _typingSub;
  late final ChatRoom _room;
  Timer? _seenTimer;
  Timer? _readTimer;
  Timer? _typingTimer;

  String get _id => widget.conversationId;
  SocialRepository get _repo => ref.read(socialRepositoryProvider);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _input.addListener(_onInput);
    _scroll.addListener(() {
      if (_scroll.position.extentAfter < 400) _loadOlder();
    });
    final repo = _repo;
    _live = repo.watchMessages(_id).listen(_onLive, onError: (Object _) {});
    _unsent = repo.watchDeletedMessages().listen(_onUnsent, onError: (Object _) {});
    _room = repo.joinChat(_id);
    _typingSub = _room.typing.listen((_) => _showTyping());
    _seenTimer = Timer.periodic(const Duration(seconds: 15), (_) => _refreshInfo());
    _load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _live?.cancel();
    _unsent?.cancel();
    _typingSub?.cancel();
    _room.leave();
    _seenTimer?.cancel();
    _readTimer?.cancel();
    _typingTimer?.cancel();
    _input.dispose();
    _scroll.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _catchUp();
  }

  void _onInput() {
    setState(() {});
    if (_input.text.trim().isNotEmpty) _room.sendTyping();
  }

  void _showTyping() {
    if (!mounted) return;
    setState(() => _typing = true);
    _typingTimer?.cancel();
    _typingTimer = Timer(const Duration(milliseconds: 3500), () {
      if (mounted) setState(() => _typing = false);
    });
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([_repo.conversationInfo(_id), _repo.messages(_id)]);
      if (!mounted) return;
      final info = results[0] as ConversationInfo?;
      final messages = results[1] as List<ChatMessage>;
      setState(() {
        _info = info;
        _messages
          ..clear()
          ..addAll(messages);
        _noMore = messages.length < 40;
        if (info == null) _error = "This conversation isn't available";
      });
      _markRead();
    } on SocialFailure catch (failure) {
      if (mounted) setState(() => _error = failure.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  /// Picks up anything sent or unsent while the app was in the background.
  Future<void> _catchUp() async {
    try {
      final latest = await _repo.messages(_id);
      if (!mounted) return;
      final ids = latest.map((m) => m.id).toSet();
      final oldest = latest.isEmpty ? null : latest.last.createdAt;
      setState(() {
        if (oldest != null) {
          _messages.removeWhere((m) => !m.createdAt.isBefore(oldest) && !ids.contains(m.id));
        }
        for (final message in latest.reversed) {
          _insert(message);
        }
      });
      _markRead();
      _refreshInfo();
    } on SocialFailure {
      // Shown again on the next try.
    }
  }

  Future<void> _loadOlder() async {
    if (_loadingOlder || _noMore || _messages.isEmpty) return;
    setState(() => _loadingOlder = true);
    try {
      final older = await _repo.messages(_id, before: _messages.last.createdAt);
      if (!mounted) return;
      final known = _messages.map((m) => m.id).toSet();
      setState(() {
        _messages.addAll(older.where((m) => !known.contains(m.id)));
        _noMore = older.length < 40;
      });
    } on SocialFailure {
      // Try again on the next scroll.
    } finally {
      if (mounted) setState(() => _loadingOlder = false);
    }
  }

  Future<void> _refreshInfo() async {
    try {
      final info = await _repo.conversationInfo(_id);
      if (mounted && info != null) setState(() => _info = info);
    } on SocialFailure {
      // Keep the last known state.
    }
  }

  void _markRead() {
    _readTimer?.cancel();
    _readTimer = Timer(const Duration(milliseconds: 500), () async {
      try {
        await _repo.markConversationRead(_id);
        if (mounted) ref.invalidate(unreadCountsProvider);
      } on SocialFailure {
        // Not important enough to bother anyone.
      }
    });
  }

  /// Adds a message in time order, newest first, replacing an older copy.
  void _insert(ChatMessage message) {
    final existing = _messages.indexWhere((m) => m.id == message.id);
    if (existing >= 0) {
      _messages[existing] = message;
      return;
    }
    final index = _messages.indexWhere((m) => m.createdAt.isBefore(message.createdAt));
    if (index < 0) {
      _messages.add(message);
    } else {
      _messages.insert(index, message);
    }
  }

  Future<void> _onLive(ChatMessage message) async {
    if (!mounted) return;
    setState(() => _insert(message));
    if (message.senderId != _repo.currentUserId) {
      _markRead();
      setState(() => _typing = false);
    }
    // A live row has no attached post or story yet; fetch the full message.
    if (message.needsDetails) {
      try {
        final full = await _repo.message(message.id);
        if (mounted && full != null) setState(() => _insert(full));
      } on SocialFailure {
        // The card fills in on the next load.
      }
    }
  }

  void _onUnsent(String id) {
    if (!mounted || !_messages.any((m) => m.id == id)) return;
    setState(() => _messages.removeWhere((m) => m.id == id));
  }

  Future<void> _send([_Pending? retry]) async {
    final body = retry?.body ?? _input.text.trim();
    if (body.isEmpty) return;
    final pending = retry ?? _Pending(_nextLocalId++, body);
    setState(() {
      pending.failed = false;
      if (retry == null) _pending.add(pending);
    });
    if (retry == null) _input.clear();
    HapticFeedback.lightImpact();
    try {
      final sent = await _repo.sendMessage(_id, body);
      if (!mounted) return;
      setState(() {
        _pending.remove(pending);
        _insert(sent);
      });
    } on SocialFailure catch (failure) {
      if (!mounted) return;
      setState(() => pending.failed = true);
      showNaroMessage(context, failure.message);
    }
  }

  Future<void> _messageOptions(ChatMessage message) async {
    final mine = message.senderId == _repo.currentUserId;
    final hasText = message.body.trim().isNotEmpty;
    if (!mine && !hasText) return;
    HapticFeedback.selectionClick();
    final action = await showActionSheet<String>(
      context,
      actions: [
        if (hasText) ('Copy text', 'copy', false),
        if (mine) ('Unsend', 'unsend', true),
      ],
    );
    if (!mounted || action == null) return;
    if (action == 'copy') {
      await Clipboard.setData(ClipboardData(text: message.body));
      if (mounted) showNaroMessage(context, 'Copied');
      return;
    }
    final yes = await confirm(
      context,
      title: 'Unsend this message?',
      message: "It'll be removed for everyone in this chat",
      action: 'Unsend',
    );
    if (!yes || !mounted) return;
    final index = _messages.indexWhere((m) => m.id == message.id);
    setState(() => _messages.removeWhere((m) => m.id == message.id));
    try {
      await _repo.deleteMessage(message.id);
    } on SocialFailure catch (failure) {
      if (!mounted) return;
      setState(() => _messages.insert(index < 0 ? 0 : index.clamp(0, _messages.length), message));
      showNaroMessage(context, failure.message);
    }
  }

  void _openPost(Post post) {
    if (post.kind == PostKind.nano) {
      context.push('/nanos', extra: NanoViewerArgs(posts: [post]));
    } else {
      context.push('/p/${post.id}', extra: post);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final info = _info;
    final me = _repo.currentUserId;
    final online = info != null && ref.watch(presenceProvider).contains(info.other.id);

    Widget body;
    if (_loading && _messages.isEmpty) {
      body = const Center(child: CircularProgressIndicator(strokeWidth: 2));
    } else if (_error != null && _messages.isEmpty) {
      body = Center(child: EmptyState(title: "Couldn't open this chat", message: _error!, actionLabel: 'Try again', onAction: _load));
    } else {
      // Newest at the bottom: typing, then pending sends, then messages.
      final pending = _pending.reversed.toList();
      final lead = (_typing ? 1 : 0) + pending.length;
      final count = lead + _messages.length;
      final lastMineIndex = _messages.indexWhere((m) => m.senderId == me);
      final seen = info != null &&
          lastMineIndex >= 0 &&
          pending.isEmpty &&
          !info.otherLastReadAt.isBefore(_messages[lastMineIndex].createdAt);

      body = count == 0
          ? Center(
              child: Padding(
                padding: const EdgeInsets.all(Space.x10),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (info != null) Avatar(profile: info.other, size: 80),
                    const SizedBox(height: Space.x4),
                    Text(info?.other.displayName ?? '', style: t.serifHeading),
                    const SizedBox(height: Space.x1),
                    Text('Say hi to @${info?.other.username ?? ''}', style: t.bodySecondary),
                  ],
                ),
              ),
            )
          : ListView.builder(
              controller: _scroll,
              reverse: true,
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              padding: const EdgeInsets.symmetric(horizontal: Space.x4, vertical: Space.x3),
              itemCount: count + 1,
              itemBuilder: (context, index) {
                if (index == count) {
                  return _loadingOlder
                      ? const Padding(
                          padding: EdgeInsets.all(Space.x4),
                          child: Center(child: SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))),
                        )
                      : const SizedBox(height: Space.x2);
                }
                if (_typing && index == 0) return const _TypingBubble();
                final p = index - (_typing ? 1 : 0);
                if (p < pending.length) {
                  final item = pending[p];
                  return _Bubble(
                    text: item.body,
                    mine: true,
                    faded: !item.failed,
                    note: item.failed ? 'Not sent. Tap to try again' : 'Sending',
                    noteIsError: item.failed,
                    onTap: item.failed ? () => _send(item) : null,
                  );
                }
                final i = index - lead;
                final message = _messages[i];
                final mine = message.senderId == me;
                final older = i + 1 < _messages.length ? _messages[i + 1] : null;
                final showTime = older == null || message.createdAt.difference(older.createdAt).inMinutes >= 60;
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (showTime)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: Space.x3),
                        child: Text(
                          '${shortTimeAgo(message.createdAt)} · ${clockTime(message.createdAt)}',
                          style: t.meta,
                          textAlign: TextAlign.center,
                        ),
                      ),
                    _MessageView(
                      message: message,
                      mine: mine,
                      otherName: info?.other.username ?? '',
                      note: i == lastMineIndex && seen ? 'Seen' : null,
                      onLongPress: () => _messageOptions(message),
                      onOpenPost: _openPost,
                    ),
                  ],
                );
              },
            );
    }

    final canSend = _input.text.trim().isNotEmpty && info != null;
    return NaroPage(
      title: info?.other.displayName ?? 'Message',
      actions: [
        if (info != null)
          Semantics(
            button: true,
            label: "Open @${info.other.username}'s profile",
            excludeSemantics: true,
            child: GestureDetector(
              onTap: () => context.push('/u/${info.other.username}'),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: Space.x3),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    AnimatedSwitcher(
                      duration: Motion.quick,
                      child: Text(
                        _typing ? 'typing' : (online ? 'Active now' : ''),
                        key: ValueKey(_typing ? 1 : (online ? 2 : 3)),
                        style: t.meta,
                      ),
                    ),
                    const SizedBox(width: Space.x2),
                    Stack(
                      clipBehavior: Clip.none,
                      children: [
                        Avatar(profile: info.other, size: 32),
                        if (online)
                          Positioned(
                            right: -1,
                            bottom: -1,
                            child: Container(
                              width: 10,
                              height: 10,
                              decoration: BoxDecoration(
                                color: c.textPrimary,
                                shape: BoxShape.circle,
                                border: Border.all(color: c.background, width: 2),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
      ],
      body: body,
      bottom: Glass(
        border: Border(top: BorderSide(color: c.hairline, width: 0.5)),
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(Space.x4, Space.x2, Space.x2, Space.x2),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _input,
                    style: t.body,
                    minLines: 1,
                    maxLines: 5,
                    maxLength: 2000,
                    enabled: info != null,
                    textCapitalization: TextCapitalization.sentences,
                    decoration: InputDecoration(
                      hintText: 'Message',
                      counterText: '',
                      isDense: true,
                      filled: true,
                      fillColor: c.surface,
                      contentPadding: const EdgeInsets.symmetric(horizontal: Space.x4, vertical: 11),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(22), borderSide: BorderSide.none),
                      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(22), borderSide: BorderSide.none),
                      disabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(22), borderSide: BorderSide.none),
                      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(22), borderSide: BorderSide(color: c.hairline)),
                    ),
                  ),
                ),
                const SizedBox(width: Space.x1),
                AnimatedScale(
                  scale: canSend ? 1 : 0.9,
                  duration: Motion.quick,
                  curve: Motion.ease,
                  child: IconTap(
                    glyph: NaroGlyph.send,
                    label: 'Send',
                    color: canSend ? c.textPrimary : c.textMuted,
                    onTap: canSend ? () => _send() : null,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// A message of any kind: text, a shared post, or a reply to or like of a story.
class _MessageView extends StatelessWidget {
  const _MessageView({
    required this.message,
    required this.mine,
    required this.otherName,
    required this.onLongPress,
    required this.onOpenPost,
    this.note,
  });

  final ChatMessage message;
  final bool mine;
  final String otherName;
  final String? note;
  final VoidCallback onLongPress;
  final ValueChanged<Post> onOpenPost;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    switch (message.kind) {
      case MessageKind.text:
        return _Bubble(text: message.body, mine: mine, note: note, onLongPress: onLongPress);
      case MessageKind.post:
        final post = message.post;
        return _Attachment(
          mine: mine,
          note: note,
          onLongPress: onLongPress,
          onTap: post == null ? null : () => onOpenPost(post),
          child: post == null
              ? const _Unavailable(text: 'This post is no longer available')
              : _PostCardMini(post: post),
        );
      case MessageKind.storyReply:
      case MessageKind.storyLike:
        final story = message.story;
        final like = message.kind == MessageKind.storyLike;
        final label = like
            ? (mine ? 'You liked their story' : 'Liked your story')
            : (mine ? 'You replied to their story' : 'Replied to your story');
        return Column(
          crossAxisAlignment: mine ? CrossAxisAlignment.end : CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.only(top: Space.x2, bottom: Space.x1),
              child: Text(label, style: t.meta),
            ),
            Row(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(Radii.control),
                  child: SizedBox(
                    width: 84,
                    height: 150,
                    child: story?.url == null
                        ? ColoredBox(
                            color: c.surface,
                            child: Center(
                              child: Padding(
                                padding: const EdgeInsets.all(Space.x2),
                                child: Text('Story ended', style: t.meta, textAlign: TextAlign.center),
                              ),
                            ),
                          )
                        : NetPhoto(url: story!.url, decodeWidth: 84),
                  ),
                ),
                if (like)
                  Padding(
                    padding: const EdgeInsets.only(left: Space.x2),
                    child: NaroIcon(NaroGlyph.heartFilled, color: c.textPrimary, size: 22, weight: 1),
                  ),
              ],
            ),
            if (!like && message.body.isNotEmpty) _Bubble(text: message.body, mine: mine, note: note, onLongPress: onLongPress),
            if (like && note != null)
              Padding(
                padding: const EdgeInsets.only(top: 2, left: Space.x1, right: Space.x1),
                child: Text(note!, style: t.meta),
              ),
          ],
        );
    }
  }
}

class _Attachment extends StatelessWidget {
  const _Attachment({required this.mine, required this.child, required this.onLongPress, this.onTap, this.note});

  final bool mine;
  final Widget child;
  final VoidCallback onLongPress;
  final VoidCallback? onTap;
  final String? note;

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: Space.x1),
      child: Column(
        crossAxisAlignment: mine ? CrossAxisAlignment.end : CrossAxisAlignment.start,
        children: [
          GestureDetector(onTap: onTap, onLongPress: onLongPress, child: child),
          if (note != null)
            Padding(
              padding: const EdgeInsets.only(top: 2, left: Space.x1, right: Space.x1),
              child: Text(note!, style: t.meta),
            ),
        ],
      ),
    );
  }
}

class _PostCardMini extends StatelessWidget {
  const _PostCardMini({required this.post});

  final Post post;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final width = MediaQuery.sizeOf(context).width * 0.6;
    final nano = post.kind == PostKind.nano;
    return Container(
      width: width,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(Radii.sheet),
        border: Border.all(color: c.hairline, width: 0.5),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.all(Space.x2),
            child: Row(
              children: [
                Avatar(profile: post.author, size: 24),
                const SizedBox(width: Space.x2),
                Expanded(child: Text(post.author.username, style: t.label, maxLines: 1, overflow: TextOverflow.ellipsis)),
              ],
            ),
          ),
          AspectRatio(
            aspectRatio: nano ? 9 / 14 : (post.media.isEmpty ? 1 : post.media.first.feedAspect),
            child: Stack(
              fit: StackFit.expand,
              children: [
                post.thumbUrl == null ? ColoredBox(color: nano ? const Color(0xFF151515) : c.background) : NetPhoto(url: post.thumbUrl, decodeWidth: width),
                if (nano)
                  const Center(child: NaroIcon(NaroGlyph.play, color: Colors.white, size: 32)),
              ],
            ),
          ),
          if (post.caption.isNotEmpty)
            Padding(
              padding: const EdgeInsets.all(Space.x2),
              child: Text(post.caption, style: t.caption, maxLines: 2, overflow: TextOverflow.ellipsis),
            ),
        ],
      ),
    );
  }
}

class _Unavailable extends StatelessWidget {
  const _Unavailable({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(Radii.sheet),
        border: Border.all(color: c.hairline),
      ),
      child: Text(text, style: NaroText.of(context).caption),
    );
  }
}

/// Three dots that breathe while the other person types.
class _TypingBubble extends StatefulWidget {
  const _TypingBubble();

  @override
  State<_TypingBubble> createState() => _TypingBubbleState();
}

class _TypingBubbleState extends State<_TypingBubble> with SingleTickerProviderStateMixin {
  late final AnimationController _dots = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100))..repeat();

  @override
  void dispose() {
    _dots.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    return Align(
      alignment: Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: Space.x1),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        decoration: BoxDecoration(
          color: c.surface,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: c.hairline, width: 0.5),
        ),
        child: Semantics(
          label: 'Typing',
          child: AnimatedBuilder(
            animation: _dots,
            builder: (context, _) => Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                for (var i = 0; i < 3; i++)
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 2),
                    child: Opacity(
                      opacity: 0.35 + 0.65 * (1 - ((_dots.value * 3 - i) % 3 - 0.5).abs().clamp(0.0, 1.0)),
                      child: Container(
                        width: 6,
                        height: 6,
                        decoration: BoxDecoration(color: c.textSecondary, shape: BoxShape.circle),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble({
    required this.text,
    required this.mine,
    this.note,
    this.noteIsError = false,
    this.faded = false,
    this.onTap,
    this.onLongPress,
  });

  final String text;
  final bool mine;
  final String? note;
  final bool noteIsError;
  final bool faded;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final maxWidth = MediaQuery.sizeOf(context).width * 0.74;
    return GestureDetector(
      onTap: onTap,
      onLongPress: onLongPress,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Column(
          crossAxisAlignment: mine ? CrossAxisAlignment.end : CrossAxisAlignment.start,
          children: [
            Opacity(
              opacity: faded ? 0.6 : 1,
              child: Container(
                constraints: BoxConstraints(maxWidth: maxWidth),
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
                decoration: BoxDecoration(
                  color: mine ? c.ink : c.surface,
                  borderRadius: BorderRadius.circular(18),
                  border: mine ? null : Border.all(color: c.hairline, width: 0.5),
                ),
                child: Text(text, style: t.body.copyWith(color: mine ? c.onInk : c.textPrimary)),
              ),
            ),
            if (note != null)
              Padding(
                padding: const EdgeInsets.only(top: 2, left: Space.x1, right: Space.x1),
                child: Text(note!, style: t.meta.copyWith(color: noteIsError ? c.error : null)),
              ),
          ],
        ),
      ),
    );
  }
}
