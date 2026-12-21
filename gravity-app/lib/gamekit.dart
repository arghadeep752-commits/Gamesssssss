// The Game Kit panel: ready-made objects for making games without code. Tap one to add it to the scene,
// or long-press and drag it into the Scene view or the Hierarchy.
import 'package:flutter/material.dart';
import 'core.dart';
import 'theme.dart';

class KitItem {
  KitItem(this.id, this.name, this.cat, this.desc);
  final String id, name, cat, desc;
  static KitItem from(dynamic j) { final m = Map<String, dynamic>.from(j as Map); return KitItem('${m['id']}', '${m['name']}', '${m['cat']}', '${m['desc'] ?? ''}'); }
}

const _cats = ['All', 'Characters', 'Pickups', 'Level', 'Hazards', 'Game', 'UI', 'Effects'];
const _catColor = {
  'Characters': Color(0xFF4F8EF7), 'Pickups': Color(0xFFF2B33D), 'Level': Color(0xFF59B36B), 'Hazards': Color(0xFFE0533F),
  'Game': Color(0xFFA06CF0), 'UI': Color(0xFF3CB8C9), 'Effects': Color(0xFFF07C3A),
};

IconData kitIcon(KitItem i) {
  final n = i.name.toLowerCase();
  if (n.contains('spawner')) return Icons.blur_on;
  if (n.contains('turret')) return Icons.adjust;
  if (n.contains('enemy')) return Icons.smart_toy_outlined;
  if (n.contains('first person')) return Icons.visibility_outlined;
  if (n.contains('side scroller')) return Icons.directions_walk;
  if (n.contains('top down')) return Icons.my_location;
  if (n.contains('shooter')) return Icons.gps_fixed;
  if (n.contains('player')) return Icons.directions_run;
  if (n.contains('coin')) return Icons.monetization_on_outlined;
  if (n.contains('gem')) return Icons.diamond_outlined;
  if (n.contains('health')) return Icons.favorite_border;
  if (n.contains('ammo')) return Icons.inventory_2_outlined;
  if (n == 'key') return Icons.vpn_key_outlined;
  if (n.contains('ground')) return Icons.landscape_outlined;
  if (n.contains('moving')) return Icons.swap_horiz;
  if (n.contains('elevator')) return Icons.swap_vert;
  if (n.contains('platform')) return Icons.view_agenda_outlined;
  if (n.contains('wall')) return Icons.border_all;
  if (n.contains('ramp')) return Icons.trending_up;
  if (n.contains('barrel')) return Icons.local_fire_department_outlined;
  if (n.contains('crate')) return Icons.inbox_outlined;
  if (n.contains('locked')) return Icons.lock_outline;
  if (n.contains('door')) return Icons.meeting_room_outlined;
  if (n.contains('jump')) return Icons.arrow_upward;
  if (n.contains('checkpoint')) return Icons.flag_outlined;
  if (n.contains('finish')) return Icons.sports_score;
  if (n.contains('spinner')) return Icons.rotate_right;
  if (n.contains('spikes')) return Icons.change_history;
  if (n.contains('lava')) return Icons.whatshot;
  if (n.contains('rules')) return Icons.rule;
  if (n.contains('logic')) return Icons.account_tree_outlined;
  if (n.contains('hud')) return Icons.dashboard_outlined;
  if (n.contains('win')) return Icons.emoji_events_outlined;
  if (n.contains('menu')) return Icons.menu;
  if (n.contains('explosion')) return Icons.flare;
  if (n.contains('sparkle')) return Icons.auto_awesome;
  return Icons.bolt;
}

class GameKitPanel extends StatefulWidget {
  const GameKitPanel({super.key});
  @override
  State<GameKitPanel> createState() => _GameKitPanelState();
}

class _GameKitPanelState extends State<GameKitPanel> {
  List<KitItem> items = const [];
  String cat = 'All';
  String? hint;
  bool loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final r = await Core.I.call('kitList');
    if (!mounted) return;
    setState(() { items = r is List ? r.map(KitItem.from).toList() : const []; loading = false; });
  }

  Future<void> _add(KitItem i) async {
    setState(() => hint = 'Adding ${i.name}...');
    await Core.I.call('kitPlace', {'id': i.id});
    if (mounted) setState(() => hint = '${i.name} added. Drag it with the Move tool, change it in the Inspector.');
  }

  Widget tile(KitItem i) {
    final c = _catColor[i.cat] ?? G.accent;
    final body = Container(
      width: 92,
      height: 92,
      decoration: BoxDecoration(color: const Color(0xFF2B2B2B), borderRadius: BorderRadius.circular(6), border: Border.all(color: G.border)),
      child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
        Container(
          width: 40, height: 40,
          decoration: BoxDecoration(color: c.withValues(alpha: 0.18), shape: BoxShape.circle, border: Border.all(color: c.withValues(alpha: 0.7))),
          child: Icon(kitIcon(i), size: 22, color: c),
        ),
        const SizedBox(height: 6),
        Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: Text(i.name, maxLines: 2, textAlign: TextAlign.center, overflow: TextOverflow.ellipsis, style: G.t(size: 10.5, color: G.textHi))),
      ]),
    );
    return Tooltip(
      message: i.desc,
      waitDuration: const Duration(milliseconds: 600),
      child: LongPressDraggable<DragPayload>(
        data: DragPayload.kit(i.id, i.name),
        feedback: Material(color: Colors.transparent, child: Opacity(opacity: 0.85, child: body)),
        childWhenDragging: Opacity(opacity: 0.4, child: body),
        child: InkWell(onTap: () => _add(i), onLongPress: null, borderRadius: BorderRadius.circular(6), child: body),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final shown = items.where((i) => cat == 'All' || i.cat == cat).toList();
    return Container(
      color: G.panel,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        SizedBox(
          height: 34,
          child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.fromLTRB(6, 5, 6, 3), children: [
            for (final c in _cats)
              Padding(
                padding: const EdgeInsets.only(right: 4),
                child: InkWell(
                  onTap: () => setState(() => cat = c),
                  borderRadius: BorderRadius.circular(12),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: cat == c ? G.sel : const Color(0xFF2F2F2F), borderRadius: BorderRadius.circular(12), border: Border.all(color: cat == c ? G.accentHi : G.border)),
                    child: Text(c, style: G.t(size: 11.5, color: cat == c ? G.textHi : G.text)),
                  ),
                ),
              ),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(8, 2, 8, 4),
          child: Text(hint ?? 'No code needed: tap to add, or long-press and drag into the Scene. Then press Play.', maxLines: 1, overflow: TextOverflow.ellipsis, style: G.t(size: 11, color: G.textDim)),
        ),
        Expanded(
          child: loading
              ? const Center(child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)))
              : SingleChildScrollView(
                  padding: const EdgeInsets.fromLTRB(8, 2, 8, 16),
                  child: Wrap(spacing: 6, runSpacing: 6, children: [for (final i in shown) tile(i)]),
                ),
        ),
      ]),
    );
  }
}
