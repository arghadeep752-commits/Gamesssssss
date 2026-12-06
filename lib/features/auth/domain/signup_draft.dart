import 'dart:math';

import 'package:flutter/foundation.dart';

/// What someone has entered so far in sign-up. Lives only in memory.
@immutable
class SignupDraft {
  const SignupDraft({
    this.email = '',
    this.fullName = '',
    this.username = '',
    this.password = '',
    this.dateOfBirth,
    required this.claim,
  });

  factory SignupDraft.start() => SignupDraft(claim: newClaimCode());

  final String email;
  final String fullName;
  final String username;
  final String password;
  final DateTime? dateOfBirth;

  /// One-time code sent with the sign-up. If the person fixes a mistyped email
  /// and signs up again, it proves the first attempt was theirs, so their
  /// username moves to the new account.
  final String claim;

  SignupDraft copyWith({
    String? email,
    String? fullName,
    String? username,
    String? password,
    DateTime? dateOfBirth,
    String? claim,
  }) {
    return SignupDraft(
      email: email ?? this.email,
      fullName: fullName ?? this.fullName,
      username: username ?? this.username,
      password: password ?? this.password,
      dateOfBirth: dateOfBirth ?? this.dateOfBirth,
      claim: claim ?? this.claim,
    );
  }

  static String newClaimCode() {
    const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
    final random = Random.secure();
    return List.generate(32, (_) => alphabet[random.nextInt(alphabet.length)]).join();
  }
}

/// Whole years between [birth] and [today].
int ageInYears(DateTime birth, DateTime today) {
  var years = today.year - birth.year;
  final beforeBirthday =
      today.month < birth.month || (today.month == birth.month && today.day < birth.day);
  if (beforeBirthday) years--;
  return years;
}

const minimumAge = 13;

const _months = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/// "17 April 1998".
String formatLongDate(DateTime date) => '${date.day} ${_months[date.month - 1]} ${date.year}';

/// "1998-04-17", the format the database expects.
String isoDate(DateTime date) =>
    '${date.year.toString().padLeft(4, '0')}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';
