import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/auth_scaffold.dart';
import '../../ui/glass.dart';
import '../../ui/naro_icon.dart';
import '../../ui/social_widgets.dart';

class PhotoViewerArgs {
  const PhotoViewerArgs({required this.urls, this.index = 0, this.altText = ''});

  final List<String> urls;
  final int index;
  final String altText;
}

/// Photos full screen on black: pinch or double-tap to zoom, swipe between
/// them, swipe down to close.
class PhotoViewerScreen extends StatefulWidget {
  const PhotoViewerScreen({super.key, required this.args});

  final PhotoViewerArgs args;

  @override
  State<PhotoViewerScreen> createState() => _PhotoViewerScreenState();
}

class _PhotoViewerScreenState extends State<PhotoViewerScreen> {
  late final PageController _pages = PageController(initialPage: widget.args.index);
  late int _index = widget.args.index;
  late final List<TransformationController> _zoom = [
    for (var i = 0; i < widget.args.urls.length; i++) TransformationController(),
  ];
  bool _zoomed = false;
  double _drag = 0;
  Offset _tap = Offset.zero;

  @override
  void initState() {
    super.initState();
    for (final controller in _zoom) {
      controller.addListener(_onZoom);
    }
  }

  @override
  void dispose() {
    for (final controller in _zoom) {
      controller.dispose();
    }
    _pages.dispose();
    super.dispose();
  }

  void _onZoom() {
    final zoomed = _zoom[_index].value.getMaxScaleOnAxis() > 1.01;
    if (zoomed != _zoomed) setState(() => _zoomed = zoomed);
  }

  void _toggleZoom() {
    final controller = _zoom[_index];
    if (_zoomed) {
      controller.value = Matrix4.identity();
    } else {
      const scale = 2.5;
      final dx = -_tap.dx * (scale - 1);
      final dy = -_tap.dy * (scale - 1);
      controller.value = Matrix4.translationValues(dx, dy, 0)..multiply(Matrix4.diagonal3Values(scale, scale, 1));
    }
  }

  void _close() {
    if (context.canPop()) context.pop();
  }

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    final urls = widget.args.urls;
    final fade = (1 - _drag / 400).clamp(0.3, 1.0);
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: naroSystemBars(Brightness.dark),
      child: Scaffold(
        backgroundColor: Colors.black.withValues(alpha: fade),
        body: Stack(
          fit: StackFit.expand,
          children: [
            GestureDetector(
              onVerticalDragUpdate: _zoomed ? null : (d) => setState(() => _drag = (_drag + d.delta.dy).clamp(0.0, 600.0)),
              onVerticalDragEnd: _zoomed
                  ? null
                  : (d) {
                      if (_drag > 140 || (d.primaryVelocity ?? 0) > 800) {
                        _close();
                      } else {
                        setState(() => _drag = 0);
                      }
                    },
              child: Transform.translate(
                offset: Offset(0, _drag),
                child: PageView.builder(
                  controller: _pages,
                  physics: _zoomed ? const NeverScrollableScrollPhysics() : const PageScrollPhysics(),
                  itemCount: urls.length,
                  onPageChanged: (index) {
                    _zoom[_index].value = Matrix4.identity();
                    setState(() {
                      _index = index;
                      _zoomed = false;
                    });
                  },
                  itemBuilder: (context, index) => GestureDetector(
                    onDoubleTapDown: (details) => _tap = details.localPosition,
                    onDoubleTap: _toggleZoom,
                    child: InteractiveViewer(
                      transformationController: _zoom[index],
                      minScale: 1,
                      maxScale: 4,
                      child: Center(
                        child: NetPhoto(
                          url: urls[index],
                          fit: BoxFit.contain,
                          semanticLabel: widget.args.altText.isNotEmpty ? widget.args.altText : 'Photo ${index + 1} of ${urls.length}',
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
            Positioned(
              top: MediaQuery.paddingOf(context).top + Space.x2,
              left: Space.x3,
              right: Space.x3,
              child: Opacity(
                opacity: fade,
                child: Row(
                  children: [
                    DarkGlass(
                      borderRadius: BorderRadius.circular(22),
                      child: IconTap(glyph: NaroGlyph.close, label: 'Close', color: Colors.white, size: 20, onTap: _close),
                    ),
                    const Spacer(),
                    if (urls.length > 1)
                      DarkGlass(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: Space.x3, vertical: Space.x2),
                          child: Text('${_index + 1} of ${urls.length}', style: t.meta.copyWith(color: Colors.white)),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
