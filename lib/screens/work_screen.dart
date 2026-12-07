import 'package:flutter/material.dart';

import '../core/tokens.dart';
import '../core/type.dart';
import '../core/util.dart';
import '../data/profile.dart';
import '../data/projects.dart';
import '../marbles/marble_world.dart';
import '../widgets/buttons.dart';
import '../widgets/contact_rows.dart';
import '../widgets/lens_route.dart';
import '../widgets/line_icons.dart';
import '../widgets/surfaces.dart';
import '../widgets/tilt.dart';
import 'contact_sheet.dart';
import 'project_screen.dart';

/// Selected work: a 3D card carousel of the projects, an index of all of
/// them, and a short about, tools and contact.
class WorkScreen extends StatefulWidget {
  const WorkScreen({super.key});

  @override
  State<WorkScreen> createState() => _WorkScreenState();
}

class _WorkScreenState extends State<WorkScreen> {
  Kind? _filter;
  PageController _pager = PageController(viewportFraction: 0.78);

  /// Marbles fly from a card into its page only when the card was tapped.
  bool _cardHeroes = true;

  List<Project> get _items => _filter == null ? projects : projects.where((p) => p.kind == _filter).toList();

  @override
  void dispose() {
    _pager.dispose();
    super.dispose();
  }

  void _setFilter(Kind? kind) {
    if (kind == _filter) return;
    final old = _pager;
    setState(() {
      _filter = kind;
      _pager = PageController(viewportFraction: 0.78);
    });
    WidgetsBinding.instance.addPostFrameCallback((_) => old.dispose());
  }

  void _open(Project p, Offset origin, double radius, {required bool fromCard}) {
    if (_cardHeroes != fromCard) setState(() => _cardHeroes = fromCard);
    Navigator.of(context).push(
      LensRoute<void>(origin: origin, startRadius: radius, builder: (_) => ProjectScreen(project: p)),
    );
  }

  /// Centre of the widget behind [context], in screen coordinates.
  Offset _centerOf(BuildContext context) {
    final box = context.findRenderObject();
    if (box is RenderBox && box.hasSize) return box.localToGlobal(box.size.center(Offset.zero));
    return MediaQuery.sizeOf(this.context).center(Offset.zero);
  }

  @override
  Widget build(BuildContext context) {
    final pad = MediaQuery.paddingOf(context);
    final items = _items;
    return Material(
      type: MaterialType.transparency,
      child: Stack(
        children: [
          const PageBackground(),
          CustomScrollView(
            physics: const BouncingScrollPhysics(parent: AlwaysScrollableScrollPhysics()),
            slivers: [
              SliverToBoxAdapter(child: SizedBox(height: pad.top + 4)),
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: Row(
                    children: [
                      IconAction(icon: LineIcon.arrowLeft, label: 'Back', onTap: () => Navigator.of(context).maybePop()),
                      const Spacer(),
                      TextAction(label: 'Contact', onTap: () => showContactSheet(context)),
                    ],
                  ),
                ),
              ),
              SliverToBoxAdapter(child: _Header(count: projects.length)),
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(Space.edge, 24, Space.edge, 8),
                  child: _Segmented(value: _filter, onChanged: _setFilter),
                ),
              ),
              SliverToBoxAdapter(
                child: SizedBox(
                  height: 452,
                  child: HeroMode(
                    enabled: _cardHeroes,
                    child: PageView.builder(
                    key: ValueKey(_filter),
                    controller: _pager,
                    itemCount: items.length,
                    physics: const BouncingScrollPhysics(),
                    itemBuilder: (context, i) => _CoverCard(
                      project: items[i],
                      index: i,
                      controller: _pager,
                      onOpen: (ctx) => _open(items[i], _centerOf(ctx), 64, fromCard: true),
                    ),
                  ),
                  ),
                ),
              ),
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(Space.edge, 4, Space.edge, 0),
                  child: _Counter(controller: _pager, total: items.length),
                ),
              ),
              const SliverToBoxAdapter(child: _SectionTitle('Index')),
              SliverPadding(
                padding: const EdgeInsets.symmetric(horizontal: Space.edge),
                sliver: SliverList.builder(
                  itemCount: items.length,
                  itemBuilder: (context, i) => _IndexRow(
                    project: items[i],
                    last: i == items.length - 1,
                    onOpen: (ctx) => _open(items[i], _centerOf(ctx), 18, fromCard: false),
                  ),
                ),
              ),
              const SliverToBoxAdapter(child: _About()),
              const SliverToBoxAdapter(child: _Tools()),
              const SliverToBoxAdapter(child: _SectionTitle('Contact')),
              const SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.symmetric(horizontal: Space.edge),
                  child: ContactRows(),
                ),
              ),
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(Space.edge, 48, Space.edge, pad.bottom + 32),
                  child: Text('${Profile.fullName} · ${DateTime.now().year}', style: TextStyles.meta),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.count});

  final int count;

  @override
  Widget build(BuildContext context) {
    final games = countOf(Kind.game);
    final apps = countOf(Kind.app);
    final films = countOf(Kind.film);
    return Padding(
      padding: const EdgeInsets.fromLTRB(Space.edge, 20, Space.edge, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(Profile.fullName, style: TextStyles.label.copyWith(color: Palette.text2)),
          const SizedBox(height: 8),
          const Text('Selected work', style: TextStyles.pageTitle),
          const SizedBox(height: 12),
          const Text(
            'Android games and apps from 2026. Most of them compile in GitHub Actions and ship as APKs on GitHub Releases.',
            style: TextStyles.body,
          ),
          const SizedBox(height: 12),
          Text('$count projects · $games games · $apps apps · $films film', style: TextStyles.meta),
        ],
      ),
    );
  }
}

class _Segmented extends StatelessWidget {
  const _Segmented({required this.value, required this.onChanged});

  final Kind? value;
  final ValueChanged<Kind?> onChanged;

  @override
  Widget build(BuildContext context) {
    final options = <(Kind?, String, int)>[
      (null, 'All', projects.length),
      (Kind.game, Kind.game.plural, countOf(Kind.game)),
      (Kind.app, Kind.app.plural, countOf(Kind.app)),
      (Kind.film, Kind.film.plural, countOf(Kind.film)),
    ];
    return Container(
      height: 44,
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: Palette.raised.withValues(alpha: 0.55),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Palette.hairline),
      ),
      child: Row(
        children: [
          for (final (kind, label, count) in options)
            Expanded(
              child: Pressable(
                onTap: () => onChanged(kind),
                label: label,
                scale: 0.97,
                child: AnimatedContainer(
                  duration: Motion.menu,
                  curve: Motion.ease,
                  decoration: BoxDecoration(
                    color: kind == value ? Palette.card : const Color(0x00FFFFFF),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: kind == value ? Palette.hairline : const Color(0x00000000)),
                    boxShadow: kind == value
                        ? const [BoxShadow(color: Color(0x122B1A12), blurRadius: 6, offset: Offset(0, 2))]
                        : const [],
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(
                        label,
                        style: TextStyles.label.copyWith(color: kind == value ? Palette.text : Palette.text2),
                      ),
                      const SizedBox(width: 6),
                      Text('$count', style: TextStyles.meta),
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

class _CoverCard extends StatelessWidget {
  const _CoverCard({required this.project, required this.index, required this.controller, required this.onOpen});

  final Project project;
  final int index;
  final PageController controller;
  final void Function(BuildContext context) onOpen;

  @override
  Widget build(BuildContext context) {
    final face = Padding(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 14),
      child: Builder(
        builder: (context) => GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () => onOpen(context),
          child: Tilt(builder: (context, tilt) => RepaintBoundary(child: _CardFace(project: project, tilt: tilt))),
        ),
      ),
    );
    return AnimatedBuilder(
      animation: controller,
      child: face,
      builder: (context, child) {
        var page = controller.initialPage.toDouble();
        if (controller.hasClients && controller.position.hasContentDimensions) {
          page = controller.page ?? page;
        }
        final delta = clampD(index - page, -1.5, 1.5);
        final m = Matrix4.identity()..setEntry(3, 2, 0.0012);
        m.multiply(Matrix4.rotationY(-delta * 0.42));
        final scale = 1.0 - clampD(delta.abs(), 0, 1) * 0.10;
        return Transform(
          alignment: Alignment.center,
          transform: m,
          child: Transform.scale(scale: scale, child: child),
        );
      },
    );
  }
}

class _CardFace extends StatelessWidget {
  const _CardFace({required this.project, required this.tilt});

  final Project project;
  final Offset tilt;

  @override
  Widget build(BuildContext context) {
    final p = project;
    return Container(
      decoration: BoxDecoration(
        color: Palette.card,
        borderRadius: BorderRadius.circular(Radii.panel),
        border: Border.all(color: Palette.hairline),
        boxShadow: const [BoxShadow(color: Color(0x162B1A12), blurRadius: 28, offset: Offset(0, 12))],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            child: Container(
              margin: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: Palette.well,
                borderRadius: BorderRadius.circular(Radii.card - 4),
              ),
              child: Center(
                child: SizedBox.square(
                  dimension: 136,
                  child: Hero(
                    tag: 'marble-${p.id}',
                    child: CustomPaint(
                      painter: MarblePainter(
                        project: p,
                        light: Offset(-0.38 - tilt.dx * 0.28, -0.48 - tilt.dy * 0.28),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('${p.kind.label} · ${p.year}', style: TextStyles.meta),
                const SizedBox(height: 6),
                Text(p.title, style: TextStyles.cardTitle, maxLines: 1, overflow: TextOverflow.ellipsis),
                const SizedBox(height: 8),
                SizedBox(
                  height: 44,
                  child: Text(p.summary, style: TextStyles.body, maxLines: 2, overflow: TextOverflow.ellipsis),
                ),
                const SizedBox(height: 12),
                Text(
                  p.stack.join(' · '),
                  style: TextStyles.caption.copyWith(color: Palette.text3),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Counter extends StatelessWidget {
  const _Counter({required this.controller, required this.total});

  final PageController controller;
  final int total;

  @override
  Widget build(BuildContext context) {
    String two(int n) => n.toString().padLeft(2, '0');
    return AnimatedBuilder(
      animation: controller,
      builder: (context, _) {
        var page = 0;
        if (controller.hasClients && controller.position.hasContentDimensions) {
          page = (controller.page ?? 0).round();
        }
        final current = total == 0 ? 0 : clampI(page + 1, 1, total);
        return Row(
          children: [
            Text('${two(current)} / ${two(total)}', style: TextStyles.meta),
            const Spacer(),
            const Text('Swipe for more', style: TextStyles.meta),
          ],
        );
      },
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.text);

  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(Space.edge, 48, Space.edge, 8),
      child: Text(text, style: TextStyles.sectionTitle),
    );
  }
}

class _IndexRow extends StatelessWidget {
  const _IndexRow({required this.project, required this.last, required this.onOpen});

  final Project project;
  final bool last;
  final void Function(BuildContext context) onOpen;

  @override
  Widget build(BuildContext context) {
    final p = project;
    return Builder(
      builder: (context) => Pressable(
        onTap: () => onOpen(context),
        label: p.title,
        scale: 0.99,
        child: Column(
          children: [
            SizedBox(
              height: 64,
              child: Row(
                children: [
                  SizedBox.square(
                    dimension: 36,
                    child: CustomPaint(painter: MarblePainter(project: p, shadow: false)),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(p.title, style: TextStyles.bodyStrong, maxLines: 1, overflow: TextOverflow.ellipsis),
                        Text(p.summary, style: TextStyles.caption, maxLines: 1, overflow: TextOverflow.ellipsis),
                      ],
                    ),
                  ),
                  const SizedBox(width: 12),
                  Text(p.kind.label, style: TextStyles.meta),
                  const SizedBox(width: 6),
                  const LineIconView(LineIcon.chevronRight, size: 16, color: Palette.text3),
                ],
              ),
            ),
            if (!last) const Hairline(indent: 50),
          ],
        ),
      ),
    );
  }
}

class _About extends StatelessWidget {
  const _About();

  @override
  Widget build(BuildContext context) {
    return const Padding(
      padding: EdgeInsets.fromLTRB(Space.edge, 48, Space.edge, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('About', style: TextStyles.sectionTitle),
          SizedBox(height: 12),
          Text(Profile.bio, style: TextStyles.lead),
          SizedBox(height: 16),
          Text(Profile.process, style: TextStyles.body),
        ],
      ),
    );
  }
}

class _Tools extends StatelessWidget {
  const _Tools();

  @override
  Widget build(BuildContext context) {
    final used = [for (final t in tools) (t, usesOf(t))].where((e) => e.$2 > 0).toList()
      ..sort((a, b) => b.$2.compareTo(a.$2));
    return Padding(
      padding: const EdgeInsets.fromLTRB(Space.edge, 48, Space.edge, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Text('Tools', style: TextStyles.sectionTitle),
          const SizedBox(height: 8),
          for (var i = 0; i < used.length; i++) ...[
            SizedBox(
              height: 48,
              child: Row(
                children: [
                  Expanded(child: Text(used[i].$1, style: TextStyles.bodyStrong)),
                  Text('${used[i].$2} ${used[i].$2 == 1 ? 'project' : 'projects'}', style: TextStyles.meta),
                ],
              ),
            ),
            if (i < used.length - 1) const Hairline(),
          ],
        ],
      ),
    );
  }
}
