import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/field_message.dart';
import '../../ui/naro_page.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';

/// Change the caption of one of your posts. Returns the updated post.
class EditCaptionScreen extends ConsumerStatefulWidget {
  const EditCaptionScreen({super.key, required this.post});

  final Post post;

  @override
  ConsumerState<EditCaptionScreen> createState() => _EditCaptionScreenState();
}

class _EditCaptionScreenState extends ConsumerState<EditCaptionScreen> {
  late final _caption = TextEditingController(text: widget.post.caption);
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _caption.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _caption.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final updated = await ref.read(socialRepositoryProvider).updateCaption(widget.post.id, _caption.text.trim());
      if (mounted) Navigator.of(context).pop(updated);
    } on SocialFailure catch (failure) {
      if (mounted) setState(() => _error = failure.message);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    final changed = _caption.text.trim() != widget.post.caption.trim();
    return NaroPage(
      title: 'Edit caption',
      actions: [TopBarAction(label: 'Save', busy: _saving, onPressed: changed ? _save : null)],
      body: ListView(
        padding: const EdgeInsets.fromLTRB(Space.page, Space.x2, Space.page, Space.x10),
        children: [
          TextField(
            controller: _caption,
            autofocus: true,
            style: t.body,
            minLines: 4,
            maxLines: 12,
            maxLength: 2200,
            enabled: !_saving,
            textCapitalization: TextCapitalization.sentences,
            decoration: const InputDecoration(hintText: 'Write a caption. Use #hashtags and @mentions'),
          ),
          if (_error != null) ...[
            const SizedBox(height: Space.x3),
            FieldMessage.error(_error!),
          ],
        ],
      ),
    );
  }
}
