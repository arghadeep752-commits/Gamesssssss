import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

import '../native.dart';
import '../pc_controller.dart';
import '../settings.dart';

/// Full-screen desktop. The page (assets/desktop/desktop.html, built from
/// system/rootfs/opt/novnc-cloudpc) draws the PC screen and its own touch
/// controls; this widget hosts it and bridges clipboard and app actions.
class DesktopPage extends StatefulWidget {
  const DesktopPage({super.key, required this.pc, required this.settings});

  final PcController pc;
  final AppSettings settings;

  @override
  State<DesktopPage> createState() => _DesktopPageState();
}

class _DesktopPageState extends State<DesktopPage> {
  late final WebViewController _web;
  double _sentInset = -1;
  bool _leaving = false;
  bool _stoppedDialog = false;
  StreamSubscription<String>? _notices;

  @override
  void initState() {
    super.initState();
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
    SystemChrome.setPreferredOrientations([DeviceOrientation.landscapeLeft, DeviceOrientation.landscapeRight]);
    if (widget.settings.keepScreenOn) Native.keepScreenOn(true);
    widget.pc.addListener(_onPcChange);
    _notices = widget.pc.notices.listen((text) {
      debugPrint('CPC: desktop notice shown');
      _js('cpc.toast(${jsonEncode(text)}, 9000, "warn")');
    });

    _web = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(Colors.black)
      ..addJavaScriptChannel('CloudPC', onMessageReceived: (m) => _onMessage(m.message))
      ..setNavigationDelegate(NavigationDelegate(
        onPageFinished: (url) => debugPrint('CPC: desktop page loaded'),
        onWebResourceError: (e) => debugPrint('CPC: web error ${e.errorCode} ${e.description}'),
      ));
    final platform = _web.platform;
    if (platform is AndroidWebViewController) {
      AndroidWebViewController.enableDebugging(kDebugMode);
      platform.setMediaPlaybackRequiresUserGesture(false);
      platform.setTextZoom(100);
    }
    _load();
  }

  Future<void> _load() async {
    final res = widget.pc.resolution;
    final config = <String, Object?>{
      'password': widget.settings.vncPassword,
      'width': res?.width ?? 0,
      'height': res?.height ?? 0,
      'quality': widget.settings.quality,
    };
    String? html;
    try {
      html = await rootBundle.loadString('assets/desktop/desktop.html');
    } catch (_) {
      html = null;
    }
    if (html != null && html.contains('<!--CPC_CONFIG-->')) {
      final json = jsonEncode(config).replaceAll('</', '<\\/');
      html = html.replaceFirst('<!--CPC_CONFIG-->', '<script>window.CPC_CONFIG = $json;</script>');
      await _web.loadHtmlString(html, baseUrl: 'http://127.0.0.1:6080/');
    } else {
      final fragment = Uri(queryParameters: {
        'password': widget.settings.vncPassword,
        'w': '${res?.width ?? 0}',
        'h': '${res?.height ?? 0}',
        'quality': '${widget.settings.quality}',
      }).query;
      await _web.loadRequest(Uri.parse('http://127.0.0.1:6080/cloudpc.html#$fragment'));
    }
  }

  @override
  void dispose() {
    widget.pc.removeListener(_onPcChange);
    _notices?.cancel();
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    SystemChrome.setPreferredOrientations(DeviceOrientation.values);
    Native.keepScreenOn(false);
    super.dispose();
  }

  void _js(String code) {
    _web.runJavaScript('try { $code } catch (e) {}').catchError((Object _) {});
  }

  void _onMessage(String raw) {
    Map<String, dynamic> m;
    try {
      m = jsonDecode(raw) as Map<String, dynamic>;
    } catch (_) {
      return;
    }
    switch (m['type']) {
      case 'ready':
        debugPrint('CPC: page ready');
        break;
      case 'status':
        debugPrint('CPC: page status ${m['state']}');
        break;
      case 'size':
        debugPrint('CPC: desktop size ${m['w']}x${m['h']}');
        break;
      case 'clipboard':
        final text = m['text'] as String? ?? '';
        if (text.isNotEmpty) {
          Clipboard.setData(ClipboardData(text: text));
          _js('cpc.toast("Copied to your phone")');
        }
        break;
      case 'resolution':
        final preset = presetForWidth((m['w'] as num).toInt());
        if (preset != null) widget.settings.sizePreset = preset;
        break;
      case 'quality':
        widget.settings.quality = (m['q'] as num).toInt();
        break;
      case 'action':
        switch (m['action']) {
          case 'home':
            _leave();
            break;
          case 'shutdown':
            _leave();
            widget.pc.stop();
            break;
          case 'paste':
            _paste();
            break;
        }
        break;
      case 'error':
      case 'warn':
        debugPrint('CPC: page ${m['type']}: ${m['detail']}');
        break;
    }
  }

  Future<void> _paste() async {
    final data = await Clipboard.getData(Clipboard.kTextPlain);
    final text = data?.text ?? '';
    if (text.isEmpty) {
      _js('cpc.toast("Your phone clipboard is empty")');
      return;
    }
    _js('cpc.pasteText(${jsonEncode(text)})');
  }

  void _leave() {
    if (_leaving || !mounted) return;
    _leaving = true;
    Navigator.of(context).pop();
  }

  void _onPcChange() {
    final pc = widget.pc;
    if (_leaving || _stoppedDialog || !mounted) return;
    if (pc.phase == PcPhase.error || pc.phase == PcPhase.idle) {
      _stoppedDialog = true;
      showDialog<void>(
        context: context,
        barrierDismissible: false,
        builder: (c) => AlertDialog(
          title: const Text('Your PC stopped'),
          content: Text(pc.error ?? 'The PC was shut down.'),
          actions: [
            FilledButton(
              onPressed: () {
                Navigator.pop(c);
                _leave();
              },
              child: const Text('OK'),
            ),
          ],
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final inset = MediaQuery.viewInsetsOf(context).bottom;
    if (inset != _sentInset) {
      _sentInset = inset;
      WidgetsBinding.instance.addPostFrameCallback((_) => _js('cpc.setKeyboardInset(${inset.toStringAsFixed(1)})'));
    }

    final Widget view = _web.platform is AndroidWebViewController
        ? WebViewWidget.fromPlatformCreationParams(
            params: AndroidWebViewWidgetCreationParams(
              controller: _web.platform,
              displayWithHybridComposition: true,
              gestureRecognizers: {Factory<OneSequenceGestureRecognizer>(() => EagerGestureRecognizer())},
            ),
          )
        : WebViewWidget(
            controller: _web,
            gestureRecognizers: {Factory<OneSequenceGestureRecognizer>(() => EagerGestureRecognizer())},
          );

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _js('cpc.handleBack()');
      },
      child: Scaffold(
        backgroundColor: Colors.black,
        resizeToAvoidBottomInset: false,
        body: view,
      ),
    );
  }
}
