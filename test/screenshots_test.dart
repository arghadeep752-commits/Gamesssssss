// Renders every screen to test/goldens/ so the design can be checked without
// a phone. CI runs this with --update-goldens and publishes the images.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:naro/app/splash.dart';
import 'package:naro/core/theme/naro_theme.dart';
import 'package:naro/core/theme/theme_mode_controller.dart';
import 'package:naro/features/auth/application/auth_session.dart';
import 'package:naro/features/auth/data/auth_repository.dart';
import 'package:naro/features/auth/domain/signup_draft.dart';
import 'package:naro/features/auth/presentation/login_screen.dart';
import 'package:naro/features/auth/presentation/signup/signup_screen.dart';
import 'package:naro/features/auth/presentation/verify_email_screen.dart';
import 'package:naro/features/auth/presentation/welcome_screen.dart';
import 'package:naro/features/legal/legal_screen.dart';
import 'package:naro/features/legal/legal_texts.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart' show AuthState;

import 'support/fakes.dart';

final _root = GlobalKey();

final _draft = SignupDraft(
  email: 'mira.sen@example.com',
  fullName: 'Mira Sen',
  username: 'mira.sen',
  password: 'kettle42',
  dateOfBirth: DateTime(1998, 4, 17),
  claim: 'test-claim',
);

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
  await load('InstrumentSerif', ['assets/fonts/InstrumentSerif-Regular.ttf']);
}

Future<void> _shoot(
  WidgetTester tester,
  String name,
  Widget screen, {
  ThemeMode mode = ThemeMode.light,
  List<Override> overrides = const [],
  Future<void> Function(WidgetTester tester)? act,
  bool settle = true,
}) async {
  // A 360 x 800 phone at 2x, with room for the status and navigation bars.
  tester.view.physicalSize = const Size(720, 1600);
  tester.view.devicePixelRatio = 2;
  tester.view.padding = const FakeViewPadding(top: 48, bottom: 32);
  tester.view.viewPadding = const FakeViewPadding(top: 48, bottom: 32);
  addTearDown(tester.view.reset);

  SharedPreferences.setMockInitialValues({});
  final prefs = await SharedPreferences.getInstance();

  await tester.pumpWidget(ProviderScope(
    overrides: [
      sharedPreferencesProvider.overrideWithValue(prefs),
      authRepositoryProvider.overrideWithValue(FakeAuthRepository()),
      authSessionProvider.overrideWithValue(
        AuthSession(changes: const Stream<AuthState>.empty(), signedIn: false),
      ),
      ...overrides,
    ],
    child: RepaintBoundary(
      key: _root,
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: buildNaroTheme(Brightness.light),
        darkTheme: buildNaroTheme(Brightness.dark),
        themeMode: mode,
        home: screen,
      ),
    ),
  ));
  if (act != null) await act(tester);
  if (settle) await tester.pumpAndSettle();
  await expectLater(find.byKey(_root), matchesGoldenFile('goldens/$name.png'));
}

Future<void> _withPhoto(WidgetTester tester) async {
  await tester.runAsync(() async {
    final context = tester.element(find.byType(WelcomeScreen));
    await precacheImage(const AssetImage(WelcomeScreen.photo), context, onError: (error, stack) {});
  });
  await tester.pump();
}

Future<void> _toUsernameStep(WidgetTester tester) async {
  await tester.enterText(find.byType(TextField), 'mira.sen@example.com');
  await tester.tap(find.text('Next'));
  await tester.pumpAndSettle();
  await tester.enterText(find.byType(TextField).first, 'Mira Sen');
  await tester.pump(const Duration(milliseconds: 450));
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(_loadFonts);

  // The splash animation at a few moments, from the frame that matches
  // Android's own splash to the finished logo.
  for (final ms in [0, 300, 600, 900, 1400]) {
    testWidgets('splash ${ms}ms', (tester) async {
      tester.view.physicalSize = const Size(720, 1600);
      tester.view.devicePixelRatio = 2;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(RepaintBoundary(
        key: _root,
        child: Directionality(
          textDirection: TextDirection.ltr,
          child: SplashView(ready: false, failed: false, onDone: () {}),
        ),
      ));
      await tester.pump();
      await tester.pump(Duration(milliseconds: ms));
      await expectLater(find.byKey(_root), matchesGoldenFile('goldens/00_splash_${ms.toString().padLeft(4, '0')}.png'));
    });
  }

  for (final mode in [ThemeMode.light, ThemeMode.dark]) {
    final suffix = mode.name;

    testWidgets('welcome $suffix', (tester) async {
      await _shoot(tester, '01_welcome_$suffix', const WelcomeScreen(), mode: mode, act: _withPhoto);
    });

    testWidgets('login $suffix', (tester) async {
      await _shoot(tester, '02_login_$suffix', const LoginScreen(), mode: mode);
    });

    testWidgets('sign-up username $suffix', (tester) async {
      await _shoot(tester, '04_signup_username_$suffix', const SignupScreen(), mode: mode, act: _toUsernameStep);
    });

    testWidgets('verify email $suffix', (tester) async {
      await _shoot(
        tester,
        '08_verify_$suffix',
        const VerifyEmailScreen(),
        mode: mode,
        overrides: [
          pendingVerificationProvider.overrideWith(
            (ref) => PendingVerification(email: _draft.email, password: _draft.password, draft: _draft),
          ),
        ],
        settle: false,
        act: (tester) async {
          await tester.pump();
          await tester.pump(const Duration(seconds: 18));
        },
      );
    });
  }

  testWidgets('login errors', (tester) async {
    await _shoot(
      tester,
      '02_login_errors_light',
      const LoginScreen(),
      act: (tester) async {
        await tester.tap(find.text('Log in').last);
        await tester.pumpAndSettle();
      },
    );
  });

  testWidgets('sign-up email', (tester) async {
    await _shoot(tester, '03_signup_email_light', const SignupScreen());
  });

  testWidgets('sign-up username taken', (tester) async {
    await _shoot(
      tester,
      '04_signup_username_taken_light',
      SignupScreen(initialStep: 1, initialDraft: _draft.copyWith(username: '')),
      act: (tester) async {
        await tester.enterText(find.byType(TextField).last, 'mira');
        await tester.pump(const Duration(milliseconds: 450));
        await tester.pumpAndSettle();
      },
    );
  });

  testWidgets('sign-up password', (tester) async {
    await _shoot(
      tester,
      '05_signup_password_light',
      SignupScreen(initialStep: 2, initialDraft: _draft.copyWith(password: '')),
      act: (tester) async {
        await tester.enterText(find.byType(TextField), 'kettle4');
        await tester.pumpAndSettle();
      },
    );
  });

  testWidgets('sign-up birthday', (tester) async {
    await _shoot(tester, '06_signup_birthday_light', SignupScreen(initialStep: 3, initialDraft: _draft));
  });

  testWidgets('sign-up terms', (tester) async {
    await _shoot(tester, '07_signup_terms_light', SignupScreen(initialStep: 4, initialDraft: _draft));
  });

  testWidgets('terms of service', (tester) async {
    await _shoot(tester, '10_terms_light', const LegalScreen(doc: LegalDoc.terms));
  });
}
