import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'core/library.dart';
import 'core/native.dart';
import 'screens/library_screen.dart';
import 'ui/theme.dart';

void main() { WidgetsFlutterBinding.ensureInitialized(); SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge); SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(statusBarColor: Color(0x00000000), systemNavigationBarColor: C.panel, statusBarIconBrightness: Brightness.light, systemNavigationBarIconBrightness: Brightness.light)); Native.init(); Catalog.i.open(); runApp(const UjaasApp()); }
class UjaasApp extends StatelessWidget { final Widget? home; const UjaasApp({super.key, this.home}); @override Widget build(BuildContext c) => WidgetsApp(title: 'Ujaas', color: C.canvas, debugShowCheckedModeBanner: false, textStyle: T.body, pageRouteBuilder: <R>(RouteSettings s, WidgetBuilder b) => PageRouteBuilder<R>(settings: s, transitionDuration: const Duration(milliseconds: 160), pageBuilder: (x, _, __) => b(x), transitionsBuilder: (_, a, __, w) => FadeTransition(opacity: a, child: w)), home: home ?? const LibraryScreen()); }
