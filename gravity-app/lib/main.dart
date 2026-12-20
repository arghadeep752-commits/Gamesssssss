import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'core.dart';
import 'editor_screen.dart';
import 'hub.dart';
import 'native.dart';
import 'theme.dart';
import 'widgets.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  Native.init();
  // The editor is a landscape app, like a desktop editor on a small screen.
  await SystemChrome.setPreferredOrientations([DeviceOrientation.landscapeLeft, DeviceOrientation.landscapeRight]);
  await SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
  runApp(const GravityApp());
}

class GravityApp extends StatelessWidget {
  const GravityApp({super.key});
  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Gravity Game Maker',
      debugShowCheckedModeBanner: false,
      theme: G.theme(),
      darkTheme: G.theme(),
      themeMode: ThemeMode.dark,
      navigatorKey: navKey,
      scaffoldMessengerKey: messengerKey,
      builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(textScaler: TextScaler.noScaling), child: child!),
      home: const Shell(),
    );
  }
}

/// Boot splash, Hub and editor. The editor (with the engine WebView) is created once and stays
/// mounted; the Hub covers it while no project is open.
class Shell extends StatefulWidget {
  const Shell({super.key});
  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  final editorKey = GlobalKey<EditorScreenState>();
  OpenRequest? request;
  bool booted = false;
  String? error;

  StreamSubscription<Map<String, dynamic>>? sub;

  @override
  void initState() {
    super.initState();
    sub = Core.I.events.stream.listen((m) {
      if (m['t'] == 'cmd' && m['cmd'] == 'openProject' && request == null && booted) {
        setState(() => request = OpenRequest('${m['name']}', template: m['template'] as String?, orientation: m['orientation'] as String?));
      }
    });
    start();
  }

  @override
  void dispose() {
    sub?.cancel();
    super.dispose();
  }

  Future<void> start() async {
    try {
      await Core.I.start();
      if (mounted) setState(() {});
      await Core.I.ready.future.timeout(const Duration(seconds: 30));
      if (mounted) setState(() => booted = true);
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    }
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: request == null,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) editorKey.currentState?.back();
      },
      child: Stack(children: [
        if (Core.I.web != null)
          Positioned.fill(child: EditorScreen(key: editorKey, request: request, onClosed: () => setState(() => request = null))),
        if (request == null)
          Positioned.fill(
            child: AnimatedSwitcher(
              duration: const Duration(milliseconds: 250),
              child: booted ? HubScreen(key: const ValueKey('hub'), onOpen: (r) => setState(() => request = r)) : _splash(),
            ),
          ),
      ]),
    );
  }

  Widget _splash() => Material(
        key: const ValueKey('splash'),
        color: const Color(0xFF141414),
        child: Center(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            ClipRRect(borderRadius: BorderRadius.circular(18), child: Image.asset('assets/images/logo.png', width: 84, height: 84)),
            const SizedBox(height: 16),
            Text('Gravity Game Maker', style: G.t(size: 20, weight: FontWeight.w600, color: G.textHi)),
            const SizedBox(height: 18),
            if (error == null)
              const SizedBox(width: 160, child: LinearProgressIndicator(minHeight: 2))
            else ...[
              Text('Could not start the engine', style: G.t(color: G.error)),
              const SizedBox(height: 6),
              SizedBox(width: 420, child: Text(error!, style: G.t(size: 11, color: G.textDim), textAlign: TextAlign.center)),
            ],
          ]),
        ),
      );
}
