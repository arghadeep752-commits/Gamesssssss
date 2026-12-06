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

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _identifier = TextEditingController();
  final _password = TextEditingController();
  final _passwordFocus = FocusNode();

  bool _busy = false;
  String? _identifierError;
  String? _passwordError;
  String? _formError;

  @override
  void initState() {
    super.initState();
    // A confirmation or reset link that failed lands here with a reason.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final session = ref.read(authSessionProvider);
      final problem = session.linkProblem;
      if (problem != null) {
        session.clearLinkProblem();
        setState(() => _formError = problem);
      }
    });
  }

  @override
  void dispose() {
    _identifier.dispose();
    _password.dispose();
    _passwordFocus.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final identifier = _identifier.text.trim();
    final password = _password.text;
    setState(() {
      _identifierError = identifier.isEmpty ? 'Enter your email or username' : null;
      _passwordError = password.isEmpty ? 'Enter your password' : null;
      _formError = null;
    });
    if (_identifierError != null || _passwordError != null) return;

    FocusScope.of(context).unfocus();
    setState(() => _busy = true);
    try {
      await ref.read(authRepositoryProvider).signIn(identifier: identifier, password: password);
      TextInput.finishAutofillContext();
      // The router moves on as soon as the session arrives.
    } on AuthFailure catch (failure) {
      if (!mounted) return;
      final email = failure.email;
      if (failure.problem == AuthProblem.emailNotConfirmed && email != null) {
        ref.read(pendingVerificationProvider.notifier).state =
            PendingVerification(email: email, password: password);
        context.push('/verify-email');
        return;
      }
      setState(() => _formError = failure.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);

    return AutofillGroup(
      child: AuthScaffold(
        title: 'Log in',
        subtitle: 'Use your email or username',
        children: [
          NaroTextField(
            label: 'Email or username',
            controller: _identifier,
            keyboardType: TextInputType.emailAddress,
            textInputAction: TextInputAction.next,
            autofillHints: const [AutofillHints.username, AutofillHints.email],
            error: _identifierError,
            onChanged: (_) {
              if (_identifierError != null) setState(() => _identifierError = null);
            },
            onSubmitted: (_) => _passwordFocus.requestFocus(),
          ),
          const SizedBox(height: Space.x4),
          NaroTextField(
            label: 'Password',
            controller: _password,
            focusNode: _passwordFocus,
            obscure: true,
            textInputAction: TextInputAction.done,
            autofillHints: const [AutofillHints.password],
            error: _passwordError,
            onChanged: (_) {
              if (_passwordError != null) setState(() => _passwordError = null);
            },
            onSubmitted: (_) => _submit(),
          ),
          Align(
            alignment: Alignment.centerRight,
            child: NaroLink(
              label: 'Forgot password?',
              muted: true,
              onPressed: () {
                final typed = _identifier.text.trim();
                context.push('/forgot-password', extra: typed.contains('@') ? typed : null);
              },
            ),
          ),
          if (_formError != null) ...[
            const SizedBox(height: Space.x1),
            FieldMessage.error(_formError!),
          ],
          const SizedBox(height: Space.x6),
          NaroButton(label: 'Log in', loading: _busy, onPressed: _submit),
        ],
        footer: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text('New to NARO?', style: t.bodySecondary),
            const SizedBox(width: Space.x1),
            NaroLink(label: 'Create account', onPressed: () => context.pushReplacement('/signup')),
          ],
        ),
      ),
    );
  }
}
