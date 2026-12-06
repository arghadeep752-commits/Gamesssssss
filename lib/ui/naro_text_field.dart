import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../core/theme/naro_colors.dart';
import '../core/theme/naro_text.dart';
import '../core/theme/tokens.dart';
import 'field_message.dart';
import 'naro_icon.dart';

/// A labelled input. The label sits above the field instead of floating
/// inside it; errors turn the border red and appear underneath.
class NaroTextField extends StatefulWidget {
  const NaroTextField({
    super.key,
    required this.label,
    this.controller,
    this.focusNode,
    this.hint,
    this.keyboardType,
    this.textInputAction,
    this.autofillHints,
    this.obscure = false,
    this.inputFormatters,
    this.onChanged,
    this.onSubmitted,
    this.error,
    this.below,
    this.prefixText,
    this.textCapitalization = TextCapitalization.none,
    this.autofocus = false,
    this.enabled = true,
    this.autocorrect = false,
  });

  final String label;
  final TextEditingController? controller;
  final FocusNode? focusNode;
  final String? hint;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final Iterable<String>? autofillHints;

  /// Hides the text and adds a show/hide toggle.
  final bool obscure;
  final List<TextInputFormatter>? inputFormatters;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;

  /// Shown under the field in the error colour.
  final String? error;

  /// Shown under the field when there is no error, like a status or checklist.
  final Widget? below;
  final String? prefixText;
  final TextCapitalization textCapitalization;
  final bool autofocus;
  final bool enabled;
  final bool autocorrect;

  @override
  State<NaroTextField> createState() => _NaroTextFieldState();
}

class _NaroTextFieldState extends State<NaroTextField> {
  late bool _hidden = widget.obscure;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final hasError = widget.error != null;
    final errorBorder = OutlineInputBorder(
      borderRadius: BorderRadius.circular(Radii.control),
      borderSide: BorderSide(color: c.error, width: 1.5),
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ExcludeSemantics(child: Text(widget.label, style: t.label)),
        const SizedBox(height: Space.x2),
        Semantics(
          label: widget.label,
          child: TextField(
            controller: widget.controller,
            focusNode: widget.focusNode,
            style: t.input,
            keyboardType: widget.keyboardType,
            textInputAction: widget.textInputAction,
            autofillHints: widget.autofillHints,
            obscureText: _hidden,
            enableSuggestions: !widget.obscure && widget.autocorrect,
            autocorrect: !widget.obscure && widget.autocorrect,
            inputFormatters: widget.inputFormatters,
            onChanged: widget.onChanged,
            onSubmitted: widget.onSubmitted,
            textCapitalization: widget.textCapitalization,
            autofocus: widget.autofocus,
            enabled: widget.enabled,
            cursorWidth: 1.5,
            decoration: InputDecoration(
              hintText: widget.hint,
              prefixText: widget.prefixText,
              prefixStyle: t.input.copyWith(color: c.textMuted),
              enabledBorder: hasError ? errorBorder : null,
              focusedBorder: hasError ? errorBorder : null,
              suffixIcon: widget.obscure ? _visibilityToggle(c) : null,
              suffixIconConstraints: const BoxConstraints.tightFor(
                width: Sizes.tapTarget,
                height: Sizes.tapTarget,
              ),
            ),
          ),
        ),
        if (hasError) ...[
          const SizedBox(height: Space.x2),
          FieldMessage.error(widget.error!),
        ] else if (widget.below != null) ...[
          const SizedBox(height: Space.x2),
          widget.below!,
        ],
      ],
    );
  }

  Widget _visibilityToggle(NaroColors c) {
    return Semantics(
      button: true,
      label: _hidden ? 'Show password' : 'Hide password',
      excludeSemantics: true,
      onTap: _toggle,
      child: InkResponse(
        onTap: _toggle,
        radius: 22,
        splashFactory: NoSplash.splashFactory,
        child: Center(
          child: NaroIcon(_hidden ? NaroGlyph.eye : NaroGlyph.eyeOff, color: c.textSecondary),
        ),
      ),
    );
  }

  void _toggle() => setState(() => _hidden = !_hidden);
}
