import 'package:flutter/foundation.dart';

import '../data/models.dart';
import '../data/social_repository.dart';

/// A list of posts that loads a page at a time, newest first.
class PostPager extends ChangeNotifier {
  PostPager(this._load);

  /// Posts already in hand. Refreshing keeps them; it never loads more.
  factory PostPager.fixed(List<Post> posts) {
    final pager = PostPager((before) async => before == null ? posts : const <Post>[]);
    pager.items.addAll(posts);
    pager.loaded = true;
    pager.done = true;
    return pager;
  }

  final Future<List<Post>> Function(DateTime? before) _load;

  final List<Post> items = [];
  bool _disposed = false;
  bool loading = false;
  bool loadingMore = false;
  bool done = false;
  bool loaded = false;
  String? error;

  Future<void> refresh() async {
    if (loading) return;
    loading = true;
    error = null;
    notifyListeners();
    try {
      final page = await _load(null);
      items
        ..clear()
        ..addAll(page);
      done = page.isEmpty;
      loaded = true;
    } on SocialFailure catch (failure) {
      error = failure.message;
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  Future<void> more() async {
    if (loading || loadingMore || done || items.isEmpty) return;
    loadingMore = true;
    notifyListeners();
    try {
      final page = await _load(items.last.createdAt);
      final known = items.map((p) => p.id).toSet();
      items.addAll(page.where((p) => !known.contains(p.id)));
      if (page.isEmpty) done = true;
    } on SocialFailure catch (failure) {
      error = failure.message;
    } finally {
      loadingMore = false;
      notifyListeners();
    }
  }

  @override
  void notifyListeners() {
    if (!_disposed) super.notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }

  void replace(Post post) {
    final index = items.indexWhere((p) => p.id == post.id);
    if (index < 0) return;
    items[index] = post;
    notifyListeners();
  }

  void remove(String postId) {
    items.removeWhere((p) => p.id == postId);
    notifyListeners();
  }
}
