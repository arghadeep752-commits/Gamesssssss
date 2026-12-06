import 'dart:async';
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../auth/data/auth_repository.dart' show supabaseClientProvider;
import 'models.dart';

/// Errors from the social features, in words people read.
class SocialFailure implements Exception {
  const SocialFailure(this.message);

  final String message;

  @override
  String toString() => 'SocialFailure($message)';
}

SocialFailure mapSocialError(Object error) {
  if (error is SocialFailure) return error;
  final text = error.toString().toLowerCase();
  if (error is TimeoutException ||
      error is SocketException ||
      error is http.ClientException ||
      text.contains('socketexception') ||
      text.contains('failed host lookup')) {
    return const SocialFailure('No connection. Check your internet and try again.');
  }
  if (error is PostgrestException) {
    final message = error.message.toLowerCase();
    if (error.code == '23505' || message.contains('username_unavailable')) {
      return const SocialFailure("That username isn't available");
    }
    if (message.contains('profiles_username_shape')) {
      return const SocialFailure('Use 3 to 30 letters, numbers, periods or underscores');
    }
    if (message.contains('blocked')) return const SocialFailure("You can't do that with this account");
    if (message.contains('not_found')) return const SocialFailure('This is no longer available');
  }
  return const SocialFailure('Something went wrong. Please try again.');
}

/// Everything the social screens need from the backend.
abstract interface class SocialRepository {
  String? get currentUserId;

  Future<List<Post>> homeFeed({DateTime? before});
  Future<List<Post>> exploreFeed({DateTime? before});
  Future<List<Post>> nanoFeed({DateTime? before});
  Future<List<Post>> profilePosts(String userId, PostKind kind, {DateTime? before});
  Future<List<Post>> savedPosts({DateTime? before});
  Future<List<Post>> hashtagPosts(String tag, {DateTime? before});
  Future<Post?> post(String id);
  Future<Post> createPost({required PostKind kind, required String caption, String altText, required List<NewMedia> media});
  Future<int> setLike(String postId, bool liked);
  Future<void> setSave(String postId, bool saved);
  Future<void> hidePost(String postId);
  Future<void> deletePost(String postId);
  Future<void> report({required String targetType, required String targetId, required String reason});

  Future<List<Comment>> comments(String postId);
  Future<Comment> addComment(String postId, String body, {String? parentId});
  Future<void> deleteComment(String commentId);
  Future<int> setCommentLike(String commentId, bool liked);
  Future<List<FollowEntry>> postLikers(String postId);
  Future<Post> updateCaption(String postId, String caption);
  Future<void> markPostViewed(String postId);

  Future<ProfileDetail?> profile({String? username, String? id});
  Future<List<ProfileCard>> searchProfiles(String query);
  Future<List<HashtagHit>> searchHashtags(String query);
  Future<List<ProfileCard>> suggestedProfiles();
  Future<FollowState> follow(String userId);
  Future<void> unfollow(String userId);
  Future<void> respondToRequest(String followerId, {required bool accept});
  Future<void> removeFollower(String followerId);
  Future<List<FollowEntry>> followList(String userId, {required bool followers});
  Future<List<ProfileCard>> followRequests();
  Future<void> block(String userId);
  Future<void> unblock(String userId);
  Future<List<ProfileCard>> blockedProfiles();
  Future<void> setPrivate(bool isPrivate);
  Future<void> updateProfile({
    required String fullName,
    required String username,
    required String bio,
    required String website,
    required bool isPrivate,
    String? avatarPath,
  });
  Future<void> deleteAccount();

  Future<List<StoryGroup>> storyTray();
  Future<void> createStory(String path);
  Future<void> markStoryViewed(String storyId);
  Future<void> deleteStory(String storyId);
  Future<List<ProfileCard>> storyViewers(String storyId);

  Future<List<AppNotification>> notifications();
  Future<void> markNotificationsRead();
  Future<UnreadCounts> unreadCounts();

  Future<String> startConversation(String userId);
  Future<List<Conversation>> conversations();
  Future<ConversationInfo?> conversationInfo(String conversationId);
  Future<List<ChatMessage>> messages(String conversationId, {DateTime? before});
  Future<ChatMessage> sendMessage(
    String conversationId,
    String body, {
    MessageKind kind,
    String? postId,
    String? storyId,
  });
  Future<ChatMessage?> message(String messageId);
  Future<void> deleteMessage(String messageId);
  Future<void> markConversationRead(String conversationId);
  Stream<ChatMessage> watchMessages(String conversationId);
  Stream<String> watchDeletedMessages();
  ChatRoom joinChat(String conversationId);
}

/// Live extras for one open chat: who is typing.
abstract interface class ChatRoom {
  /// Ids of people typing right now, each time they type.
  Stream<String> get typing;
  void sendTyping();
  Future<void> leave();
}

class SupabaseSocialRepository implements SocialRepository {
  SupabaseSocialRepository(this._client);

  final SupabaseClient _client;

  @override
  String? get currentUserId => _client.auth.currentUser?.id;

  Future<T> _run<T>(Future<T> Function() action) async {
    try {
      return await action().timeout(const Duration(seconds: 25));
    } catch (error) {
      throw mapSocialError(error);
    }
  }

  Future<dynamic> _rpc(String name, [Map<String, dynamic>? params]) =>
      _run(() async => await _client.rpc(name, params: params));

  Future<List<Post>> _posts(String name, Map<String, dynamic> params) async {
    final result = await _rpc(name, params);
    if (result is! List) return const [];
    return result.whereType<Map>().map((e) => Post.fromJson(Map<String, dynamic>.from(e))).toList();
  }

  String? _iso(DateTime? value) => value?.toUtc().toIso8601String();

  @override
  Future<List<Post>> homeFeed({DateTime? before}) => _posts('home_feed', {'p_before': _iso(before), 'p_limit': 12});

  @override
  Future<List<Post>> exploreFeed({DateTime? before}) => _posts('explore_feed', {'p_before': _iso(before), 'p_limit': 30});

  @override
  Future<List<Post>> nanoFeed({DateTime? before}) => _posts('nano_feed', {'p_before': _iso(before), 'p_limit': 8});

  @override
  Future<List<Post>> profilePosts(String userId, PostKind kind, {DateTime? before}) => _posts('profile_posts', {
        'p_user': userId,
        'p_kind': kind.name,
        'p_before': _iso(before),
        'p_limit': 30,
      });

  @override
  Future<List<Post>> savedPosts({DateTime? before}) => _posts('saved_posts', {'p_before': _iso(before), 'p_limit': 30});

  @override
  Future<List<Post>> hashtagPosts(String tag, {DateTime? before}) =>
      _posts('hashtag_posts', {'p_tag': tag, 'p_before': _iso(before), 'p_limit': 30});

  @override
  Future<Post?> post(String id) async {
    final result = await _rpc('post_json', {'p_id': id});
    return result is Map ? Post.fromJson(Map<String, dynamic>.from(result)) : null;
  }

  @override
  Future<Post> createPost({
    required PostKind kind,
    required String caption,
    String altText = '',
    required List<NewMedia> media,
  }) async {
    final result = await _rpc('create_post', {
      'p_kind': kind.name,
      'p_caption': caption,
      'p_alt_text': altText,
      'p_media': media.map((m) => m.toJson()).toList(),
    });
    if (result is! Map) throw const SocialFailure("Couldn't publish. Please try again.");
    return Post.fromJson(Map<String, dynamic>.from(result));
  }

  @override
  Future<int> setLike(String postId, bool liked) async {
    final result = await _rpc('set_like', {'p_post': postId, 'p_liked': liked});
    return result is Map ? (result['like_count'] as num?)?.toInt() ?? 0 : 0;
  }

  @override
  Future<void> setSave(String postId, bool saved) => _rpc('set_save', {'p_post': postId, 'p_saved': saved});

  @override
  Future<void> hidePost(String postId) => _rpc('hide_post', {'p_post': postId});

  @override
  Future<void> deletePost(String postId) => _run(() async => await _client.from('posts').delete().eq('id', postId));

  @override
  Future<void> report({required String targetType, required String targetId, required String reason}) => _run(
        () async => await _client.from('reports').insert({
          'reporter_id': currentUserId,
          'target_type': targetType,
          'target_id': targetId,
          'reason': reason,
        }),
      );

  @override
  Future<List<Comment>> comments(String postId) async {
    final result = await _rpc('post_comments', {'p_post': postId});
    if (result is! List) return const [];
    return result.whereType<Map>().map((e) => Comment.fromJson(Map<String, dynamic>.from(e))).toList();
  }

  @override
  Future<Comment> addComment(String postId, String body, {String? parentId}) async {
    final result = await _rpc('add_comment', {'p_post': postId, 'p_body': body, 'p_parent': parentId});
    return Comment.fromJson(Map<String, dynamic>.from(result as Map));
  }

  @override
  Future<void> deleteComment(String commentId) =>
      _run(() async => await _client.from('comments').delete().eq('id', commentId));

  @override
  Future<int> setCommentLike(String commentId, bool liked) async {
    final result = await _rpc('set_comment_like', {'p_comment': commentId, 'p_liked': liked});
    return result is Map ? (result['like_count'] as num?)?.toInt() ?? 0 : 0;
  }

  @override
  Future<List<FollowEntry>> postLikers(String postId) async {
    final result = await _rpc('post_likers', {'p_post': postId});
    if (result is! List) return const [];
    return result.whereType<Map>().map((e) => FollowEntry.fromJson(Map<String, dynamic>.from(e))).toList();
  }

  @override
  Future<Post> updateCaption(String postId, String caption) async {
    final result = await _rpc('update_caption', {'p_post': postId, 'p_caption': caption});
    if (result is! Map) throw const SocialFailure("Couldn't save the caption. Please try again.");
    return Post.fromJson(Map<String, dynamic>.from(result));
  }

  @override
  Future<void> markPostViewed(String postId) => _rpc('mark_post_viewed', {'p_post': postId});

  @override
  Future<ProfileDetail?> profile({String? username, String? id}) async {
    final result = await _rpc('profile_view', {'p_username': username, 'p_id': id});
    return result is Map ? ProfileDetail.fromJson(Map<String, dynamic>.from(result)) : null;
  }

  List<ProfileCard> _cards(Object? result) => result is List
      ? result.whereType<Map>().map((e) => ProfileCard.fromJson(Map<String, dynamic>.from(e))).toList()
      : const [];

  @override
  Future<List<ProfileCard>> searchProfiles(String query) async => _cards(await _rpc('search_profiles', {'p_query': query}));

  @override
  Future<List<HashtagHit>> searchHashtags(String query) async {
    final result = await _rpc('search_hashtags', {'p_query': query});
    if (result is! List) return const [];
    return result.whereType<Map>().map((e) => HashtagHit.fromJson(Map<String, dynamic>.from(e))).toList();
  }

  @override
  Future<List<ProfileCard>> suggestedProfiles() async => _cards(await _rpc('suggested_profiles', {'p_limit': 12}));

  @override
  Future<FollowState> follow(String userId) async => followStateFrom(await _rpc('follow_user', {'p_target': userId}));

  @override
  Future<void> unfollow(String userId) => _rpc('unfollow_user', {'p_target': userId});

  @override
  Future<void> respondToRequest(String followerId, {required bool accept}) =>
      _rpc('respond_follow_request', {'p_follower': followerId, 'p_accept': accept});

  @override
  Future<void> removeFollower(String followerId) => _rpc('remove_follower', {'p_follower': followerId});

  @override
  Future<List<FollowEntry>> followList(String userId, {required bool followers}) async {
    final result = await _rpc('follow_list', {'p_user': userId, 'p_which': followers ? 'followers' : 'following'});
    if (result is! List) return const [];
    return result.whereType<Map>().map((e) => FollowEntry.fromJson(Map<String, dynamic>.from(e))).toList();
  }

  @override
  Future<List<ProfileCard>> followRequests() async => _cards(await _rpc('follow_requests'));

  @override
  Future<void> block(String userId) => _rpc('block_user', {'p_target': userId});

  @override
  Future<void> unblock(String userId) => _rpc('unblock_user', {'p_target': userId});

  @override
  Future<List<ProfileCard>> blockedProfiles() async => _cards(await _rpc('my_blocked'));

  @override
  Future<void> setPrivate(bool isPrivate) => _run(
        () async => await _client.from('profiles').update({'is_private': isPrivate}).eq('id', currentUserId ?? ''),
      );

  @override
  Future<void> updateProfile({
    required String fullName,
    required String username,
    required String bio,
    required String website,
    required bool isPrivate,
    String? avatarPath,
  }) =>
      _run(() async => await _client.from('profiles').update({
            'full_name': fullName,
            'username': username,
            'bio': bio,
            'website': website.isEmpty ? null : website,
            'is_private': isPrivate,
            'avatar_path': ?avatarPath,
          }).eq('id', currentUserId ?? ''));

  @override
  Future<void> deleteAccount() async {
    await _rpc('delete_my_account');
    try {
      await _client.auth.signOut();
    } catch (_) {
      // The account is already gone, so the server may refuse; the session on
      // this phone is cleared either way.
    }
  }

  @override
  Future<List<StoryGroup>> storyTray() async {
    final result = await _rpc('story_tray');
    if (result is! List) return const [];
    return result.whereType<Map>().map((e) => StoryGroup.fromJson(Map<String, dynamic>.from(e))).toList();
  }

  @override
  Future<void> createStory(String path) => _rpc('create_story', {'p_path': path});

  @override
  Future<void> markStoryViewed(String storyId) => _rpc('mark_story_viewed', {'p_story': storyId});

  @override
  Future<void> deleteStory(String storyId) =>
      _run(() async => await _client.from('stories').delete().eq('id', storyId));

  @override
  Future<List<ProfileCard>> storyViewers(String storyId) async =>
      _cards(await _rpc('story_viewers', {'p_story': storyId}));

  @override
  Future<List<AppNotification>> notifications() async {
    final result = await _rpc('my_notifications', {'p_limit': 60});
    if (result is! List) return const [];
    return result.whereType<Map>().map((e) => AppNotification.fromJson(Map<String, dynamic>.from(e))).toList();
  }

  @override
  Future<void> markNotificationsRead() => _rpc('mark_notifications_read');

  @override
  Future<UnreadCounts> unreadCounts() async {
    final result = await _rpc('unread_counts');
    return result is Map ? UnreadCounts.fromJson(Map<String, dynamic>.from(result)) : const UnreadCounts();
  }

  @override
  Future<String> startConversation(String userId) async =>
      (await _rpc('start_dm', {'p_other': userId})).toString();

  @override
  Future<List<Conversation>> conversations() async {
    final result = await _rpc('my_conversations');
    if (result is! List) return const [];
    return result.whereType<Map>().map((e) => Conversation.fromJson(Map<String, dynamic>.from(e))).toList();
  }

  @override
  Future<ConversationInfo?> conversationInfo(String conversationId) async {
    final result = await _rpc('conversation_info', {'p_conv': conversationId});
    return result is Map ? ConversationInfo.fromJson(Map<String, dynamic>.from(result)) : null;
  }

  @override
  Future<List<ChatMessage>> messages(String conversationId, {DateTime? before}) async {
    final result = await _rpc('conversation_messages', {'p_conv': conversationId, 'p_before': _iso(before), 'p_limit': 40});
    if (result is! List) return const [];
    return result.whereType<Map>().map((e) => ChatMessage.fromJson(Map<String, dynamic>.from(e))).toList();
  }

  @override
  Future<ChatMessage> sendMessage(
    String conversationId,
    String body, {
    MessageKind kind = MessageKind.text,
    String? postId,
    String? storyId,
  }) async {
    final result = await _rpc('send_message', {
      'p_conv': conversationId,
      'p_body': body,
      'p_kind': switch (kind) {
        MessageKind.text => 'text',
        MessageKind.post => 'post',
        MessageKind.storyReply => 'story_reply',
        MessageKind.storyLike => 'story_like',
      },
      'p_post': postId,
      'p_story': storyId,
    });
    if (result is! Map) throw const SocialFailure("Couldn't send. Please try again.");
    return ChatMessage.fromJson(Map<String, dynamic>.from(result));
  }

  @override
  Future<ChatMessage?> message(String messageId) async {
    final result = await _rpc('get_message', {'p_id': messageId});
    return result is Map ? ChatMessage.fromJson(Map<String, dynamic>.from(result)) : null;
  }

  @override
  Future<void> deleteMessage(String messageId) =>
      _run(() async => await _client.from('messages').delete().eq('id', messageId));

  @override
  Future<void> markConversationRead(String conversationId) =>
      _rpc('mark_conversation_read', {'p_conv': conversationId});

  @override
  Stream<ChatMessage> watchMessages(String conversationId) {
    late final StreamController<ChatMessage> controller;
    RealtimeChannel? channel;
    controller = StreamController<ChatMessage>(
      onListen: () {
        channel = _client
            .channel('messages:$conversationId')
            .onPostgresChanges(
              event: PostgresChangeEvent.insert,
              schema: 'public',
              table: 'messages',
              filter: PostgresChangeFilter(
                type: PostgresChangeFilterType.eq,
                column: 'conversation_id',
                value: conversationId,
              ),
              callback: (payload) {
                if (!controller.isClosed) controller.add(ChatMessage.fromJson(payload.newRecord));
              },
            )
            .subscribe();
      },
      onCancel: () async {
        final active = channel;
        if (active != null) await _client.removeChannel(active);
      },
    );
    return controller.stream;
  }

  @override
  Stream<String> watchDeletedMessages() {
    late final StreamController<String> controller;
    RealtimeChannel? channel;
    controller = StreamController<String>(
      onListen: () {
        // Deleted rows only carry their id, so every client hears every unsend
        // and drops the ones it has.
        channel = _client
            .channel('messages-deleted-${DateTime.now().microsecondsSinceEpoch}')
            .onPostgresChanges(
              event: PostgresChangeEvent.delete,
              schema: 'public',
              table: 'messages',
              callback: (payload) {
                final id = payload.oldRecord['id'];
                if (id is String && !controller.isClosed) controller.add(id);
              },
            )
            .subscribe();
      },
      onCancel: () async {
        final active = channel;
        if (active != null) await _client.removeChannel(active);
      },
    );
    return controller.stream;
  }

  @override
  ChatRoom joinChat(String conversationId) => _SupabaseChatRoom(_client, conversationId);
}

class _SupabaseChatRoom implements ChatRoom {
  _SupabaseChatRoom(this._client, String conversationId) : _me = _client.auth.currentUser?.id {
    _channel = _client.channel('chat-$conversationId', opts: const RealtimeChannelConfig(self: false));
    _channel
        .onBroadcast(
          event: 'typing',
          callback: (payload) {
            final inner = payload['payload'];
            final id = payload['user_id'] ?? (inner is Map ? inner['user_id'] : null);
            if (id is String && id != _me && !_typing.isClosed) _typing.add(id);
          },
        )
        .subscribe();
  }

  final SupabaseClient _client;
  final String? _me;
  late final RealtimeChannel _channel;
  final StreamController<String> _typing = StreamController<String>.broadcast();
  DateTime _lastSent = DateTime.fromMillisecondsSinceEpoch(0);

  @override
  Stream<String> get typing => _typing.stream;

  @override
  void sendTyping() {
    final now = DateTime.now();
    if (_me == null || now.difference(_lastSent) < const Duration(seconds: 2)) return;
    _lastSent = now;
    unawaited(_channel.sendBroadcastMessage(event: 'typing', payload: {'user_id': _me}).then((_) {}, onError: (Object _) {}));
  }

  @override
  Future<void> leave() async {
    await _typing.close();
    await _client.removeChannel(_channel);
  }
}

final socialRepositoryProvider = Provider<SocialRepository>(
  (ref) => SupabaseSocialRepository(ref.watch(supabaseClientProvider)),
);

/// Bumped after something is published, so feeds and profiles reload.
final contentVersionProvider = StateProvider<int>((ref) => 0);

/// Which tab is showing, so video can pause when you leave Nano.
final currentTabProvider = StateProvider<int>((ref) => 0);

final unreadCountsProvider = FutureProvider.autoDispose<UnreadCounts>(
  (ref) => ref.watch(socialRepositoryProvider).unreadCounts(),
);
