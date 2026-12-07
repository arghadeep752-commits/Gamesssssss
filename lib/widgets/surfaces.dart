import 'package:flutter/widgets.dart';

import '../core/tokens.dart';

/// The page: blush cream with a small tone shift from top to bottom.
class PageBackground extends StatelessWidget {
  const PageBackground({super.key});

  @override
  Widget build(BuildContext context) {
    return const DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Palette.pageTop, Palette.page, Palette.pageBottom],
          stops: [0.0, 0.5, 1.0],
        ),
      ),
      child: SizedBox.expand(),
    );
  }
}

/// A hairline rule.
class Hairline extends StatelessWidget {
  const Hairline({super.key, this.indent = 0});

  final double indent;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(left: indent),
      child: const SizedBox(
        height: 1,
        width: double.infinity,
        child: ColoredBox(color: Palette.hairline),
      ),
    );
  }
}
