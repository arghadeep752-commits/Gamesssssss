import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/auth_scaffold.dart';
import '../social/application/post_pager.dart';
import '../social/data/social_repository.dart';
import 'nano_feed.dart';

/// The Nano tab: short vertical videos from everyone you can see.
class NanoScreen extends ConsumerStatefulWidget {
  const NanoScreen({super.key});

  @override
  ConsumerState<NanoScreen> createState() => _NanoScreenState();
}

class _NanoScreenState extends ConsumerState<NanoScreen> {
  late final PostPager _pager = PostPager((before) => ref.read(socialRepositoryProvider).nanoFeed(before: before));

  @override
  void initState() {
    super.initState();
    _pager.refresh();
  }

  @override
  void dispose() {
    _pager.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    ref.listen(contentVersionProvider, (_, _) => _pager.refresh());
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: naroSystemBars(Brightness.dark),
      child: Scaffold(
        backgroundColor: Colors.black,
        body: NanoFeed(
          pager: _pager,
          onRefresh: _pager.refresh,
          leading: Padding(
            padding: const EdgeInsets.only(left: Space.page),
            child: Text('Nano', style: t.serifHeading.copyWith(color: Colors.white, shadows: const [Shadow(color: Color(0x66000000), blurRadius: 8)])),
          ),
          empty: NanoEmpty(
            title: 'No Nanos yet',
            message: 'Short vertical videos from people you can see show up here. Be the first to post one.',
            action: 'Make a Nano',
            onAction: () => context.push('/create/nano'),
          ),
        ),
      ),
    );
  }
}
