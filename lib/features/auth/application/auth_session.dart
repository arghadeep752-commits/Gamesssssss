import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../data/auth_repository.dart';
import '../domain/signup_draft.dart';

/// Signed-in state for the router: whether there is a session, and whether
/// the person arrived through a password-reset link.
class AuthSession extends ChangeNotifier {
  AuthSession({required Stream<AuthState> changes, required bool signedIn}) : _signedIn = signedIn {
    _subscription = changes.listen(_onChange, onError: _onError);
  }

  late final StreamSubscription<AuthState> _subscription;
  bool _signedIn;
  bool _recovering = false;
  String? _linkProblem;

  bool get signedIn => _signedIn;
  bool get recovering => _recovering;

  /// Set when a link from an email couldn't be used (expired or already used).
  String? get linkProblem => _linkProblem;

  void _onChange(AuthState state) {
    final signedIn = state.session != null;
    var recovering = _recovering;
    if (state.event == AuthChangeEvent.passwordRecovery) recovering = true;
    if (state.event == AuthChangeEvent.signedOut) recovering = false;
    if (signedIn != _signedIn || recovering != _recovering) {
      _signedIn = signedIn;
      _recovering = recovering;
      notifyListeners();
    }
  }

  void _onError(Object error) {
    _linkProblem = 'That link has expired or was already used. Ask for a new one.';
    notifyListeners();
  }

  void clearLinkProblem() => _linkProblem = null;

  void finishRecovery() {
    if (!_recovering) return;
    _recovering = false;
    notifyListeners();
  }

  @override
  void dispose() {
    _subscription.cancel();
    super.dispose();
  }
}

final authSessionProvider = Provider<AuthSession>((ref) {
  final auth = ref.watch(supabaseClientProvider).auth;
  final session = AuthSession(changes: auth.onAuthStateChange, signedIn: auth.currentSession != null);
  ref.onDispose(session.dispose);
  return session;
});

/// The sign-up waiting for its email to be confirmed. Kept in memory only.
@immutable
class PendingVerification {
  const PendingVerification({
    required this.email,
    required this.password,
    this.userId,
    this.claim,
    this.draft,
  });

  final String email;
  final String password;

  /// Set when this came from sign-up, so a mistyped email can be fixed.
  final String? userId;
  final String? claim;
  final SignupDraft? draft;
}

final pendingVerificationProvider = StateProvider<PendingVerification?>((ref) => null);

final profileProvider = FutureProvider.autoDispose<Profile?>(
  (ref) => ref.watch(authRepositoryProvider).currentProfile(),
);
