import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/formatting.dart';
import '../../ui/naro_icon.dart';
import '../../ui/naro_page.dart';
import '../../ui/social_widgets.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';

class _Pending {
  _Pending(this.localId, this.body);

  final int localId;
  final String body;
  bool failed = false;
}

/// One conversation. New messages arrive live; "Seen" shows under your
/// latest message once the other person has opened the chat.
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
  String? _error;
  int _nextLocalId = 0;
  StreamSubscription<ChatMessage>? _live;
  Timer? _seenTimer;
  Timer? _readTimer;

  String get _id => widget.conversationId;
  SocialRepository get _repo => ref.read(socialRepositoryProvider);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _input.addListener(() => setState(() {}));
    _scroll.addListener(() {
      if (_scroll.position.extentAfter < 400) _loadOlder();
    });
    _live = _repo.watchMessages(_id).listen(_onLive, onError: (Object _) {});
    _seenTimer = Timer.periodic(const Duration(seconds: 15), (_) => _refreshInfo());
    _load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _live?.cancel();
    _seenTimer?.cancel();
    _readTimer?.cancel();
    _input.dispose();
    _scroll.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _catchUp();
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

  /// Picks up anything sent while the app was in the background.
  Future<void> _catchUp() async {
    try {
      final latest = await _repo.messages(_id);
      if (!mounted) return;
      for (final message in latest.reversed) {
        _insert(message);
      }
      setState(() {});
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

  /// Adds a message in time order, newest first, ignoring repeats.
  void _insert(ChatMessage message) {
    if (_messages.any((m) => m.id == message.id)) return;
    final index = _messages.indexWhere((m) => m.createdAt.isBefore(message.createdAt));
    if (index < 0) {
      _messages.add(message);
    } else {
      _messages.insert(index, message);
    }
  }

  void _onLive(ChatMessage message) {
    if (!mounted) return;
    setState(() => _insert(message));
    if (message.senderId != _repo.currentUserId) _markRead();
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

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final info = _info;
    final me = _repo.currentUserId;

    Widget body;
    if (_loading && _messages.isEmpty) {
      body = const Center(child: CircularProgressIndicator(strokeWidth: 2));
    } else if (_error != null && _messages.isEmpty) {
      body = Center(child: EmptyState(title: "Couldn't open this chat", message: _error!, actionLabel: 'Try again', onAction: _load));
    } else {
      // Newest at the bottom: pending sends first, then confirmed messages.
      final pending = _pending.reversed.toList();
      final count = pending.length + _messages.length;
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
                    if (info != null) Avatar(profile: info.other, size: 72),
                    const SizedBox(height: Space.x4),
                    Text(info?.other.displayName ?? '', style: t.heading),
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
                if (index < pending.length) {
                  final p = pending[index];
                  return _Bubble(
                    text: p.body,
                    mine: true,
                    faded: !p.failed,
                    note: p.failed ? 'Not sent. Tap to try again' : 'Sending',
                    noteIsError: p.failed,
                    onTap: p.failed ? () => _send(p) : null,
                  );
                }
                final i = index - pending.length;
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
                    _Bubble(text: message.body, mine: mine, note: i == lastMineIndex && seen ? 'Seen' : null),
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
                child: Avatar(profile: info.other, size: 32),
              ),
            ),
          ),
      ],
      body: body,
      bottom: SafeArea(
        top: false,
        child: Container(
          decoration: BoxDecoration(border: Border(top: BorderSide(color: c.hairline, width: 0.5))),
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
              IconTap(
                glyph: NaroGlyph.send,
                label: 'Send',
                color: canSend ? c.textPrimary : c.textMuted,
                onTap: canSend ? () => _send() : null,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble({required this.text, required this.mine, this.note, this.noteIsError = false, this.faded = false, this.onTap});

  final String text;
  final bool mine;
  final String? note;
  final bool noteIsError;
  final bool faded;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final maxWidth = MediaQuery.sizeOf(context).width * 0.74;
    return GestureDetector(
      onTap: onTap,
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
