import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../features/activity/notifications_screen.dart';
import '../features/auth/application/auth_session.dart';
import '../features/auth/presentation/login_screen.dart';
import '../features/auth/presentation/password_screens.dart';
import '../features/auth/presentation/signup/signup_screen.dart';
import '../features/auth/presentation/verify_email_screen.dart';
import '../features/auth/presentation/welcome_screen.dart';
import '../features/create/create_nano_screen.dart';
import '../features/create/create_post_screen.dart';
import '../features/create/create_story_screen.dart';
import '../features/explore/explore_screen.dart';
import '../features/explore/hashtag_screen.dart';
import '../features/feed/home_screen.dart';
import '../features/feed/photo_viewer.dart';
import '../features/feed/post_detail_screen.dart';
import '../features/legal/legal_screen.dart';
import '../features/legal/legal_texts.dart';
import '../features/messages/chat_screen.dart';
import '../features/messages/conversations_screen.dart';
import '../features/nano/nano_feed.dart';
import '../features/nano/nano_screen.dart';
import '../features/profile/edit_profile_screen.dart';
import '../features/profile/people_screens.dart';
import '../features/profile/profile_screen.dart';
import '../features/settings/settings_screen.dart';
import '../features/shell/app_shell.dart';
import '../features/social/data/models.dart';
import '../features/stories/story_viewer.dart';

const _signedOutOnly = {'/welcome', '/login', '/signup', '/verify-email', '/forgot-password'};

/// The app's own screens once signed in. A location must be one of these, or
/// start with one followed by a slash.
const _appRoots = [
  '/explore',
  '/nano',
  '/nanos',
  '/photo',
  '/profile',
  '/p',
  '/u',
  '/tag',
  '/stories',
  '/create',
  '/notifications',
  '/requests',
  '/messages',
  '/settings',
];

bool _isAppLocation(String location) =>
    location == '/' || _appRoots.any((root) => location == root || location.startsWith('$root/'));

/// Where someone may be, given their session. Kept separate so it can be tested.
String? authRedirect({required bool signedIn, required bool recovering, required String location}) {
  final known = _isAppLocation(location) ||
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
    onException: (context, state, router) => router.go('/'),
    routes: [
      // The four tabs keep their place while you move between them.
      StatefulShellRoute.indexedStack(
        builder: (context, state, shell) => AppShell(shell: shell),
        branches: [
          StatefulShellBranch(routes: [GoRoute(path: '/', builder: (context, state) => const HomeScreen())]),
          StatefulShellBranch(routes: [GoRoute(path: '/explore', builder: (context, state) => const ExploreScreen())]),
          StatefulShellBranch(routes: [GoRoute(path: '/nano', builder: (context, state) => const NanoScreen())]),
          StatefulShellBranch(routes: [GoRoute(path: '/profile', builder: (context, state) => const ProfileScreen())]),
        ],
      ),

      // Screens that open over the tabs.
      GoRoute(
        path: '/p/:id',
        builder: (context, state) {
          final extra = state.extra;
          return PostDetailScreen(postId: state.pathParameters['id']!, initial: extra is Post ? extra : null);
        },
      ),
      // Full-screen photos sit over the post, so swiping down reveals it.
      GoRoute(
        path: '/photo',
        redirect: (context, state) => state.extra is PhotoViewerArgs ? null : '/',
        pageBuilder: (context, state) => CustomTransitionPage<void>(
          key: state.pageKey,
          opaque: false,
          barrierColor: null,
          transitionDuration: const Duration(milliseconds: 260),
          reverseTransitionDuration: const Duration(milliseconds: 200),
          child: PhotoViewerScreen(args: state.extra as PhotoViewerArgs),
          transitionsBuilder: (context, animation, secondaryAnimation, child) =>
              FadeTransition(opacity: CurvedAnimation(parent: animation, curve: Curves.easeOut), child: child),
        ),
      ),
      GoRoute(
        path: '/nanos',
        redirect: (context, state) => state.extra is NanoViewerArgs ? null : '/nano',
        builder: (context, state) => NanoViewerScreen(args: state.extra as NanoViewerArgs),
      ),
      GoRoute(
        path: '/stories',
        redirect: (context, state) => state.extra is StoryViewerArgs ? null : '/',
        builder: (context, state) => StoryViewer(args: state.extra as StoryViewerArgs),
      ),
      GoRoute(
        path: '/u/:username/followers',
        builder: (context, state) => FollowListScreen(username: state.pathParameters['username']!, followers: true),
      ),
      GoRoute(
        path: '/u/:username/following',
        builder: (context, state) => FollowListScreen(username: state.pathParameters['username']!, followers: false),
      ),
      GoRoute(
        path: '/u/:username',
        builder: (context, state) {
          final username = state.pathParameters['username']!.toLowerCase();
          return ProfileScreen(key: ValueKey('profile-$username'), username: username);
        },
      ),
      GoRoute(
        path: '/tag/:tag',
        builder: (context, state) => HashtagScreen(tag: state.pathParameters['tag']!.toLowerCase()),
      ),
      GoRoute(path: '/create/post', builder: (context, state) => const CreatePostScreen()),
      GoRoute(path: '/create/story', builder: (context, state) => const CreateStoryScreen()),
      GoRoute(path: '/create/nano', builder: (context, state) => const CreateNanoScreen()),
      GoRoute(path: '/notifications', builder: (context, state) => const NotificationsScreen()),
      GoRoute(path: '/requests', builder: (context, state) => const FollowRequestsScreen()),
      GoRoute(path: '/messages', builder: (context, state) => const ConversationsScreen()),
      GoRoute(path: '/messages/new', builder: (context, state) => const NewMessageScreen()),
      GoRoute(
        path: '/messages/:id',
        builder: (context, state) => ChatScreen(conversationId: state.pathParameters['id']!),
      ),
      GoRoute(path: '/settings', builder: (context, state) => const SettingsScreen()),
      GoRoute(path: '/settings/edit-profile', builder: (context, state) => const EditProfileScreen()),
      GoRoute(path: '/settings/blocked', builder: (context, state) => const BlockedAccountsScreen()),

      // Signed out.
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
