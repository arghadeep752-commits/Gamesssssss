import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/config/env.dart';
import '../domain/signup_draft.dart';

enum UsernameStatus { available, taken, unavailable, invalid }

/// Everything that can go wrong in sign-up and login, in words people read.
enum AuthProblem {
  invalidCredentials,
  emailNotConfirmed,
  emailInUse,
  signUpRejected,
  weakPassword,
  samePassword,
  tooManyRequests,
  tooManyEmails,
  emailRefused,
  emailNotSent,
  offline,
  sessionExpired,
  unknown,
}

class AuthFailure implements Exception {
  const AuthFailure(this.problem, {this.email});

  final AuthProblem problem;

  /// The account's email, when a username login reached an unconfirmed account.
  final String? email;

  String get message => switch (problem) {
        AuthProblem.invalidCredentials => 'Incorrect email, username or password',
        AuthProblem.emailNotConfirmed => 'Confirm your email first. Open the link we sent when you signed up.',
        AuthProblem.emailInUse => 'An account with this email already exists',
        AuthProblem.signUpRejected => "Couldn't create your account. Please try again.",
        AuthProblem.weakPassword => 'Choose a stronger password',
        AuthProblem.samePassword => 'Use a password you haven’t used for NARO before',
        AuthProblem.tooManyRequests => 'Too many tries. Wait a few minutes and try again.',
        AuthProblem.tooManyEmails => 'Several emails were sent already. Wait a few minutes before asking for another.',
        AuthProblem.emailRefused => "Emails can't be sent to this address yet. Use another email or try again later.",
        AuthProblem.emailNotSent => "Couldn't send the email. Try again in a few minutes.",
        AuthProblem.offline => 'No connection. Check your internet and try again.',
        AuthProblem.sessionExpired => 'Your session ended. Log in again.',
        AuthProblem.unknown => 'Something went wrong. Please try again.',
      };

  @override
  String toString() => 'AuthFailure($problem)';
}

@immutable
class SignupResult {
  const SignupResult({required this.userId, required this.signedIn});

  final String? userId;

  /// True when the project doesn't require email confirmation.
  final bool signedIn;
}

@immutable
class Profile {
  const Profile({
    required this.username,
    required this.fullName,
    required this.isPrivate,
    required this.email,
  });

  /// Null for accounts made outside the app's sign-up.
  final String? username;
  final String fullName;
  final bool isPrivate;
  final String email;
}

/// What the screens need from the backend. The Supabase version is below;
/// tests use a fake.
abstract interface class AuthRepository {
  Future<UsernameStatus> usernameStatus(String username);
  Future<SignupResult> signUp(SignupDraft draft, {String? reclaimFrom, String? reclaimCode});
  Future<void> signIn({required String identifier, required String password});
  Future<void> resendConfirmation(String email);
  Future<void> sendPasswordReset(String email);
  Future<void> updatePassword(String password);
  Future<void> signOut();
  Future<Profile?> currentProfile();
}

class SupabaseAuthRepository implements AuthRepository {
  SupabaseAuthRepository(this._client);

  final SupabaseClient _client;

  GoTrueClient get _auth => _client.auth;

  @override
  Future<UsernameStatus> usernameStatus(String username) async {
    final result = await _run(() async => await _client.rpc(
          'username_status',
          params: {'candidate': username},
        ));
    return switch (result) {
      'available' => UsernameStatus.available,
      'taken' => UsernameStatus.taken,
      'unavailable' => UsernameStatus.unavailable,
      _ => UsernameStatus.invalid,
    };
  }

  @override
  Future<SignupResult> signUp(SignupDraft draft, {String? reclaimFrom, String? reclaimCode}) async {
    final birth = draft.dateOfBirth;
    if (birth == null) throw const AuthFailure(AuthProblem.unknown);
    final response = await _run(() => _auth.signUp(
          email: draft.email.trim(),
          password: draft.password,
          emailRedirectTo: Env.authRedirectUrl,
          data: {
            'username': draft.username,
            'full_name': draft.fullName.trim(),
            'date_of_birth': isoDate(birth),
            'terms_version': Env.termsVersion,
            'claim': draft.claim,
            'reclaim_from': ?reclaimFrom,
            'reclaim_code': ?reclaimCode,
          },
        ));
    final user = response.user;
    // With email confirmation on, Supabase answers a sign-up for an email that
    // is already registered with a stand-in user that has no identities.
    if (user != null && (user.identities?.isEmpty ?? false)) {
      throw const AuthFailure(AuthProblem.emailInUse);
    }
    return SignupResult(userId: user?.id, signedIn: response.session != null);
  }

  @override
  Future<void> signIn({required String identifier, required String password}) async {
    final id = identifier.trim();
    var email = id;
    if (!id.contains('@')) {
      // The database hands back the email only when the password is right,
      // so usernames never reveal anyone's address.
      final result = await _run(() async => await _client.rpc(
            'resolve_username_login',
            params: {'p_username': id, 'p_password': password},
          ));
      final data = result is Map ? Map<String, dynamic>.from(result) : const <String, dynamic>{};
      switch (data['status']) {
        case 'ok':
          email = data['email'] as String;
        case 'rate_limited':
          throw const AuthFailure(AuthProblem.tooManyRequests);
        default:
          throw const AuthFailure(AuthProblem.invalidCredentials);
      }
    }
    try {
      await _run(() => _auth.signInWithPassword(email: email, password: password));
    } on AuthFailure catch (failure) {
      if (failure.problem == AuthProblem.emailNotConfirmed) {
        throw AuthFailure(AuthProblem.emailNotConfirmed, email: email);
      }
      rethrow;
    }
  }

  @override
  Future<void> resendConfirmation(String email) => _run(() => _auth.resend(
        type: OtpType.signup,
        email: email.trim(),
        emailRedirectTo: Env.authRedirectUrl,
      ));

  @override
  Future<void> sendPasswordReset(String email) =>
      _run(() => _auth.resetPasswordForEmail(email.trim(), redirectTo: Env.authRedirectUrl));

  @override
  Future<void> updatePassword(String password) =>
      _run(() => _auth.updateUser(UserAttributes(password: password)));

  @override
  Future<void> signOut() => _run(() => _auth.signOut());

  @override
  Future<Profile?> currentProfile() async {
    final user = _auth.currentUser;
    if (user == null) return null;
    final row = await _run(() async => await _client
        .from('profiles')
        .select('username, full_name, is_private')
        .eq('id', user.id)
        .maybeSingle());
    return Profile(
      username: row?['username'] as String?,
      fullName: (row?['full_name'] as String?) ?? '',
      isPrivate: (row?['is_private'] as bool?) ?? false,
      email: user.email ?? '',
    );
  }

  Future<T> _run<T>(Future<T> Function() action) async {
    try {
      return await action().timeout(const Duration(seconds: 20));
    } on AuthFailure {
      rethrow;
    } catch (error) {
      throw mapAuthError(error);
    }
  }
}

/// Turns Supabase and network errors into an [AuthFailure]. Raw backend
/// messages never reach the screen.
AuthFailure mapAuthError(Object error) {
  if (error is AuthFailure) return error;
  if (error is TimeoutException ||
      error is SocketException ||
      error is HandshakeException ||
      error is http.ClientException) {
    return const AuthFailure(AuthProblem.offline);
  }
  if (error is AuthException) {
    final code = error.code ?? '';
    final message = error.message.toLowerCase();
    if (code == 'invalid_credentials' || message.contains('invalid login credentials')) {
      return const AuthFailure(AuthProblem.invalidCredentials);
    }
    if (code == 'email_not_confirmed' || message.contains('email not confirmed')) {
      return const AuthFailure(AuthProblem.emailNotConfirmed);
    }
    if (code == 'user_already_exists' || code == 'email_exists' || message.contains('already registered')) {
      return const AuthFailure(AuthProblem.emailInUse);
    }
    if (code == 'weak_password' || message.contains('weak password')) {
      return const AuthFailure(AuthProblem.weakPassword);
    }
    if (code == 'same_password' || message.contains('different from the old password')) {
      return const AuthFailure(AuthProblem.samePassword);
    }
    if (code == 'over_email_send_rate_limit' || message.contains('email rate limit')) {
      return const AuthFailure(AuthProblem.tooManyEmails);
    }
    // Supabase's built-in mailer only writes to the project team's addresses
    // until a custom SMTP server is set up.
    if (code == 'email_address_not_authorized' || message.contains('not authorized')) {
      return const AuthFailure(AuthProblem.emailRefused);
    }
    if (code == 'email_address_invalid') {
      return const AuthFailure(AuthProblem.emailRefused);
    }
    if (message.contains('error sending')) {
      return const AuthFailure(AuthProblem.emailNotSent);
    }
    if (code == 'over_request_rate_limit' || error.statusCode == '429') {
      return const AuthFailure(AuthProblem.tooManyRequests);
    }
    if (code == 'session_not_found' || code == 'session_expired' || code == 'refresh_token_not_found') {
      return const AuthFailure(AuthProblem.sessionExpired);
    }
    if (message.contains('database error saving new user')) {
      return const AuthFailure(AuthProblem.signUpRejected);
    }
    if (_looksOffline(message)) return const AuthFailure(AuthProblem.offline);
    return const AuthFailure(AuthProblem.unknown);
  }
  if (_looksOffline(error.toString().toLowerCase())) {
    return const AuthFailure(AuthProblem.offline);
  }
  return const AuthFailure(AuthProblem.unknown);
}

bool _looksOffline(String text) =>
    text.contains('socketexception') ||
    text.contains('failed host lookup') ||
    text.contains('clientexception') ||
    text.contains('connection refused') ||
    text.contains('network is unreachable');

final supabaseClientProvider = Provider<SupabaseClient>((ref) => Supabase.instance.client);

final authRepositoryProvider = Provider<AuthRepository>(
  (ref) => SupabaseAuthRepository(ref.watch(supabaseClientProvider)),
);
