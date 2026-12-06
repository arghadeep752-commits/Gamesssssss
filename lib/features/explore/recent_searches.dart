import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme/theme_mode_controller.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';

/// A person or hashtag you opened from search.
@immutable
class RecentSearch {
  const RecentSearch.person(ProfileCard this.person) : tag = null;
  const RecentSearch.tag(String this.tag) : person = null;

  final ProfileCard? person;
  final String? tag;

  String get key => person != null ? 'u:${person!.id}' : 't:$tag';

  Map<String, dynamic> toJson() => person != null
      ? {
          'kind': 'person',
          'id': person!.id,
          'username': person!.username,
          'full_name': person!.fullName,
          'avatar_path': person!.avatarPath,
          'is_private': person!.isPrivate,
        }
      : {'kind': 'tag', 'tag': tag};

  static RecentSearch? fromJson(Object? value) {
    if (value is! Map) return null;
    final json = Map<String, dynamic>.from(value);
    if (json['kind'] == 'tag' && json['tag'] is String) return RecentSearch.tag(json['tag'] as String);
    if (json['kind'] == 'person' && json['id'] is String) return RecentSearch.person(ProfileCard.fromJson(json));
    return null;
  }
}

/// The last dozen searches, kept on this phone for the signed-in account only.
class RecentSearchesController extends Notifier<List<RecentSearch>> {
  String get _key => 'naro.recent_searches.${ref.read(socialRepositoryProvider).currentUserId ?? 'none'}';

  @override
  List<RecentSearch> build() {
    final saved = ref.watch(sharedPreferencesProvider).getStringList(_key) ?? const [];
    final items = <RecentSearch>[];
    for (final raw in saved) {
      try {
        final item = RecentSearch.fromJson(jsonDecode(raw));
        if (item != null) items.add(item);
      } catch (_) {
        // Skip anything unreadable.
      }
    }
    return items;
  }

  Future<void> add(RecentSearch item) async {
    state = [item, ...state.where((s) => s.key != item.key)].take(12).toList();
    await _save();
  }

  Future<void> remove(RecentSearch item) async {
    state = state.where((s) => s.key != item.key).toList();
    await _save();
  }

  Future<void> clear() async {
    state = const [];
    await _save();
  }

  Future<void> _save() =>
      ref.read(sharedPreferencesProvider).setStringList(_key, [for (final s in state) jsonEncode(s.toJson())]);
}

final recentSearchesProvider = NotifierProvider<RecentSearchesController, List<RecentSearch>>(RecentSearchesController.new);
