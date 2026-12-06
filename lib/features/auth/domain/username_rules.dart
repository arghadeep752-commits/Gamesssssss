import 'package:flutter/services.dart';

enum UsernameProblem { tooShort, tooLong, characters, needsLetter, periodAtEdge, doublePeriod }

/// The same rules the database enforces, checked on the phone first so people
/// get instant feedback.
abstract final class UsernameRules {
  static const minLength = 3;
  static const maxLength = 30;

  static final _allowed = RegExp(r'^[a-z0-9._]+$');
  static final _letter = RegExp(r'[a-z]');

  static String normalize(String raw) => raw.trim().toLowerCase();

  static UsernameProblem? problem(String username) {
    final u = normalize(username);
    if (u.length < minLength) return UsernameProblem.tooShort;
    if (u.length > maxLength) return UsernameProblem.tooLong;
    if (!_allowed.hasMatch(u)) return UsernameProblem.characters;
    if (!_letter.hasMatch(u)) return UsernameProblem.needsLetter;
    if (u.startsWith('.') || u.endsWith('.')) return UsernameProblem.periodAtEdge;
    if (u.contains('..')) return UsernameProblem.doublePeriod;
    return null;
  }

  static String describe(UsernameProblem problem) => switch (problem) {
        UsernameProblem.tooShort => 'Use at least 3 characters',
        UsernameProblem.tooLong => 'Use 30 characters or fewer',
        UsernameProblem.characters => 'Use only letters, numbers, periods and underscores',
        UsernameProblem.needsLetter => 'Include at least one letter',
        UsernameProblem.periodAtEdge => "Can't start or end with a period",
        UsernameProblem.doublePeriod => "Can't have two periods in a row",
      };

  /// A starting suggestion from someone's name: "Mira Sen" becomes "mira.sen".
  static String suggestFrom(String fullName) {
    final words = fullName
        .toLowerCase()
        .split(RegExp(r'\s+'))
        .map((w) => w.replaceAll(RegExp(r'[^a-z0-9]'), ''))
        .where((w) => w.isNotEmpty)
        .take(3)
        .toList();
    final joined = words.join('.');
    return joined.length > maxLength ? joined.substring(0, maxLength) : joined;
  }
}

/// Lowercases as you type and drops characters usernames can't contain.
class UsernameInputFormatter extends TextInputFormatter {
  static final _disallowed = RegExp(r'[^a-z0-9._]');

  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final cleaned = newValue.text.toLowerCase().replaceAll(_disallowed, '');
    if (cleaned == newValue.text) return newValue;
    final removed = newValue.text.length - cleaned.length;
    final offset = (newValue.selection.end - removed).clamp(0, cleaned.length);
    return TextEditingValue(text: cleaned, selection: TextSelection.collapsed(offset: offset));
  }
}
