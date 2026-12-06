import 'package:flutter/foundation.dart';

import '../../../core/config/env.dart';

/// Public link for a file in the `media` bucket.
String mediaUrl(String path) => '${Env.supabaseUrl}/storage/v1/object/public/media/$path';

DateTime _date(Object? value) => DateTime.tryParse(value?.toString() ?? '')?.toLocal() ?? DateTime.now();
int _int(Object? value) => value is num ? value.toInt() : int.tryParse(value?.toString() ?? '') ?? 0;
String _str(Object? value) => value?.toString() ?? '';
Map<String, dynamic> _map(Object? value) => value is Map ? Map<String, dynamic>.from(value) : const {};
List<Map<String, dynamic>> _list(Object? value) =>
    value is List ? value.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList() : const [];

@immutable
class ProfileCard {
  const ProfileCard({
    required this.id,
    required this.username,
    this.fullName = '',
    this.avatarPath,
    this.isPrivate = false,
  });

  factory ProfileCard.fromJson(Map<String, dynamic> json) => ProfileCard(
        id: _str(json['id']),
        username: _str(json['username']),
        fullName: _str(json['full_name']),
        avatarPath: json['avatar_path'] as String?,
        isPrivate: json['is_private'] == true,
      );

  final String id;
  final String username;
  final String fullName;
  final String? avatarPath;
  final bool isPrivate;

  String get displayName => fullName.trim().isEmpty ? username : fullName.trim();
  String? get avatarUrl => avatarPath == null ? null : mediaUrl(avatarPath!);
}

enum PostKind { photo, nano }

@immutable
class MediaItem {
  const MediaItem({
    required this.isVideo,
    required this.path,
    this.coverPath,
    this.width,
    this.height,
    this.durationMs,
  });

  factory MediaItem.fromJson(Map<String, dynamic> json) => MediaItem(
        isVideo: json['type'] == 'video',
        path: _str(json['path']),
        coverPath: json['cover_path'] as String?,
        width: json['width'] == null ? null : _int(json['width']),
        height: json['height'] == null ? null : _int(json['height']),
        durationMs: json['duration_ms'] == null ? null : _int(json['duration_ms']),
      );

  final bool isVideo;
  final String path;
  final String? coverPath;
  final int? width;
  final int? height;
  final int? durationMs;

  String get url => mediaUrl(path);
  String? get coverUrl => coverPath == null ? null : mediaUrl(coverPath!);

  /// Width over height, kept between 4:5 portrait and 1.91:1 landscape.
  double get feedAspect {
    final w = width, h = height;
    if (w == null || h == null || w <= 0 || h <= 0) return 1;
    return (w / h).clamp(0.8, 1.91);
  }
}

@immutable
class Post {
  const Post({
    required this.id,
    required this.kind,
    required this.author,
    required this.caption,
    required this.altText,
    required this.createdAt,
    required this.media,
    required this.likeCount,
    required this.commentCount,
    required this.liked,
    required this.saved,
    this.viewCount = 0,
  });

  factory Post.fromJson(Map<String, dynamic> json) => Post(
        id: _str(json['id']),
        kind: json['kind'] == 'nano' ? PostKind.nano : PostKind.photo,
        author: ProfileCard.fromJson(_map(json['author'])),
        caption: _str(json['caption']),
        altText: _str(json['alt_text']),
        createdAt: _date(json['created_at']),
        media: _list(json['media']).map(MediaItem.fromJson).toList(),
        likeCount: _int(json['like_count']),
        commentCount: _int(json['comment_count']),
        liked: json['liked'] == true,
        saved: json['saved'] == true,
        viewCount: _int(json['view_count']),
      );

  final String id;
  final PostKind kind;
  final ProfileCard author;
  final String caption;
  final String altText;
  final DateTime createdAt;
  final List<MediaItem> media;
  final int likeCount;
  final int commentCount;
  final bool liked;
  final bool saved;

  /// People who watched a Nano for a couple of seconds, not counting the author.
  final int viewCount;

  /// The picture for grids: the first photo, or a Nano's cover.
  String? get thumbUrl {
    if (media.isEmpty) return null;
    final first = media.first;
    if (first.isVideo) return first.coverUrl;
    return first.url;
  }

  Post copyWith({int? likeCount, int? commentCount, bool? liked, bool? saved, String? caption}) => Post(
        id: id,
        kind: kind,
        author: author,
        caption: caption ?? this.caption,
        altText: altText,
        createdAt: createdAt,
        media: media,
        likeCount: likeCount ?? this.likeCount,
        commentCount: commentCount ?? this.commentCount,
        liked: liked ?? this.liked,
        saved: saved ?? this.saved,
        viewCount: viewCount,
      );
}

@immutable
class Comment {
  const Comment({
    required this.id,
    required this.body,
    required this.createdAt,
    required this.author,
    required this.canDelete,
    this.parentId,
    this.likeCount = 0,
    this.liked = false,
  });

  factory Comment.fromJson(Map<String, dynamic> json) => Comment(
        id: _str(json['id']),
        body: _str(json['body']),
        createdAt: _date(json['created_at']),
        author: ProfileCard.fromJson(_map(json['author'])),
        canDelete: json['can_delete'] == true,
        parentId: json['parent_id'] as String?,
        likeCount: _int(json['like_count']),
        liked: json['liked'] == true,
      );

  Comment copyWith({int? likeCount, bool? liked}) => Comment(
        id: id,
        body: body,
        createdAt: createdAt,
        author: author,
        canDelete: canDelete,
        parentId: parentId,
        likeCount: likeCount ?? this.likeCount,
        liked: liked ?? this.liked,
      );

  final String id;
  final String body;
  final DateTime createdAt;
  final ProfileCard author;
  final bool canDelete;
  final String? parentId;
  final int likeCount;
  final bool liked;
}

enum FollowState { none, pending, accepted }

FollowState followStateFrom(Object? value) => switch (value) {
      'accepted' => FollowState.accepted,
      'pending' => FollowState.pending,
      _ => FollowState.none,
    };

@immutable
class ProfileDetail {
  const ProfileDetail({
    required this.card,
    required this.bio,
    required this.website,
    required this.postCount,
    required this.nanoCount,
    required this.followerCount,
    required this.followingCount,
    required this.isMe,
    required this.following,
    required this.followsMe,
    required this.blocked,
    required this.canView,
  });

  factory ProfileDetail.fromJson(Map<String, dynamic> json) => ProfileDetail(
        card: ProfileCard.fromJson(json),
        bio: _str(json['bio']),
        website: _str(json['website']),
        postCount: _int(json['post_count']),
        nanoCount: _int(json['nano_count']),
        followerCount: _int(json['follower_count']),
        followingCount: _int(json['following_count']),
        isMe: json['is_me'] == true,
        following: followStateFrom(json['following']),
        followsMe: json['follows_me'] == true,
        blocked: json['blocked'] == true,
        canView: json['can_view'] == true,
      );

  final ProfileCard card;
  final String bio;
  final String website;
  final int postCount;
  final int nanoCount;
  final int followerCount;
  final int followingCount;
  final bool isMe;
  final FollowState following;
  final bool followsMe;
  final bool blocked;
  final bool canView;
}

@immutable
class FollowEntry {
  const FollowEntry(this.card, this.following);

  factory FollowEntry.fromJson(Map<String, dynamic> json) =>
      FollowEntry(ProfileCard.fromJson(json), followStateFrom(json['following']));

  final ProfileCard card;
  final FollowState following;
}

@immutable
class StoryItem {
  const StoryItem({required this.id, required this.path, required this.createdAt, required this.expiresAt, required this.viewed});

  factory StoryItem.fromJson(Map<String, dynamic> json) => StoryItem(
        id: _str(json['id']),
        path: _str(json['path']),
        createdAt: _date(json['created_at']),
        expiresAt: _date(json['expires_at']),
        viewed: json['viewed'] == true,
      );

  final String id;
  final String path;
  final DateTime createdAt;
  final DateTime expiresAt;
  final bool viewed;

  String get url => mediaUrl(path);

  /// Share of the 24 hours still left.
  double get remaining {
    final total = expiresAt.difference(createdAt).inSeconds;
    if (total <= 0) return 0;
    return (expiresAt.difference(DateTime.now()).inSeconds / total).clamp(0.0, 1.0);
  }
}

@immutable
class StoryGroup {
  const StoryGroup({required this.author, required this.stories, required this.allViewed});

  factory StoryGroup.fromJson(Map<String, dynamic> json) => StoryGroup(
        author: ProfileCard.fromJson(_map(json['author'])),
        stories: _list(json['stories']).map(StoryItem.fromJson).toList(),
        allViewed: json['all_viewed'] == true,
      );

  final ProfileCard author;
  final List<StoryItem> stories;
  final bool allViewed;

  /// The newest story decides how much of the ring is left.
  double get remaining => stories.isEmpty ? 0 : stories.last.remaining;
}

enum NotificationType { like, comment, reply, follow, followRequest, followAccept, mention, commentLike }

@immutable
class AppNotification {
  const AppNotification({
    required this.id,
    required this.type,
    required this.createdAt,
    required this.read,
    required this.actor,
    this.postId,
    this.postThumb,
    this.postIsNano = false,
    this.comment,
    this.actorFollowing = FollowState.none,
  });

  factory AppNotification.fromJson(Map<String, dynamic> json) => AppNotification(
        id: _int(json['id']),
        type: switch (json['type']) {
          'like' => NotificationType.like,
          'comment' => NotificationType.comment,
          'reply' => NotificationType.reply,
          'follow_request' => NotificationType.followRequest,
          'follow_accept' => NotificationType.followAccept,
          'mention' => NotificationType.mention,
          'comment_like' => NotificationType.commentLike,
          _ => NotificationType.follow,
        },
        createdAt: _date(json['created_at']),
        read: json['read'] == true,
        actor: ProfileCard.fromJson(_map(json['actor'])),
        postId: json['post_id'] as String?,
        postThumb: json['post_thumb'] as String?,
        postIsNano: json['post_kind'] == 'nano',
        comment: json['comment'] as String?,
        actorFollowing: followStateFrom(json['actor_following']),
      );

  final int id;
  final NotificationType type;
  final DateTime createdAt;
  final bool read;
  final ProfileCard actor;
  final String? postId;
  final String? postThumb;
  final bool postIsNano;
  final String? comment;
  final FollowState actorFollowing;
}

@immutable
class UnreadCounts {
  const UnreadCounts({this.notifications = 0, this.messages = 0, this.requests = 0});

  factory UnreadCounts.fromJson(Map<String, dynamic> json) => UnreadCounts(
        notifications: _int(json['notifications']),
        messages: _int(json['messages']),
        requests: _int(json['requests']),
      );

  final int notifications;
  final int messages;
  final int requests;
}

enum MessageKind { text, post, storyReply, storyLike }

MessageKind messageKindFrom(Object? value) => switch (value) {
      'post' => MessageKind.post,
      'story_reply' => MessageKind.storyReply,
      'story_like' => MessageKind.storyLike,
      _ => MessageKind.text,
    };

/// The story a reply or like points at. [path] is null once it has expired.
@immutable
class StoryRef {
  const StoryRef({required this.id, required this.author, this.path});

  factory StoryRef.fromJson(Map<String, dynamic> json) => StoryRef(
        id: _str(json['id']),
        author: ProfileCard.fromJson(_map(json['author'])),
        path: json['path'] as String?,
      );

  final String id;
  final ProfileCard author;
  final String? path;

  String? get url => path == null ? null : mediaUrl(path!);
}

@immutable
class ChatMessage {
  const ChatMessage({
    required this.id,
    required this.body,
    required this.senderId,
    required this.createdAt,
    this.kind = MessageKind.text,
    this.postId,
    this.post,
    this.story,
  });

  factory ChatMessage.fromJson(Map<String, dynamic> json) {
    final post = json['post'];
    final story = json['story'];
    return ChatMessage(
      id: _str(json['id']),
      body: _str(json['body']),
      senderId: _str(json['sender_id']),
      createdAt: _date(json['created_at']),
      kind: messageKindFrom(json['kind']),
      postId: json['post_id'] as String?,
      post: post is Map ? Post.fromJson(Map<String, dynamic>.from(post)) : null,
      story: story is Map ? StoryRef.fromJson(Map<String, dynamic>.from(story)) : null,
    );
  }

  final String id;
  final String body;
  final String senderId;
  final DateTime createdAt;
  final MessageKind kind;
  final String? postId;

  /// The shared post, when the person reading can still see it.
  final Post? post;
  final StoryRef? story;

  /// A live insert only carries the row; attachments are fetched afterwards.
  bool get needsDetails => (kind == MessageKind.post && post == null && postId != null) ||
      ((kind == MessageKind.storyReply || kind == MessageKind.storyLike) && story == null);
}

@immutable
class Conversation {
  const Conversation({required this.id, required this.other, this.lastMessage, this.unread = false});

  factory Conversation.fromJson(Map<String, dynamic> json) {
    final last = json['last_message'];
    return Conversation(
      id: _str(json['id']),
      other: ProfileCard.fromJson(_map(json['other'])),
      lastMessage: last is Map ? ChatMessage.fromJson({...Map<String, dynamic>.from(last), 'id': ''}) : null,
      unread: json['unread'] == true,
    );
  }

  final String id;
  final ProfileCard other;
  final ChatMessage? lastMessage;
  final bool unread;
}

@immutable
class ConversationInfo {
  const ConversationInfo({required this.id, required this.other, required this.otherLastReadAt});

  factory ConversationInfo.fromJson(Map<String, dynamic> json) => ConversationInfo(
        id: _str(json['id']),
        other: ProfileCard.fromJson(_map(json['other'])),
        otherLastReadAt: _date(json['other_last_read_at']),
      );

  final String id;
  final ProfileCard other;
  final DateTime otherLastReadAt;
}

@immutable
class HashtagHit {
  const HashtagHit(this.tag, this.count);

  factory HashtagHit.fromJson(Map<String, dynamic> json) => HashtagHit(_str(json['tag']), _int(json['count']));

  final String tag;
  final int count;
}

/// A file that's been uploaded and is ready to attach to a post.
@immutable
class NewMedia {
  const NewMedia({required this.path, this.coverPath, this.width, this.height, this.durationMs});

  final String path;
  final String? coverPath;
  final int? width;
  final int? height;
  final int? durationMs;

  Map<String, dynamic> toJson() => {
        'path': path,
        'cover_path': ?coverPath,
        'width': ?width,
        'height': ?height,
        'duration_ms': ?durationMs,
      };
}
