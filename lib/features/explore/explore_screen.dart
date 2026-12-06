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
import '../../ui/glass.dart';
import '../../ui/naro_icon.dart';
import '../../ui/social_widgets.dart';
import '../social/application/post_pager.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';
import '../social/presentation/post_grid.dart';
import 'recent_searches.dart';

/// Search for people and hashtags, and browse recent public posts. The
/// header is frosted glass, and the grid scrolls under it.
class ExploreScreen extends ConsumerStatefulWidget {
  const ExploreScreen({super.key});

  @override
  ConsumerState<ExploreScreen> createState() => _ExploreScreenState();
}

class _ExploreScreenState extends ConsumerState<ExploreScreen> {
  static const _headerHeight = 112.0;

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

  void _openPerson(ProfileCard card) {
    ref.read(recentSearchesProvider.notifier).add(RecentSearch.person(card));
    context.push('/u/${card.username}');
  }

  void _openTag(String tag) {
    ref.read(recentSearchesProvider.notifier).add(RecentSearch.tag(tag));
    context.push('/tag/$tag');
  }

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final top = MediaQuery.paddingOf(context).top;
    final contentTop = top + _headerHeight;
    ref.listen(contentVersionProvider, (_, _) => _grid.refresh());

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: naroSystemBars(Theme.of(context).brightness),
      child: Scaffold(
        backgroundColor: c.background,
        body: Stack(
          fit: StackFit.expand,
          children: [
            _inSearch ? _results(context, contentTop) : _gridView(context, contentTop),
            Positioned(
              top: 0,
              left: 0,
              right: 0,
              child: Glass(
                border: Border(bottom: BorderSide(color: c.hairline, width: 0.5)),
                child: Padding(
                  padding: EdgeInsets.only(top: top),
                  child: SizedBox(
                    height: _headerHeight,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Padding(
                          padding: const EdgeInsets.fromLTRB(Space.page, Space.x3, Space.page, 0),
                          child: Semantics(header: true, child: Text('Explore', style: t.screenTitle)),
                        ),
                        const Spacer(),
                        Padding(
                          padding: const EdgeInsets.fromLTRB(Space.x4, 0, Space.x2, Space.x3),
                          child: Row(
                            children: [
                              Expanded(child: _searchField(context)),
                              AnimatedSwitcher(
                                duration: Motion.quick,
                                child: _inSearch
                                    ? TextButton(
                                        key: const ValueKey('cancel'),
                                        onPressed: _cancelSearch,
                                        child: Text('Cancel', style: t.link),
                                      )
                                    : const SizedBox(key: ValueKey('none'), width: Space.x2),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _searchField(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    return SizedBox(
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
          fillColor: c.surface.withValues(alpha: 0.9),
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
    );
  }

  Widget _gridView(BuildContext context, double contentTop) {
    final c = context.naro;
    final bottom = MediaQuery.paddingOf(context).bottom;
    return RefreshIndicator(
      color: c.textPrimary,
      backgroundColor: c.background,
      edgeOffset: contentTop,
      onRefresh: _grid.refresh,
      child: ListenableBuilder(
        listenable: _grid,
        builder: (context, _) {
          final items = _grid.items;
          return CustomScrollView(
            controller: _scroll,
            physics: const AlwaysScrollableScrollPhysics(),
            slivers: [
              SliverToBoxAdapter(child: SizedBox(height: contentTop)),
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
              SliverToBoxAdapter(child: SizedBox(height: bottom)),
            ],
          );
        },
      ),
    );
  }

  Widget _results(BuildContext context, double contentTop) {
    final t = NaroText.of(context);
    final c = context.naro;
    final padding = EdgeInsets.only(top: contentTop + Space.x2, bottom: MediaQuery.paddingOf(context).bottom + Space.x8);
    if (_query.isEmpty) {
      final recent = ref.watch(recentSearchesProvider);
      return ListView(
        padding: padding,
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        children: [
          if (recent.isNotEmpty) ...[
            Padding(
              padding: const EdgeInsets.fromLTRB(Space.page, Space.x2, Space.x2, Space.x1),
              child: Row(
                children: [
                  Expanded(child: Text('Recent', style: t.bodyStrong)),
                  TextButton(
                    onPressed: () => ref.read(recentSearchesProvider.notifier).clear(),
                    child: Text('Clear all', style: t.link.copyWith(color: c.textSecondary)),
                  ),
                ],
              ),
            ),
            for (final item in recent)
              item.person != null
                  ? PersonRow(
                      profile: item.person!,
                      onTap: () => _openPerson(item.person!),
                      trailing: IconTap(
                        glyph: NaroGlyph.close,
                        label: 'Remove from recent',
                        size: 16,
                        color: c.textMuted,
                        onTap: () => ref.read(recentSearchesProvider.notifier).remove(item),
                      ),
                    )
                  : _TagRow(
                      tag: item.tag!,
                      onTap: () => _openTag(item.tag!),
                      trailing: IconTap(
                        glyph: NaroGlyph.close,
                        label: 'Remove from recent',
                        size: 16,
                        color: c.textMuted,
                        onTap: () => ref.read(recentSearchesProvider.notifier).remove(item),
                      ),
                    ),
          ],
          if (_suggested.isNotEmpty) ...[
            Padding(
              padding: const EdgeInsets.fromLTRB(Space.page, Space.x4, Space.page, Space.x2),
              child: Text('Suggested for you', style: t.bodyStrong),
            ),
            for (final card in _suggested) PersonRow(profile: card, onTap: () => _openPerson(card)),
          ],
        ],
      );
    }
    final nothing = !_searching && _searchError == null && _people.isEmpty && _tags.isEmpty;
    return ListView(
      padding: padding,
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      children: [
        if (_searching && _people.isEmpty && _tags.isEmpty)
          const Padding(
            padding: EdgeInsets.all(Space.x8),
            child: Center(child: SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))),
          ),
        if (_searchError != null)
          EmptyState(title: "Couldn't search", message: _searchError!, actionLabel: 'Try again', onAction: () => _runSearch(_query)),
        if (nothing) EmptyState(title: 'No results', message: 'Nothing matches "$_query"'),
        for (final tag in _tags) _TagRow(tag: tag.tag, count: tag.count, onTap: () => _openTag(tag.tag)),
        for (final card in _people) PersonRow(profile: card, onTap: () => _openPerson(card)),
      ],
    );
  }
}

class _TagRow extends StatelessWidget {
  const _TagRow({required this.tag, required this.onTap, this.count, this.trailing});

  final String tag;
  final int? count;
  final VoidCallback onTap;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    final n = count;
    return InkWell(
      onTap: onTap,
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
              child: Text('#', style: t.serifHeading),
            ),
            const SizedBox(width: Space.x3),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('#$tag', style: t.bodyStrong),
                  if (n != null) Text(plural(n, 'post', 'posts'), style: t.caption),
                ],
              ),
            ),
            if (trailing != null) trailing!,
          ],
        ),
      ),
    );
  }
}
