import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/theme/naro_colors.dart';
import '../../../../core/theme/naro_text.dart';
import '../../../../core/theme/tokens.dart';
import '../../../../ui/auth_scaffold.dart';
import '../../../../ui/field_message.dart';
import '../../../../ui/naro_button.dart';
import '../../../../ui/naro_icon.dart';
import '../../../../ui/naro_text_field.dart';
import '../../data/auth_repository.dart';
import '../../domain/password_rules.dart';
import '../../domain/signup_draft.dart';
import '../../domain/username_rules.dart';

typedef DraftCallback = void Function(SignupDraft draft);

/// "Already have an account? Log in" under the first steps.
class _HaveAccount extends StatelessWidget {
  const _HaveAccount();

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Text('Already have an account?', style: NaroText.of(context).bodySecondary),
        const SizedBox(width: Space.x1),
        NaroLink(label: 'Log in', onPressed: () => context.pushReplacement('/login')),
      ],
    );
  }
}

// Step 1 -------------------------------------------------------------------

class EmailStep extends StatefulWidget {
  const EmailStep({
    super.key,
    required this.draft,
    required this.stepLabel,
    required this.onNext,
    required this.onBack,
    this.serverError,
  });

  final SignupDraft draft;
  final String stepLabel;
  final DraftCallback onNext;
  final VoidCallback onBack;
  final String? serverError;

  @override
  State<EmailStep> createState() => _EmailStepState();
}

class _EmailStepState extends State<EmailStep> {
  static final _shape = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]{2,}$');

  late final _controller = TextEditingController(text: widget.draft.email);
  String? _error;
  bool _edited = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _submit() {
    final email = _controller.text.trim();
    if (!_shape.hasMatch(email)) {
      setState(() => _error = 'Enter an email like name@example.com');
      return;
    }
    widget.onNext(widget.draft.copyWith(email: email));
  }

  @override
  Widget build(BuildContext context) {
    return AuthScaffold(
      stepLabel: widget.stepLabel,
      title: "What's your email?",
      subtitle: "You'll use it to log in. We'll send a link to confirm it.",
      onBack: widget.onBack,
      footer: const _HaveAccount(),
      children: [
        NaroTextField(
          label: 'Email',
          controller: _controller,
          keyboardType: TextInputType.emailAddress,
          textInputAction: TextInputAction.next,
          autofillHints: const [AutofillHints.email],
          autofocus: true,
          error: _error ?? (_edited ? null : widget.serverError),
          onChanged: (_) => setState(() {
            _error = null;
            _edited = true;
          }),
          onSubmitted: (_) => _submit(),
        ),
        const SizedBox(height: Space.x6),
        NaroButton(label: 'Next', onPressed: _submit),
      ],
    );
  }
}

// Step 2 -------------------------------------------------------------------

enum _Availability { idle, checking, available, taken, unavailable, invalid, offline, failed }

class NameStep extends ConsumerStatefulWidget {
  const NameStep({
    super.key,
    required this.draft,
    required this.stepLabel,
    required this.onNext,
    required this.onBack,
    this.serverError,
  });

  final SignupDraft draft;
  final String stepLabel;
  final DraftCallback onNext;
  final VoidCallback onBack;

  /// For example "was just taken" after the final step.
  final String? serverError;

  @override
  ConsumerState<NameStep> createState() => _NameStepState();
}

class _NameStepState extends ConsumerState<NameStep> {
  late final _name = TextEditingController(text: widget.draft.fullName);
  late final _username = TextEditingController(text: widget.draft.username);
  late bool _usernameTouched = widget.draft.username.isNotEmpty;

  _Availability _availability = _Availability.idle;
  UsernameProblem? _problem;
  String? _nameError;
  bool _serverErrorDismissed = false;
  Timer? _debounce;
  int _request = 0;

  @override
  void initState() {
    super.initState();
    // Coming back to this step: re-check the username that was chosen.
    if (_username.text.isNotEmpty && widget.serverError == null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _schedule(_username.text, immediate: true);
      });
    }
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _name.dispose();
    _username.dispose();
    super.dispose();
  }

  String get _handle => UsernameRules.normalize(_username.text);

  void _onNameChanged(String value) {
    setState(() => _nameError = null);
    if (_usernameTouched) return;
    final suggestion = UsernameRules.suggestFrom(value);
    _username.value = TextEditingValue(
      text: suggestion,
      selection: TextSelection.collapsed(offset: suggestion.length),
    );
    _schedule(suggestion);
  }

  void _onUsernameChanged(String value) {
    _usernameTouched = true;
    _serverErrorDismissed = true;
    _schedule(value);
  }

  void _schedule(String raw, {bool immediate = false}) {
    _debounce?.cancel();
    final handle = UsernameRules.normalize(raw);
    _request++;
    if (handle.isEmpty) {
      setState(() {
        _availability = _Availability.idle;
        _problem = null;
      });
      return;
    }
    final problem = UsernameRules.problem(handle);
    if (problem != null) {
      setState(() {
        _availability = _Availability.invalid;
        _problem = problem;
      });
      return;
    }
    setState(() {
      _availability = _Availability.checking;
      _problem = null;
    });
    _debounce = Timer(immediate ? Duration.zero : const Duration(milliseconds: 400), () => _check(handle));
  }

  Future<void> _check(String handle) async {
    final request = ++_request;
    try {
      final status = await ref.read(authRepositoryProvider).usernameStatus(handle);
      if (!mounted || request != _request) return;
      setState(() {
        _availability = switch (status) {
          UsernameStatus.available => _Availability.available,
          UsernameStatus.taken => _Availability.taken,
          UsernameStatus.unavailable => _Availability.unavailable,
          UsernameStatus.invalid => _Availability.invalid,
        };
        if (status == UsernameStatus.invalid) _problem = UsernameRules.problem(handle) ?? UsernameProblem.characters;
      });
    } on AuthFailure catch (failure) {
      if (!mounted || request != _request) return;
      setState(() => _availability =
          failure.problem == AuthProblem.offline ? _Availability.offline : _Availability.failed);
    }
  }

  String? get _usernameError {
    if (!_serverErrorDismissed && widget.serverError != null) return widget.serverError;
    return switch (_availability) {
      _Availability.taken => '@$_handle is taken',
      _Availability.unavailable => "@$_handle isn't available",
      _Availability.invalid => UsernameRules.describe(_problem ?? UsernameProblem.characters),
      _Availability.offline => "Couldn't check. No connection",
      _Availability.failed => "Couldn't check right now. Try again",
      _ => null,
    };
  }

  Widget get _usernameStatus => switch (_availability) {
        _Availability.checking => const FieldMessage('Checking availability'),
        _Availability.available => FieldMessage('@$_handle is available', tone: FieldTone.positive),
        _ => const FieldMessage('Letters, numbers, periods and underscores'),
      };

  void _submit() {
    final name = _name.text.trim();
    if (name.isEmpty) {
      setState(() => _nameError = 'Enter your name');
      return;
    }
    if (_availability != _Availability.available) return;
    widget.onNext(widget.draft.copyWith(fullName: name, username: _handle));
  }

  @override
  Widget build(BuildContext context) {
    final ready = _availability == _Availability.available && _name.text.trim().isNotEmpty;
    return AuthScaffold(
      stepLabel: widget.stepLabel,
      title: 'Choose a username',
      subtitle: 'People can find you by your name and username. You can change both later.',
      onBack: widget.onBack,
      children: [
        NaroTextField(
          label: 'Full name',
          controller: _name,
          textInputAction: TextInputAction.next,
          textCapitalization: TextCapitalization.words,
          autofillHints: const [AutofillHints.name],
          inputFormatters: [LengthLimitingTextInputFormatter(60)],
          autofocus: widget.draft.fullName.isEmpty,
          error: _nameError,
          onChanged: _onNameChanged,
        ),
        const SizedBox(height: Space.x4),
        NaroTextField(
          label: 'Username',
          controller: _username,
          prefixText: '@',
          textInputAction: TextInputAction.done,
          autofillHints: const [AutofillHints.newUsername],
          inputFormatters: [
            UsernameInputFormatter(),
            LengthLimitingTextInputFormatter(UsernameRules.maxLength),
          ],
          error: _usernameError,
          below: _usernameStatus,
          onChanged: _onUsernameChanged,
          onSubmitted: (_) => _submit(),
        ),
        const SizedBox(height: Space.x6),
        NaroButton(label: 'Next', onPressed: ready ? _submit : null),
      ],
    );
  }
}

// Step 3 -------------------------------------------------------------------

class PasswordStep extends StatefulWidget {
  const PasswordStep({
    super.key,
    required this.draft,
    required this.stepLabel,
    required this.onNext,
    required this.onBack,
    this.serverError,
  });

  final SignupDraft draft;
  final String stepLabel;
  final DraftCallback onNext;
  final VoidCallback onBack;
  final String? serverError;

  @override
  State<PasswordStep> createState() => _PasswordStepState();
}

class _PasswordStepState extends State<PasswordStep> {
  late final _controller = TextEditingController(text: widget.draft.password);
  bool _edited = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  PasswordCheck get _check => PasswordRules.check(
        _controller.text,
        username: widget.draft.username,
        email: widget.draft.email,
      );

  void _submit() {
    if (!_check.passes) return;
    widget.onNext(widget.draft.copyWith(password: _controller.text));
  }

  @override
  Widget build(BuildContext context) {
    final check = _check;
    final typed = _controller.text.isNotEmpty;
    return AuthScaffold(
      stepLabel: widget.stepLabel,
      title: 'Create a password',
      subtitle: "You'll use it with your email or username to log in.",
      onBack: widget.onBack,
      children: [
        NaroTextField(
          label: 'Password',
          controller: _controller,
          obscure: true,
          autofocus: true,
          textInputAction: TextInputAction.done,
          autofillHints: const [AutofillHints.newPassword],
          inputFormatters: [LengthLimitingTextInputFormatter(PasswordRules.maxLength)],
          error: _edited ? null : widget.serverError,
          onChanged: (_) => setState(() => _edited = true),
          onSubmitted: (_) => _submit(),
          below: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              ChecklistItem(label: 'At least 8 characters', met: check.longEnough),
              ChecklistItem(label: 'Letters and numbers', met: check.lettersAndNumbers),
              ChecklistItem(label: "Doesn't contain your username or email", met: typed && check.notPersonal),
              if (!check.notCommon) ...[
                const SizedBox(height: Space.x1),
                const FieldMessage.error('Too common. Pick something harder to guess'),
              ],
            ],
          ),
        ),
        const SizedBox(height: Space.x6),
        NaroButton(label: 'Next', onPressed: check.passes ? _submit : null),
      ],
    );
  }
}

// Step 4 -------------------------------------------------------------------

class BirthdayStep extends StatefulWidget {
  const BirthdayStep({
    super.key,
    required this.draft,
    required this.stepLabel,
    required this.onNext,
    required this.onBack,
  });

  final SignupDraft draft;
  final String stepLabel;
  final DraftCallback onNext;
  final VoidCallback onBack;

  @override
  State<BirthdayStep> createState() => _BirthdayStepState();
}

class _BirthdayStepState extends State<BirthdayStep> {
  late DateTime? _birth = widget.draft.dateOfBirth;

  DateTime get _today {
    final now = DateTime.now();
    return DateTime(now.year, now.month, now.day);
  }

  Future<void> _pick() async {
    final today = _today;
    final picked = await showDatePicker(
      context: context,
      initialDate: _birth ?? DateTime(today.year - 18, today.month, today.day),
      firstDate: DateTime(today.year - 120),
      lastDate: today,
      initialDatePickerMode: DatePickerMode.year,
      helpText: 'Date of birth',
      fieldLabelText: 'Date of birth',
      cancelText: 'Cancel',
      confirmText: 'Done',
    );
    if (picked != null) setState(() => _birth = picked);
  }

  @override
  Widget build(BuildContext context) {
    final birth = _birth;
    final age = birth == null ? null : ageInYears(birth, _today);
    final tooYoung = age != null && age < minimumAge;

    return AuthScaffold(
      stepLabel: widget.stepLabel,
      title: "When's your birthday?",
      subtitle: "It keeps NARO age-appropriate and won't show on your profile.",
      onBack: widget.onBack,
      children: [
        _DateField(
          label: 'Date of birth',
          value: birth == null ? null : formatLongDate(birth),
          placeholder: 'Select a date',
          invalid: tooYoung,
          onTap: _pick,
        ),
        const SizedBox(height: Space.x2),
        if (tooYoung)
          const FieldMessage.error('You need to be at least 13 to use NARO')
        else if (age != null)
          FieldMessage(age < 18 ? '$age years old. Your account will start as private' : '$age years old')
        else
          const FieldMessage('You need to be at least 13'),
        const SizedBox(height: Space.x6),
        NaroButton(
          label: 'Next',
          onPressed: birth != null && !tooYoung ? () => widget.onNext(widget.draft.copyWith(dateOfBirth: birth)) : null,
        ),
      ],
    );
  }
}

/// Looks like a text field, opens the date picker.
class _DateField extends StatelessWidget {
  const _DateField({
    required this.label,
    required this.value,
    required this.placeholder,
    required this.invalid,
    required this.onTap,
  });

  final String label;
  final String? value;
  final String placeholder;
  final bool invalid;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final radius = BorderRadius.circular(Radii.control);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ExcludeSemantics(child: Text(label, style: t.label)),
        const SizedBox(height: Space.x2),
        Semantics(
          button: true,
          label: '$label, ${value ?? 'not set'}',
          excludeSemantics: true,
          onTap: onTap,
          child: Material(
            color: c.surface,
            shape: RoundedRectangleBorder(
              borderRadius: radius,
              side: BorderSide(color: invalid ? c.error : c.hairline, width: invalid ? 1.5 : 1),
            ),
            child: InkWell(
              onTap: onTap,
              borderRadius: radius,
              splashFactory: NoSplash.splashFactory,
              child: SizedBox(
                height: Sizes.field,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: Space.x4),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          value ?? placeholder,
                          style: t.input.copyWith(color: value == null ? c.textMuted : c.textPrimary),
                        ),
                      ),
                      NaroIcon(NaroGlyph.chevronRight, color: c.textSecondary),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

// Step 5 -------------------------------------------------------------------

class TermsStep extends StatelessWidget {
  const TermsStep({
    super.key,
    required this.stepLabel,
    required this.submitting,
    required this.onSubmit,
    required this.onBack,
    this.error,
  });

  final String stepLabel;
  final bool submitting;
  final VoidCallback onSubmit;
  final VoidCallback onBack;
  final String? error;

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    return AuthScaffold(
      stepLabel: stepLabel,
      title: "Agree to NARO's terms",
      onBack: onBack,
      children: [
        Text(
          "By creating an account you agree to the Terms of Service and Community Guidelines, "
          "and confirm you've read the Privacy Policy.",
          style: t.bodySecondary,
        ),
        const SizedBox(height: Space.x3),
        Text(
          'Your date of birth stays private. Accounts of people under 18 start as private.',
          style: t.bodySecondary,
        ),
        const SizedBox(height: Space.x6),
        const LegalLinks(),
        if (error != null) ...[
          const SizedBox(height: Space.x4),
          FieldMessage.error(error!),
        ],
        const SizedBox(height: Space.x6),
        NaroButton(label: 'Agree and create account', loading: submitting, onPressed: onSubmit),
      ],
    );
  }
}

/// Terms, Privacy Policy and Community Guidelines as a short list.
class LegalLinks extends StatelessWidget {
  const LegalLinks({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    const docs = [
      ('Terms of Service', '/legal/terms'),
      ('Privacy Policy', '/legal/privacy'),
      ('Community Guidelines', '/legal/guidelines'),
    ];
    return DecoratedBox(
      decoration: BoxDecoration(
        border: Border.all(color: c.hairline),
        borderRadius: BorderRadius.circular(Radii.control),
      ),
      child: Column(
        children: [
          for (var i = 0; i < docs.length; i++) ...[
            if (i > 0) Divider(height: 1, thickness: 1, color: c.hairline),
            _LegalRow(label: docs[i].$1, onTap: () => context.push(docs[i].$2)),
          ],
        ],
      ),
    );
  }
}

class _LegalRow extends StatelessWidget {
  const _LegalRow({required this.label, required this.onTap});

  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    return Semantics(
      button: true,
      label: label,
      excludeSemantics: true,
      onTap: onTap,
      child: InkWell(
        onTap: onTap,
        splashFactory: NoSplash.splashFactory,
        child: SizedBox(
          height: Sizes.field,
          child: Padding(
            padding: const EdgeInsets.only(left: Space.x4, right: Space.x3),
            child: Row(
              children: [
                Expanded(child: Text(label, style: NaroText.of(context).body)),
                NaroIcon(NaroGlyph.chevronRight, color: c.textMuted),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
