import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamemaker/anim_window.dart';
import 'package:gamemaker/console_panel.dart';
import 'package:gamemaker/core.dart';
import 'package:gamemaker/hierarchy.dart';
import 'package:gamemaker/profiler.dart';
import 'package:gamemaker/project_panel.dart';
import 'package:gamemaker/theme.dart';
import 'package:gamemaker/widgets.dart';

/// Renders each editor panel at phone size (no WebView needed) so a panel that throws while
/// building fails CI instead of showing up as a grey box on the phone. Layout overflows are
/// printed as warnings; any other error fails the test.
Future<void> guarded(Future<void> Function() body) async {
  final errors = <String>[];
  final old = FlutterError.onError;
  FlutterError.onError = (d) {
    final s = d.exceptionAsString();
    if (s.contains('overflowed')) {
      debugPrint('LAYOUT WARNING: ${s.split('\n').first}');
    } else {
      errors.add(s);
    }
  };
  try {
    await body();
  } finally {
    FlutterError.onError = old;
  }
  expect(errors, isEmpty, reason: errors.join('\n\n'));
}

Future<void> pumpPanel(WidgetTester t, Widget panel, {double w = 520, double h = 190}) => guarded(() async {
      await t.pumpWidget(MaterialApp(
        theme: G.theme(),
        home: Scaffold(body: Align(alignment: Alignment.topLeft, child: SizedBox(width: w, height: h, child: panel))),
      ));
      await t.pump(const Duration(milliseconds: 50));
    });

HNode node(String id, String name, [List<HNode> kids = const []]) => HNode(id, name, true, true, false, kids);

void main() {
  setUpAll(() {
    Core.I.filesDir = '/tmp/gravity-test';
    Core.I.state.value = EditorState();
  });

  testWidgets('Project window shows folders, scripts and materials', (t) async {
    Core.I.files.value = [
      FileEntry('Assets/Animations', 'Folder', 'f0', true, 'folder'),
      FileEntry('Assets/Materials', 'Folder', 'f1', true, 'folder'),
      FileEntry('Assets/Prefabs', 'Folder', 'f2', true, 'folder'),
      FileEntry('Assets/Scenes', 'Folder', 'f3', true, 'folder'),
      FileEntry('Assets/Scripts', 'Folder', 'f4', true, 'folder'),
      FileEntry('Assets/Scripts/PlayerController.cs', 'MonoScript', 's1', false, 'script'),
      FileEntry('Assets/Materials/Background.mat', 'Material', 'm1', false, 'material'),
      FileEntry('Assets/Scenes/SampleScene.unity', 'SceneAsset', 'sc', false, 'scene'),
      FileEntry('Assets/Animations/Spin.anim', 'AnimationClip', 'a1', false, 'anim'),
    ];
    await pumpPanel(t, const ProjectPanel(), w: 540, h: 200);
    expect(find.text('Materials'), findsWidgets);
    expect(find.text('Scripts'), findsWidgets);
    expect(find.text('Favorites'), findsOneWidget);
    // slider all the way left: one-column list
    await guarded(() async {
      await t.drag(find.byType(Slider), const Offset(-200, 0));
      await t.pump(const Duration(milliseconds: 50));
    });
    expect(find.text('Materials'), findsWidgets);
  });

  testWidgets('Hierarchy shows the scene tree', (t) async {
    Core.I.hier.value = HierData('SampleScene', false, true, [
      node('g1', 'Main Camera'),
      node('g2', 'Directional Light'),
      node('g3', 'Walls', [node('g4', 'North Wall'), node('g5', 'South Wall')]),
      node('g6', 'Player'),
    ]);
    await pumpPanel(t, const HierarchyPanel(), w: 170, h: 200);
    expect(find.text('Main Camera'), findsOneWidget);
    expect(find.text('Player'), findsOneWidget);
  });

  testWidgets('Console lists messages', (t) async {
    Core.I.console.add([
      LogEntry('log', 'Hello from Start()', 'PlayerController.Start ()', 'Assets/Scripts/PlayerController.cs', 14, false, 0),
      LogEntry('warning', 'Something odd', '', null, 0, false, 0),
      LogEntry('error', 'NullReferenceException: Object reference not set to an instance of an object', '', null, 0, false, 0),
    ]);
    await pumpPanel(t, ConsolePanel(openScript: (_, __) {}), w: 540, h: 160);
    expect(find.textContaining('Hello from Start()'), findsWidgets);
  });

  testWidgets('Animation window: no selection, then a clip with keys', (t) async {
    Core.I.anim.value = {'t': 'anim', 'open': true, 'root': null, 'sel': null, 'clips': <dynamic>[], 'clip': null, 'time': 0, 'preview': false, 'record': false, 'playing': false, 'canUndo': false, 'canRedo': false, 'playMode': false, 'frameRate': 60, 'length': 1, 'loop': true, 'props': <dynamic>[], 'events': <dynamic>[]};
    await pumpPanel(t, const AnimationPanel(), w: 740, h: 190);
    Core.I.anim.value = {
      't': 'anim', 'open': true, 'root': {'sid': 'g6', 'name': 'Cube'}, 'sel': {'sid': 'g6', 'name': 'Cube'},
      'clips': [{'guid': 'a1', 'name': 'Spin', 'path': 'Assets/Animations/Spin.anim'}], 'clip': 'a1', 'time': 0.5, 'preview': true, 'record': true, 'playing': false,
      'canUndo': true, 'canRedo': false, 'playMode': false, 'frameRate': 60, 'length': 1, 'loop': true,
      'props': [
        for (final ax in ['x', 'y', 'z'])
          {'key': '|Transform|localEulerAngles.$ax', 'path': '', 'type': 'Transform', 'prop': 'localEulerAngles.$ax', 'group': 'Rotation', 'sub': ax.toUpperCase(), 'missing': false, 'value': ax == 'y' ? 180 : 0, 'bool': false,
           'keys': [[0, 0, 'auto'], if (ax == 'y') [0.5, 180, 'auto'], [1, ax == 'y' ? 360 : 0, 'auto']]},
        {'key': '|GameObject|m_IsActive', 'path': '', 'type': 'GameObject', 'prop': 'm_IsActive', 'group': 'Is Active', 'sub': '', 'missing': false, 'value': true, 'bool': true, 'keys': [[0, 1, 'constant']]},
      ],
      'events': [{'t': 0.25, 'fn': 'OnStep', 'p': ''}],
    };
    await guarded(() => t.pump(const Duration(milliseconds: 50)));
    expect(find.text('Rotation'), findsWidgets);
  });

  testWidgets('Panel tabs fit a narrow strip', (t) async {
    const tabs = [('Project', Icons.folder_outlined), ('Console', Icons.terminal), ('Animation', Icons.animation), ('Profiler', Icons.speed)];
    await pumpPanel(t, PanelTabs(tabs: tabs, active: 3, onTab: (_) {}, trailing: const [SizedBox(width: 24), SizedBox(width: 24)]), w: 170, h: 24);
    expect(find.text('Profiler'), findsOneWidget);
    expect(find.text('Console'), findsNothing); // icon only
  });

  testWidgets('Profiler draws samples', (t) async {
    await pumpPanel(t, const ProfilerPanel(), w: 740, h: 190);
    for (var i = 0; i < 30; i++) {
      Core.I.events.add({'t': 'prof', 'fps': 58.0, 'cpu': 9.0, 'render': 5.5, 'physics': 1.2, 'scripts': 2.3, 'calls': 12, 'tris': 1920, 'geometries': 45, 'textures': 7, 'gos': 27, 'heap': 13.6, 'playing': true});
    }
    await guarded(() => t.pump(const Duration(milliseconds: 50)));
    expect(find.text('CPU Usage'), findsWidgets);
  });
}
