import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../features/account/account_screen.dart';
import '../features/auth/application/auth_session.dart';
import '../features/auth/presentation/login_screen.dart';
import '../features/auth/presentation/password_screens.dart';
import '../features/auth/presentation/signup/signup_screen.dart';
import '../features/auth/presentation/verify_email_screen.dart';
import '../features/auth/presentation/welcome_screen.dart';
import '../features/legal/legal_screen.dart';
import '../features/legal/legal_texts.dart';

const _signedOutOnly = {'/welcome', '/login', '/signup', '/verify-email', '/forgot-password'};

/// Where someone may be, given their session. Kept separate so it can be tested.
String? authRedirect({required bool signedIn, required bool recovering, required String location}) {
  final known = location == '/' ||
      location == '/reset-password' ||
      _signedOutOnly.contains(location) ||
      location.startsWith('/legal/');
  if (!known) return '/';
  if (recovering) return location == '/reset-password' ? null : '/reset-password';
  if (location.startsWith('/legal/')) return null;
  if (!signedIn) return _signedOutOnly.contains(location) ? null : '/welcome';
  if (_signedOutOnly.contains(location) || location == '/reset-password') return '/';
  return null;
}

final routerProvider = Provider<GoRouter>((ref) {
  final session = ref.watch(authSessionProvider);
  final router = GoRouter(
    initialLocation: '/',
    refreshListenable: session,
    redirect: (context, state) => authRedirect(
      signedIn: session.signedIn,
      recovering: session.recovering,
      location: state.matchedLocation,
    ),
    routes: [
      GoRoute(path: '/', builder: (context, state) => const AccountScreen()),
      GoRoute(path: '/welcome', builder: (context, state) => const WelcomeScreen()),
      GoRoute(path: '/login', builder: (context, state) => const LoginScreen()),
      GoRoute(
        path: '/signup',
        builder: (context, state) {
          final extra = state.extra;
          return SignupScreen(resume: extra is PendingVerification ? extra : null);
        },
      ),
      GoRoute(path: '/verify-email', builder: (context, state) => const VerifyEmailScreen()),
      GoRoute(
        path: '/forgot-password',
        builder: (context, state) {
          final extra = state.extra;
          return ForgotPasswordScreen(initialEmail: extra is String ? extra : null);
        },
      ),
      GoRoute(path: '/reset-password', builder: (context, state) => const ResetPasswordScreen()),
      GoRoute(
        path: '/legal/:doc',
        builder: (context, state) => LegalScreen(doc: LegalDoc.fromSlug(state.pathParameters['doc'])),
      ),
    ],
  );
  ref.onDispose(router.dispose);
  return router;
});
