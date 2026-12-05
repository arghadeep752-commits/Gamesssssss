import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'src/pc_controller.dart';
import 'src/settings.dart';
import 'src/ui/home_page.dart';
import 'src/ui/theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarIconBrightness: Brightness.light,
    systemNavigationBarColor: CpcColors.background,
    systemNavigationBarIconBrightness: Brightness.light,
  ));
  final settings = await AppSettings.load();
  final pc = PcController(settings);
  await pc.init();
  runApp(CloudPcApp(pc: pc, settings: settings));
}

class CloudPcApp extends StatelessWidget {
  const CloudPcApp({super.key, required this.pc, required this.settings});

  final PcController pc;
  final AppSettings settings;

  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'Cloud PC',
        debugShowCheckedModeBanner: false,
        theme: buildTheme(),
        home: HomePage(pc: pc, settings: settings),
      );
}
