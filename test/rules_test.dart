import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:naro/app/router.dart';
import 'package:naro/features/auth/data/auth_repository.dart';
import 'package:naro/features/auth/domain/password_rules.dart';
import 'package:naro/features/auth/domain/signup_draft.dart';
import 'package:naro/features/auth/domain/username_rules.dart';

void main() {
  group('Username rules', () {
    test('accept letters, numbers, periods and underscores', () {
      expect(UsernameRules.problem('mira.sen'), isNull);
      expect(UsernameRules.problem('mira_sen_02'), isNull);
      expect(UsernameRules.problem('Mira.Sen'), isNull, reason: 'normalised to lowercase');
    });

    test('match the database rules', () {
      expect(UsernameRules.problem('ab'), UsernameProblem.tooShort);
      expect(UsernameRules.problem('a' * 31), UsernameProblem.tooLong);
      expect(UsernameRules.problem('mira-sen'), UsernameProblem.characters);
      expect(UsernameRules.problem('12345'), UsernameProblem.needsLetter);
      expect(UsernameRules.problem('.mira'), UsernameProblem.periodAtEdge);
      expect(UsernameRules.problem('mira.'), UsernameProblem.periodAtEdge);
      expect(UsernameRules.problem('mi..ra'), UsernameProblem.doublePeriod);
    });

    test('suggest a handle from a name', () {
      expect(UsernameRules.suggestFrom('Mira Sen'), 'mira.sen');
      expect(UsernameRules.suggestFrom('  Arjun   K. Das '), 'arjun.k.das');
      expect(UsernameRules.suggestFrom('Ánanya'), 'nanya');
    });

    test('formatter lowercases and drops other characters', () {
      final formatter = UsernameInputFormatter();
      final result = formatter.formatEditUpdate(
        TextEditingValue.empty,
        const TextEditingValue(text: 'Mira Sen!', selection: TextSelection.collapsed(offset: 9)),
      );
      expect(result.text, 'mirasen');
      expect(result.selection.baseOffset, 7);
    });
  });

  group('Password rules', () {
    test('need 8 characters with letters and numbers', () {
      expect(PasswordRules.check('kettle42').passes, isTrue);
      expect(PasswordRules.check('kettle4').longEnough, isFalse);
      expect(PasswordRules.check('kettleriver').lettersAndNumbers, isFalse);
      expect(PasswordRules.check('12345678').lettersAndNumbers, isFalse);
    });

    test('refuse the username, the email and common choices', () {
      expect(PasswordRules.check('mira.sen99', username: 'mira.sen').notPersonal, isFalse);
      expect(PasswordRules.check('mirasen2026', email: 'mirasen@example.com').notPersonal, isFalse);
      expect(PasswordRules.check('Password123').notCommon, isFalse);
    });
  });

  group('Birthdays', () {
    test('count whole years', () {
      expect(ageInYears(DateTime(2013, 12, 6), DateTime(2026, 12, 6)), 13);
      expect(ageInYears(DateTime(2013, 12, 7), DateTime(2026, 12, 6)), 12);
      expect(ageInYears(DateTime(1998, 4, 17), DateTime(2026, 12, 6)), 28);
    });

    test('format for people and for the database', () {
      expect(formatLongDate(DateTime(1998, 4, 17)), '17 April 1998');
      expect(isoDate(DateTime(1998, 4, 7)), '1998-04-07');
    });

    test('claim codes are long and different every time', () {
      final a = SignupDraft.newClaimCode();
      final b = SignupDraft.newClaimCode();
      expect(a.length, 32);
      expect(a, isNot(b));
    });
  });

  group('Router', () {
    String? go(String location, {bool signedIn = false, bool recovering = false}) =>
        authRedirect(signedIn: signedIn, recovering: recovering, location: location);

    test('signed-out people stay on the welcome and auth screens', () {
      expect(go('/'), '/welcome');
      expect(go('/login'), isNull);
      expect(go('/signup'), isNull);
      expect(go('/legal/terms'), isNull);
      expect(go('/reset-password'), '/welcome');
    });

    test('signed-in people skip the auth screens', () {
      expect(go('/', signedIn: true), isNull);
      expect(go('/login', signedIn: true), '/');
      expect(go('/welcome', signedIn: true), '/');
    });

    test('signed-in people reach every part of the app', () {
      for (final location in [
        '/explore',
        '/nano',
        '/profile',
        '/p/7d3c',
        '/u/mira.sen',
        '/u/mira.sen/followers',
        '/tag/sunset',
        '/create/post',
        '/notifications',
        '/requests',
        '/messages',
        '/messages/new',
        '/messages/7d3c',
        '/settings',
        '/settings/edit-profile',
        '/settings/blocked',
      ]) {
        expect(go(location, signedIn: true), isNull, reason: location);
      }
    });

    test('the app needs a session', () {
      expect(go('/u/mira.sen'), '/welcome');
      expect(go('/messages/7d3c'), '/welcome');
      expect(go('/create/nano'), '/welcome');
    });

    test('a password reset link leads only to the new-password screen', () {
      expect(go('/', signedIn: true, recovering: true), '/reset-password');
      expect(go('/reset-password', signedIn: true, recovering: true), isNull);
    });

    test('unknown places fall back home', () {
      expect(go('/auth-callback'), '/');
      expect(go('/explorer', signedIn: true), '/');
      expect(go('/nanosaurus', signedIn: true), '/');
    });
  });

  group('Errors', () {
    test('network problems read as offline', () {
      expect(mapAuthError(Exception('SocketException: Failed host lookup')).problem, AuthProblem.offline);
    });

    test('nothing raw reaches people', () {
      expect(mapAuthError(StateError('boom')).message, 'Something went wrong. Please try again.');
    });
  });
}
