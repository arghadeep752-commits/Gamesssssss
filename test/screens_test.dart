// Renders the screens and the key moments of the opening to test/goldens/,
// so the design can be checked without a phone. CI runs this with
// --update-goldens and keeps the images with the build logs.
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:portfolio/app.dart';
import 'package:portfolio/core/quality.dart';
import 'package:portfolio/data/projects.dart';
import 'package:portfolio/glass/lens.dart';
import 'package:portfolio/screens/project_screen.dart';
import 'package:portfolio/screens/work_screen.dart';

final _root = GlobalKey();

Future<void> _loadFonts() async {
  Future<void> load(String family, List<String> files) async {
    final loader = FontLoader(family);
    for (final file in files) {
      loader.addFont(rootBundle.load(file));
    }
    await loader.load();
  }

  await load('InstrumentSans', [
    'assets/fonts/InstrumentSans-Regular.ttf',
    'assets/fonts/InstrumentSans-Medium.ttf',
    'assets/fonts/InstrumentSans-SemiBold.ttf',
  ]);
  await load('InstrumentSerif', [
    'assets/fonts/InstrumentSerif-Regular.ttf',
    'assets/fonts/InstrumentSerif-Italic.ttf',
  ]);
  await load('PlexMono', [
    'assets/fonts/IBMPlexMono-Regular.ttf',
    'assets/fonts/IBMPlexMono-Medium.ttf',
  ]);

  // The marks on the marbles come from the Material icon font.
  var icons = false;
  try {
    await load('MaterialIcons', ['fonts/MaterialIcons-Regular.otf']);
    icons = true;
  } catch (_) {}
  final root = Platform.environment['FLUTTER_ROOT'];
  if (!icons && root != null) {
    final file = File('$root/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf');
    if (file.existsSync()) {
      final bytes = file.readAsBytesSync();
      final loader = FontLoader('MaterialIcons')..addFont(Future.value(ByteData.view(bytes.buffer)));
      await loader.load();
    }
  }
}

Future<void> _phone(WidgetTester tester) async {
  // A 360 x 800 phone at 2x with status and gesture bars, like an HD+ Galaxy.
  tester.view.physicalSize = const Size(720, 1600);
  tester.view.devicePixelRatio = 2;
  tester.view.padding = const FakeViewPadding(top: 48, bottom: 32);
  tester.view.viewPadding = const FakeViewPadding(top: 48, bottom: 32);
  addTearDown(tester.view.reset);
}

Future<void> _frames(WidgetTester tester, int count) async {
  for (var i = 0; i < count; i++) {
    await tester.pump(const Duration(milliseconds: 16));
  }
}

Future<void> _shot(String name) async {
  await expectLater(find.byKey(_root), matchesGoldenFile('goldens/$name.png'));
}

Future<void> _openApp(WidgetTester tester, {Widget? home}) async {
  await _phone(tester);
  await tester.pumpWidget(RepaintBoundary(key: _root, child: PortfolioApp(home: home)));
  await tester.pump();
}

/// Swipes the dome up to [toY] and returns the gesture, still held.
Future<TestGesture> _lift(WidgetTester tester, double toY) async {
  final gesture = await tester.startGesture(const Offset(180, 700));
  await _frames(tester, 3);
  var y = 700.0;
  while (y > toY) {
    y -= 24;
    await gesture.moveTo(Offset(186, y));
    await _frames(tester, 2);
  }
  await _frames(tester, 12);
  return gesture;
}

void main() {
  setUpAll(() async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, (call) async => null);
    await _loadFonts();
    await LensProgram.load();
  });

  setUp(() => Quality.instance.force(Tier.high));

  testWidgets('opening', (tester) async {
    await _openApp(tester);
    await tester.pump(const Duration(milliseconds: 500));
    await _shot('01_intro');

    final gesture = await _lift(tester, 640);
    await _shot('02_lift');
    await gesture.moveTo(const Offset(190, 430));
    await _frames(tester, 14);
    await _shot('03_lens');
    await gesture.moveTo(const Offset(184, 380));
    await _frames(tester, 6);
    await gesture.up();
    await _frames(tester, 24);
    await _shot('04_dock');
    await _frames(tester, 24);
    await _shot('04b_burst');
    await _frames(tester, 140);
    await _shot('05_hello');

    await tester.tap(find.text('See the work'));
    await _frames(tester, 5);
    await _shot('06_open_work');
    await _frames(tester, 50);
    await _shot('07_work');

    await tester.drag(find.byType(PageView), const Offset(-150, 0));
    await _frames(tester, 3);
    await _shot('08_work_swipe');
    await _frames(tester, 60);

    await tester.drag(find.byType(CustomScrollView), const Offset(0, -820));
    await _frames(tester, 80);
    await _shot('09_work_index');
    await tester.drag(find.byType(CustomScrollView), const Offset(0, -1700));
    await _frames(tester, 80);
    await _shot('10_work_about');
  });

  testWidgets('back to the dome', (tester) async {
    await _openApp(tester);
    await tester.pump(const Duration(milliseconds: 500));
    final gesture = await _lift(tester, 420);
    await gesture.up();
    await _frames(tester, 170);
    // Grab the docked lens and pull it back down.
    final back = await tester.startGesture(const Offset(180, 320));
    await _frames(tester, 6);
    for (var y = 320.0; y < 560; y += 24) {
      await back.moveTo(Offset(176, y));
      await _frames(tester, 2);
    }
    await _frames(tester, 10);
    await _shot('11_pull_back');
    await back.moveTo(const Offset(176, 700));
    await _frames(tester, 6);
    await back.up();
    await _frames(tester, 90);
    await _shot('12_back_intro');
  });

  testWidgets('low tier lens', (tester) async {
    Quality.instance.force(Tier.low);
    await _openApp(tester);
    await tester.pump(const Duration(milliseconds: 500));
    final gesture = await _lift(tester, 430);
    await _shot('13_lens_low');
    await gesture.up();
    await _frames(tester, 170);
    await _shot('14_hello_low');
  });

  testWidgets('project page', (tester) async {
    await _openApp(tester, home: ProjectScreen(project: projects.firstWhere((p) => p.id == 'moulika')));
    await _frames(tester, 4);
    await _shot('15_project');
    final marble = find.byKey(const ValueKey('turnable-marble'));
    final g = await tester.startGesture(tester.getCenter(marble));
    await g.moveBy(const Offset(60, 20));
    await _frames(tester, 20);
    await _shot('16_project_turn');
    await g.up();
    await tester.drag(find.byType(CustomScrollView), const Offset(0, -600));
    await _frames(tester, 80);
    await _shot('17_project_facts');
  });

  testWidgets('contact sheet', (tester) async {
    await _openApp(tester, home: const WorkScreen());
    await _frames(tester, 4);
    await tester.tap(find.text('Contact'));
    await _frames(tester, 30);
    await _shot('18_contact');
  });
}
