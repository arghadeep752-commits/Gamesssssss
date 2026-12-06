import 'package:naro/features/auth/data/auth_repository.dart';
import 'package:naro/features/auth/domain/signup_draft.dart';

/// Stands in for Supabase in widget tests and screenshots.
class FakeAuthRepository implements AuthRepository {
  FakeAuthRepository({this.taken = const {'mira'}});

  final Set<String> taken;

  @override
  Future<UsernameStatus> usernameStatus(String username) async =>
      taken.contains(username) ? UsernameStatus.taken : UsernameStatus.available;

  @override
  Future<SignupResult> signUp(SignupDraft draft, {String? reclaimFrom, String? reclaimCode}) async =>
      const SignupResult(userId: '00000000-0000-4000-8000-000000000000', signedIn: false);

  @override
  Future<void> signIn({required String identifier, required String password}) async =>
      throw const AuthFailure(AuthProblem.invalidCredentials);

  @override
  Future<void> resendConfirmation(String email) async {}

  @override
  Future<void> sendPasswordReset(String email) async {}

  @override
  Future<void> updatePassword(String password) async {}

  @override
  Future<void> signOut() async {}

  @override
  Future<Profile?> currentProfile() async => const Profile(
        username: 'mira.sen',
        fullName: 'Mira Sen',
        isPrivate: false,
        email: 'mira.sen@example.com',
      );
}
