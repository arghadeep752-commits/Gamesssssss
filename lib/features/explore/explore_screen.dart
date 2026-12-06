import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/auth_scaffold.dart';
import '../../ui/formatting.dart';
import '../../ui/naro_icon.dart';
import '../../ui/social_widgets.dart';
import '../social/application/post_pager.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';
import '../social/presentation/post_grid.dart';

/// Search for people and hashtags, and browse recent public posts.
class ExploreScreen extends ConsumerStatefulWidget {
  const ExploreScreen({super.key});

  @override
  ConsumerState<ExploreScreen> createState() => _ExploreScreenState();
}

class _ExploreScreenState extends ConsumerState<ExploreScreen> {
  late final PostPager _grid = PostPager((before) => ref.read(socialRepositoryProvider).exploreFeed(before: before));
  final _search = TextEditingController();
  final _focus = FocusNode();
  final _scroll = ScrollController();
  Timer? _debounce;
  int _run = 0;
  String _query = '';
  bool _searching = false;
  String? _searchError;
  List<ProfileCard> _people = const [];
  List<HashtagHit> _tags = const [];
  List<ProfileCard> _suggested = const [];

  bool get _inSearch => _focus.hasFocus || _query.isNotEmpty;

  @override
  void initState() {
    super.initState();
    _grid.refresh();
    _focus.addListener(_onFocus);
    _scroll.addListener(() {
      if (_scroll.position.extentAfter < 600) _grid.more();
    });
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _focus.removeListener(_onFocus);
    _focus.dispose();
    _search.dispose();
    _scroll.dispose();
    _grid.dispose();
    super.dispose();
  }

  void _onFocus() {
    setState(() {});
    if (_focus.hasFocus && _suggested.isEmpty) {
      ref.read(socialRepositoryProvider).suggestedProfiles().then((value) {
        if (mounted) setState(() => _suggested = value);
      }).catchError((Object _) {});
    }
  }

  void _onChanged(String text) {
    _debounce?.cancel();
    final query = text.trim();
    setState(() => _query = query);
    if (query.isEmpty) {
      setState(() {
        _people = const [];
        _tags = const [];
        _searching = false;
        _searchError = null;
      });
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 300), () => _runSearch(query));
  }

  Future<void> _runSearch(String query) async {
    final run = ++_run;
    setState(() {
      _searching = true;
      _searchError = null;
    });
    final repo = ref.read(socialRepositoryProvider);
    final tagQuery = query.replaceAll('#', '');
    try {
      final results = await Future.wait([
        query.startsWith('#') ? Future.value(const <ProfileCard>[]) : repo.searchProfiles(query),
        tagQuery.isEmpty ? Future.value(const <HashtagHit>[]) : repo.searchHashtags(tagQuery),
      ]);
      if (!mounted || run != _run) return;
      setState(() {
        _people = results[0] as List<ProfileCard>;
        _tags = results[1] as List<HashtagHit>;
      });
    } on SocialFailure catch (failure) {
      if (mounted && run == _run) setState(() => _searchError = failure.message);
    } finally {
      if (mounted && run == _run) setState(() => _searching = false);
    }
  }

  void _cancelSearch() {
    _search.clear();
    _onChanged('');
    _focus.unfocus();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    ref.listen(contentVersionProvider, (_, _) => _grid.refresh());

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: naroSystemBars(Theme.of(context).brightness),
      child: Scaffold(
        backgroundColor: c.background,
        body: SafeArea(
          bottom: false,
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(Space.x4, Space.x2, Space.x2, Space.x2),
                child: Row(
                  children: [
                    Expanded(
                      child: SizedBox(
                        height: 40,
                        child: TextField(
                          controller: _search,
                          focusNode: _focus,
                          onChanged: _onChanged,
                          textInputAction: TextInputAction.search,
                          style: t.body,
                          autocorrect: false,
                          decoration: InputDecoration(
                            hintText: 'Search people and #hashtags',
                            hintStyle: t.body.copyWith(color: c.textMuted),
                            filled: true,
                            fillColor: c.surface,
                            isDense: true,
                            contentPadding: const EdgeInsets.symmetric(vertical: 10),
                            prefixIcon: Padding(
                              padding: const EdgeInsets.symmetric(horizontal: Space.x3),
                              child: NaroIcon(NaroGlyph.search, color: c.textMuted, size: 18),
                            ),
                            prefixIconConstraints: const BoxConstraints(minWidth: 40, minHeight: 40),
                            suffixIcon: _query.isEmpty
                                ? null
                                : IconTap(
                                    glyph: NaroGlyph.close,
                                    label: 'Clear search',
                                    size: 16,
                                    color: c.textMuted,
                                    onTap: () {
                                      _search.clear();
                                      _onChanged('');
                                    },
                                  ),
                            border: OutlineInputBorder(borderRadius: BorderRadius.circular(Radii.control), borderSide: BorderSide.none),
                            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(Radii.control), borderSide: BorderSide.none),
                            focusedBorder: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(Radii.control),
                              borderSide: BorderSide(color: c.hairline),
                            ),
                          ),
                        ),
                      ),
                    ),
                    if (_inSearch)
                      TextButton(
                        onPressed: _cancelSearch,
                        child: Text('Cancel', style: t.link),
                      )
                    else
                      const SizedBox(width: Space.x2),
                  ],
                ),
              ),
              Expanded(child: _inSearch ? _results(context) : _gridView(context)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _gridView(BuildContext context) {
    final c = context.naro;
    return RefreshIndicator(
      color: c.textPrimary,
      backgroundColor: c.background,
      onRefresh: _grid.refresh,
      child: ListenableBuilder(
        listenable: _grid,
        builder: (context, _) {
          final items = _grid.items;
          return CustomScrollView(
            controller: _scroll,
            physics: const AlwaysScrollableScrollPhysics(),
            slivers: [
              if (!_grid.loaded && _grid.loading)
                const SliverGridSkeleton()
              else if (items.isEmpty && _grid.error != null)
                SliverToBoxAdapter(
                  child: EmptyState(
                    title: "Couldn't load Explore",
                    message: _grid.error!,
                    actionLabel: 'Try again',
                    onAction: _grid.refresh,
                  ),
                )
              else if (items.isEmpty)
                const SliverToBoxAdapter(
                  child: EmptyState(
                    glyph: NaroGlyph.search,
                    title: 'Nothing to explore yet',
                    message: 'Photos and Nanos from public accounts show up here',
                  ),
                )
              else ...[
                SliverPostGrid(posts: items),
                SliverToBoxAdapter(
                  child: SizedBox(
                    height: 72,
                    child: Center(
                      child: _grid.loadingMore
                          ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))
                          : const SizedBox.shrink(),
                    ),
                  ),
                ),
              ],
            ],
          );
        },
      ),
    );
  }

  Widget _results(BuildContext context) {
    final t = NaroText.of(context);
    if (_query.isEmpty) {
      return ListView(
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        children: [
          if (_suggested.isNotEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(Space.page, Space.x3, Space.page, Space.x2),
              child: Text('Suggested for you', style: t.bodyStrong),
            ),
          for (final card in _suggested)
            PersonRow(profile: card, onTap: () => context.push('/u/${card.username}')),
        ],
      );
    }
    final nothing = !_searching && _searchError == null && _people.isEmpty && _tags.isEmpty;
    return ListView(
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: const EdgeInsets.only(bottom: Space.x8),
      children: [
        if (_searching && _people.isEmpty && _tags.isEmpty)
          const Padding(
            padding: EdgeInsets.all(Space.x8),
            child: Center(child: SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))),
          ),
        if (_searchError != null)
          EmptyState(title: "Couldn't search", message: _searchError!, actionLabel: 'Try again', onAction: () => _runSearch(_query)),
        if (nothing) EmptyState(title: 'No results', message: 'Nothing matches "$_query"'),
        for (final tag in _tags)
          InkWell(
            onTap: () => context.push('/tag/${tag.tag}'),
            splashFactory: NoSplash.splashFactory,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: Space.page, vertical: Space.x2),
              child: Row(
                children: [
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: context.naro.hairline)),
                    alignment: Alignment.center,
                    child: Text('#', style: t.heading),
                  ),
                  const SizedBox(width: Space.x3),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('#${tag.tag}', style: t.bodyStrong),
                        Text(plural(tag.count, 'post', 'posts'), style: t.caption),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        for (final card in _people) PersonRow(profile: card, onTap: () => context.push('/u/${card.username}')),
      ],
    );
  }
}
