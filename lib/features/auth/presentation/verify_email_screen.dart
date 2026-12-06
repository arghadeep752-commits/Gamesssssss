import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/naro_colors.dart';
import '../../../core/theme/naro_text.dart';
import '../../../core/theme/tokens.dart';
import '../../../ui/auth_scaffold.dart';
import '../../../ui/field_message.dart';
import '../../../ui/naro_button.dart';
import '../../../ui/time_ring.dart';
import '../application/auth_session.dart';
import '../data/auth_repository.dart';

/// Waits for the person to confirm their email. Opening the link on this
/// phone signs them in by itself; the button covers links opened elsewhere.
class VerifyEmailScreen extends ConsumerStatefulWidget {
  const VerifyEmailScreen({super.key});

  static const resendAfter = Duration(seconds: 60);

  @override
  ConsumerState<VerifyEmailScreen> createState() => _VerifyEmailScreenState();
}

class _VerifyEmailScreenState extends ConsumerState<VerifyEmailScreen> with SingleTickerProviderStateMixin {
  // An email was just sent, so the first resend waits a minute.
  late final AnimationController _cooldown = AnimationController(
    vsync: this,
    duration: VerifyEmailScreen.resendAfter,
  )..forward();

  bool _checking = false;
  bool _resending = false;
  String? _message;
  FieldTone _tone = FieldTone.neutral;

  @override
  void dispose() {
    _cooldown.dispose();
    super.dispose();
  }

  Future<void> _confirmed() async {
    final pending = ref.read(pendingVerificationProvider);
    if (pending == null) return;
    setState(() {
      _checking = true;
      _message = null;
    });
    try {
      await ref.read(authRepositoryProvider).signIn(identifier: pending.email, password: pending.password);
      ref.read(pendingVerificationProvider.notifier).state = null;
    } on AuthFailure catch (failure) {
      if (!mounted) return;
      setState(() {
        _tone = FieldTone.negative;
        _message = failure.problem == AuthProblem.emailNotConfirmed
            ? 'Not confirmed yet. Open the link in the email, then try again.'
            : failure.message;
      });
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  Future<void> _resend() async {
    final pending = ref.read(pendingVerificationProvider);
    if (pending == null) return;
    setState(() {
      _resending = true;
      _message = null;
    });
    try {
      await ref.read(authRepositoryProvider).resendConfirmation(pending.email);
      if (!mounted) return;
      _cooldown.forward(from: 0);
      setState(() {
        _tone = FieldTone.positive;
        _message = 'Sent. Check your inbox and spam folder';
      });
    } on AuthFailure catch (failure) {
      if (!mounted) return;
      setState(() {
        _tone = FieldTone.negative;
        _message = failure.message;
      });
    } finally {
      if (mounted) setState(() => _resending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    final pending = ref.watch(pendingVerificationProvider);

    return AuthScaffold(
      title: 'Check your email',
      onBack: () => context.go('/welcome'),
      children: [
        if (pending == null)
          Text('Open the link we sent to confirm your account, then log in.', style: t.bodySecondary)
        else
          Text.rich(
            TextSpan(
              style: t.bodySecondary,
              children: [
                const TextSpan(text: 'We sent a link to '),
                TextSpan(text: pending.email, style: t.bodyStrong),
                const TextSpan(text: '. Open it on this phone to confirm your account.'),
              ],
            ),
          ),
        const SizedBox(height: Space.x6),
        if (pending != null) _ResendRow(cooldown: _cooldown, sending: _resending, onResend: _resend),
        if (_message != null) ...[
          const SizedBox(height: Space.x3),
          FieldMessage(_message!, tone: _tone),
        ],
        const SizedBox(height: Space.x6),
        if (pending == null)
          NaroButton(label: 'Log in', onPressed: () => context.go('/login'))
        else
          NaroButton(label: "I've confirmed my email", loading: _checking, onPressed: _confirmed),
        if (pending?.draft != null) ...[
          const SizedBox(height: Space.x2),
          Center(
            child: NaroLink(
              label: 'Use a different email',
              muted: true,
              onPressed: () => context.go('/signup', extra: pending),
            ),
          ),
        ],
      ],
    );
  }
}

/// The 24-hour ring, counting down a one-minute wait before another email.
class _ResendRow extends StatelessWidget {
  const _ResendRow({required this.cooldown, required this.sending, required this.onResend});

  final AnimationController cooldown;
  final bool sending;
  final VoidCallback onResend;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    return AnimatedBuilder(
      animation: cooldown,
      builder: (context, _) {
        final left = 1 - cooldown.value;
        final waiting = cooldown.isAnimating && left > 0;
        final seconds = (left * VerifyEmailScreen.resendAfter.inSeconds).ceil();
        return SizedBox(
          height: Sizes.tapTarget,
          child: Row(
            children: [
              if (waiting) ...[
                TimeRing(remaining: left, color: c.textPrimary, trackColor: c.hairline, size: 20, strokeWidth: 2),
                const SizedBox(width: Space.x3),
                Text(
                  'You can resend in 0:${seconds.toString().padLeft(2, '0')}',
                  style: t.caption.merge(t.tabular),
                ),
              ] else
                NaroLink(label: sending ? 'Sending' : 'Resend email', onPressed: sending ? null : onResend),
            ],
          ),
        );
      },
    );
  }
}
