import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/naro_text.dart';
import '../../../core/theme/tokens.dart';
import '../../../ui/auth_scaffold.dart';
import '../../../ui/field_message.dart';
import '../../../ui/naro_button.dart';
import '../../../ui/naro_text_field.dart';
import '../application/auth_session.dart';
import '../data/auth_repository.dart';
import '../domain/password_rules.dart';

/// Sends a password-reset link. The answer is the same whether or not the
/// email has an account, so nobody can use it to look people up.
class ForgotPasswordScreen extends ConsumerStatefulWidget {
  const ForgotPasswordScreen({super.key, this.initialEmail});

  final String? initialEmail;

  @override
  ConsumerState<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends ConsumerState<ForgotPasswordScreen> {
  static final _shape = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]{2,}$');

  late final _email = TextEditingController(text: widget.initialEmail ?? '');
  bool _busy = false;
  bool _sent = false;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final email = _email.text.trim();
    if (!_shape.hasMatch(email)) {
      setState(() => _error = 'Enter an email like name@example.com');
      return;
    }
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(authRepositoryProvider).sendPasswordReset(email);
      if (mounted) setState(() => _sent = true);
    } on AuthFailure catch (failure) {
      if (mounted) setState(() => _error = failure.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    if (_sent) {
      return AuthScaffold(
        title: 'Check your email',
        children: [
          Text.rich(
            TextSpan(
              style: t.bodySecondary,
              children: [
                const TextSpan(text: 'If an account uses '),
                TextSpan(text: _email.text.trim(), style: t.bodyStrong),
                const TextSpan(text: ', a link to set a new password is on its way. Open it on this phone.'),
              ],
            ),
          ),
          const SizedBox(height: Space.x8),
          NaroButton(label: 'Back to log in', onPressed: () => context.go('/login')),
          const SizedBox(height: Space.x2),
          Center(
            child: NaroLink(
              label: 'Send it again',
              muted: true,
              onPressed: () => setState(() => _sent = false),
            ),
          ),
        ],
      );
    }
    return AuthScaffold(
      title: 'Reset your password',
      subtitle: "Enter the email you signed up with. We'll send a link to set a new password.",
      children: [
        NaroTextField(
          label: 'Email',
          controller: _email,
          keyboardType: TextInputType.emailAddress,
          textInputAction: TextInputAction.send,
          autofillHints: const [AutofillHints.email],
          autofocus: widget.initialEmail == null,
          error: _error,
          onChanged: (_) {
            if (_error != null) setState(() => _error = null);
          },
          onSubmitted: (_) => _send(),
        ),
        const SizedBox(height: Space.x6),
        NaroButton(label: 'Send link', loading: _busy, onPressed: _send),
      ],
    );
  }
}

/// Shown after someone opens a reset link: they're signed in for this one
/// purpose until a new password is saved.
class ResetPasswordScreen extends ConsumerStatefulWidget {
  const ResetPasswordScreen({super.key});

  @override
  ConsumerState<ResetPasswordScreen> createState() => _ResetPasswordScreenState();
}

class _ResetPasswordScreenState extends ConsumerState<ResetPasswordScreen> {
  final _password = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _password.dispose();
    super.dispose();
  }

  PasswordCheck get _check => PasswordRules.check(
        _password.text,
        email: ref.read(supabaseClientProvider).auth.currentUser?.email ?? '',
      );

  Future<void> _save() async {
    if (!_check.passes) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(authRepositoryProvider).updatePassword(_password.text);
      TextInput.finishAutofillContext();
      ref.read(authSessionProvider).finishRecovery();
    } on AuthFailure catch (failure) {
      if (mounted) setState(() => _error = failure.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _cancel() async {
    final session = ref.read(authSessionProvider);
    try {
      await ref.read(authRepositoryProvider).signOut();
    } on AuthFailure {
      // Signed out locally either way.
    }
    session.finishRecovery();
  }

  @override
  Widget build(BuildContext context) {
    final check = _check;
    final typed = _password.text.isNotEmpty;
    return PopScope(
      canPop: false,
      child: AutofillGroup(
        child: AuthScaffold(
          title: 'Set a new password',
          subtitle: "Pick one you haven't used for NARO before.",
          showBack: false,
          footer: Center(child: NaroLink(label: 'Cancel and log out', muted: true, onPressed: _cancel)),
          children: [
            NaroTextField(
              label: 'New password',
              controller: _password,
              obscure: true,
              autofocus: true,
              textInputAction: TextInputAction.done,
              autofillHints: const [AutofillHints.newPassword],
              inputFormatters: [LengthLimitingTextInputFormatter(PasswordRules.maxLength)],
              error: _error,
              onChanged: (_) => setState(() => _error = null),
              onSubmitted: (_) => _save(),
              below: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  ChecklistItem(label: 'At least 8 characters', met: check.longEnough),
                  ChecklistItem(label: 'Letters and numbers', met: check.lettersAndNumbers),
                  ChecklistItem(label: "Doesn't contain your email", met: typed && check.notPersonal),
                  if (!check.notCommon) ...[
                    const SizedBox(height: Space.x1),
                    const FieldMessage.error('Too common. Pick something harder to guess'),
                  ],
                ],
              ),
            ),
            const SizedBox(height: Space.x6),
            NaroButton(label: 'Save password', loading: _busy, onPressed: check.passes ? _save : null),
          ],
        ),
      ),
    );
  }
}
