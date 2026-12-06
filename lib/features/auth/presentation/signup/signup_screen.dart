import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/theme/tokens.dart';
import '../../application/auth_session.dart';
import '../../data/auth_repository.dart';
import '../../domain/signup_draft.dart';
import 'signup_steps.dart';

/// Sign-up in five short steps: email, name and username, password,
/// birthday, terms. Nothing is sent until the last step.
class SignupScreen extends ConsumerStatefulWidget {
  const SignupScreen({super.key, this.resume, this.initialStep = 0, this.initialDraft});

  /// Set when someone fixes the email of a sign-up that's waiting for
  /// confirmation. Their other answers are kept.
  final PendingVerification? resume;

  final int initialStep;
  final SignupDraft? initialDraft;

  static const stepCount = 5;

  @override
  ConsumerState<SignupScreen> createState() => _SignupScreenState();
}

class _SignupScreenState extends ConsumerState<SignupScreen> {
  late SignupDraft _draft = widget.initialDraft ??
      widget.resume?.draft?.copyWith(claim: SignupDraft.newClaimCode()) ??
      SignupDraft.start();
  late int _step = widget.initialStep;

  bool _submitting = false;
  String? _submitError;
  String? _emailError;
  String? _usernameError;
  String? _passwordError;

  bool get _resuming => widget.resume?.draft != null;

  void _next(SignupDraft updated) {
    setState(() {
      _draft = updated;
      // Fixing an email after sign-up: the other answers are already in.
      _step = _resuming && _step == 0 ? SignupScreen.stepCount - 1 : _step + 1;
      _submitError = null;
    });
  }

  void _back() {
    if (_step == 0) {
      if (context.canPop()) {
        context.pop();
      } else {
        context.go('/welcome');
      }
      return;
    }
    setState(() => _step = _resuming && _step == SignupScreen.stepCount - 1 ? 0 : _step - 1);
  }

  Future<void> _create() async {
    final repository = ref.read(authRepositoryProvider);
    final resume = widget.resume;
    setState(() {
      _submitting = true;
      _submitError = null;
    });
    try {
      final result = await repository.signUp(
        _draft,
        reclaimFrom: resume?.userId,
        reclaimCode: resume?.claim,
      );
      if (!mounted) return;
      // Projects without email confirmation sign people straight in and the
      // router takes over.
      if (result.signedIn) return;
      ref.read(pendingVerificationProvider.notifier).state = PendingVerification(
        email: _draft.email,
        password: _draft.password,
        userId: result.userId,
        claim: _draft.claim,
        draft: _draft,
      );
      context.go('/verify-email');
    } on AuthFailure catch (failure) {
      if (!mounted) return;
      switch (failure.problem) {
        case AuthProblem.emailInUse:
          setState(() {
            _step = 0;
            _emailError = 'An account with this email already exists. Log in, or use another email.';
          });
        case AuthProblem.emailRefused:
          setState(() {
            _step = 0;
            _emailError = failure.message;
          });
        case AuthProblem.weakPassword:
          setState(() {
            _step = 2;
            _passwordError = failure.message;
          });
        case AuthProblem.signUpRejected:
          // Most often someone took the username a moment ago.
          final status = await _statusOrNull(repository, _draft.username);
          if (!mounted) return;
          if (status != null && status != UsernameStatus.available) {
            setState(() {
              _step = 1;
              _usernameError = '@${_draft.username} was just taken. Try another';
            });
          } else {
            setState(() => _submitError = failure.message);
          }
        default:
          setState(() => _submitError = failure.message);
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<UsernameStatus?> _statusOrNull(AuthRepository repository, String username) async {
    try {
      return await repository.usernameStatus(username);
    } on AuthFailure {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    final label = '${_step + 1} of ${SignupScreen.stepCount}';
    final step = switch (_step) {
      0 => EmailStep(draft: _draft, stepLabel: label, serverError: _emailError, onNext: _next, onBack: _back),
      1 => NameStep(draft: _draft, stepLabel: label, serverError: _usernameError, onNext: _next, onBack: _back),
      2 => PasswordStep(draft: _draft, stepLabel: label, serverError: _passwordError, onNext: _next, onBack: _back),
      3 => BirthdayStep(draft: _draft, stepLabel: label, onNext: _next, onBack: _back),
      _ => TermsStep(
          stepLabel: label,
          submitting: _submitting,
          error: _submitError,
          onSubmit: _create,
          onBack: _back,
        ),
    };

    return PopScope(
      canPop: _step == 0,
      onPopInvokedWithResult: (didPop, result) {
        if (!didPop) _back();
      },
      child: AnimatedSwitcher(
        duration: Motion.page,
        switchInCurve: Motion.ease,
        switchOutCurve: Curves.easeInCubic,
        transitionBuilder: (child, animation) => FadeTransition(
          opacity: animation,
          child: SlideTransition(
            position: Tween<Offset>(begin: const Offset(0.03, 0), end: Offset.zero).animate(animation),
            child: child,
          ),
        ),
        child: KeyedSubtree(key: ValueKey(_step), child: step),
      ),
    );
  }
}
