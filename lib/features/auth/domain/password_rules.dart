/// Result of checking a new password against NARO's rules.
class PasswordCheck {
  const PasswordCheck({
    required this.longEnough,
    required this.lettersAndNumbers,
    required this.notPersonal,
    required this.notCommon,
  });

  final bool longEnough;
  final bool lettersAndNumbers;
  final bool notPersonal;
  final bool notCommon;

  bool get passes => longEnough && lettersAndNumbers && notPersonal && notCommon;
}

abstract final class PasswordRules {
  static const minLength = 8;

  /// bcrypt only reads the first 72 bytes, so longer passwords are refused.
  static const maxLength = 72;

  static final _letter = RegExp(r'[A-Za-z]');
  static final _digit = RegExp(r'\d');

  // The most common choices in public breach lists that would pass the other
  // rules. The server's own checks still apply on top of this.
  static const _common = {
    'password1', 'password12', 'password123', 'passw0rd', 'qwerty123', 'qwerty12',
    'abc12345', 'abcd1234', 'iloveyou1', 'welcome1', 'welcome123', 'admin123',
    'letmein1', '1q2w3e4r', '1qaz2wsx', 'q1w2e3r4', 'zaq12wsx', 'trustno1',
    'football1', 'baseball1', 'monkey123', 'dragon123', 'sunshine1', 'princess1',
    'asdf1234', 'test1234', 'india123', 'naro1234', 'hello123', 'pass1234',
  };

  static PasswordCheck check(String password, {String username = '', String email = ''}) {
    final lower = password.toLowerCase();
    final handle = username.trim().toLowerCase();
    final mailbox = email.trim().toLowerCase().split('@').first;
    final personal = (handle.length >= 3 && lower.contains(handle)) ||
        (mailbox.length >= 3 && lower.contains(mailbox));
    return PasswordCheck(
      longEnough: password.length >= minLength && password.length <= maxLength,
      lettersAndNumbers: _letter.hasMatch(password) && _digit.hasMatch(password),
      notPersonal: !personal,
      notCommon: !_common.contains(lower),
    );
  }
}
