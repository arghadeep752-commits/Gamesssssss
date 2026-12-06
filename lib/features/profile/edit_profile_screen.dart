import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';

import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/field_message.dart';
import '../../ui/naro_page.dart';
import '../../ui/naro_text_field.dart';
import '../../ui/social_widgets.dart';
import '../auth/data/auth_repository.dart';
import '../auth/domain/username_rules.dart';
import '../feed/post_menu.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';
import '../social/data/uploader.dart';

/// Change your photo, name, username, bio, link and privacy.
class EditProfileScreen extends ConsumerStatefulWidget {
  const EditProfileScreen({super.key});

  @override
  ConsumerState<EditProfileScreen> createState() => _EditProfileScreenState();
}

class _EditProfileScreenState extends ConsumerState<EditProfileScreen> {
  final _name = TextEditingController();
  final _username = TextEditingController();
  final _bio = TextEditingController();
  final _website = TextEditingController();
  ProfileDetail? _original;
  bool _private = false;
  String? _avatarFile;
  bool _loading = true;
  bool _saving = false;
  double? _progress;
  String? _loadError;
  String? _formError;
  String? _usernameError;
  String? _usernameNote;
  String? _websiteError;
  Timer? _check;
  int _checkRun = 0;
  MediaUpload? _upload;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _check?.cancel();
    _upload?.cancel();
    _name.dispose();
    _username.dispose();
    _bio.dispose();
    _website.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _loadError = null;
    });
    try {
      final repo = ref.read(socialRepositoryProvider);
      final profile = await repo.profile(id: repo.currentUserId);
      if (!mounted) return;
      if (profile == null) {
        setState(() => _loadError = "Couldn't find your profile");
        return;
      }
      _original = profile;
      _name.text = profile.card.fullName;
      _username.text = profile.card.username;
      _bio.text = profile.bio;
      _website.text = profile.website;
      _private = profile.card.isPrivate;
    } on SocialFailure catch (failure) {
      if (mounted) setState(() => _loadError = failure.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _onUsername(String value) {
    _check?.cancel();
    final username = UsernameRules.normalize(value);
    setState(() {
      _usernameError = null;
      _usernameNote = null;
    });
    if (username == _original?.card.username) return;
    final problem = UsernameRules.problem(username);
    if (problem != null) {
      setState(() => _usernameError = UsernameRules.describe(problem));
      return;
    }
    final run = ++_checkRun;
    _check = Timer(const Duration(milliseconds: 400), () async {
      try {
        final status = await ref.read(authRepositoryProvider).usernameStatus(username);
        if (!mounted || run != _checkRun) return;
        setState(() {
          switch (status) {
            case UsernameStatus.available:
              _usernameNote = '@$username is available';
            case UsernameStatus.taken:
            case UsernameStatus.unavailable:
              _usernameError = "That username isn't available";
            case UsernameStatus.invalid:
              _usernameError = 'Use 3 to 30 letters, numbers, periods or underscores';
          }
        });
      } catch (_) {
        // The save will check again.
      }
    });
  }

  Future<void> _pickAvatar() async {
    final source = await showActionSheet<ImageSource>(
      context,
      title: 'Profile photo',
      actions: const [
        ('Choose from gallery', ImageSource.gallery, false),
        ('Take a photo', ImageSource.camera, false),
      ],
    );
    if (source == null) return;
    try {
      final file = await ImagePicker().pickImage(source: source, maxWidth: 720, maxHeight: 720, imageQuality: 85);
      if (file != null && mounted) setState(() => _avatarFile = file.path);
    } catch (_) {
      if (mounted) showNaroMessage(context, "Couldn't open your photos. Check NARO's permissions in Settings.");
    }
  }

  String? _checkWebsite(String value) {
    if (value.isEmpty) return null;
    if (value.contains(' ')) return "Links can't contain spaces";
    if (!value.contains('.')) return 'Enter a full link, like example.com';
    if (value.length > 200) return 'Use 200 characters or fewer';
    return null;
  }

  Future<void> _save() async {
    final original = _original;
    if (original == null || _saving) return;
    FocusScope.of(context).unfocus();
    final username = UsernameRules.normalize(_username.text);
    final problem = UsernameRules.problem(username);
    final website = _website.text.trim();
    setState(() {
      _formError = null;
      if (problem != null) _usernameError = UsernameRules.describe(problem);
      _websiteError = _checkWebsite(website);
    });
    if (_usernameError != null || _websiteError != null) return;

    setState(() => _saving = true);
    try {
      String? avatarPath;
      final avatar = _avatarFile;
      if (avatar != null) {
        final upload = _upload = MediaUpload(ref.read(supabaseClientProvider));
        avatarPath = await upload.send(
          File(avatar),
          folder: 'avatar',
          onProgress: (value) {
            if (mounted) setState(() => _progress = value);
          },
        );
      }
      await ref.read(socialRepositoryProvider).updateProfile(
            fullName: _name.text.trim(),
            username: username,
            bio: _bio.text.trim(),
            website: website,
            isPrivate: _private,
            avatarPath: avatarPath,
          );
      if (!mounted) return;
      ref.read(contentVersionProvider.notifier).state++;
      showNaroMessage(context, 'Profile saved');
      context.pop();
    } on SocialFailure catch (failure) {
      if (mounted) setState(() => _formError = failure.message);
    } finally {
      _upload = null;
      if (mounted) {
        setState(() {
          _saving = false;
          _progress = null;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final original = _original;

    Widget body;
    if (_loading) {
      body = const Center(child: CircularProgressIndicator(strokeWidth: 2));
    } else if (original == null) {
      body = Center(
        child: EmptyState(
          title: "Couldn't load your profile",
          message: _loadError ?? 'Please try again',
          actionLabel: 'Try again',
          onAction: _load,
        ),
      );
    } else {
      final avatar = _avatarFile;
      body = ListView(
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        padding: const EdgeInsets.fromLTRB(Space.page, Space.x4, Space.page, Space.x10),
        children: [
          Center(
            child: Semantics(
              button: true,
              label: 'Change profile photo',
              excludeSemantics: true,
              child: GestureDetector(
                onTap: _saving ? null : _pickAvatar,
                child: Column(
                  children: [
                    Container(
                      width: 88,
                      height: 88,
                      clipBehavior: Clip.antiAlias,
                      decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: c.hairline)),
                      child: avatar != null
                          ? Image.file(File(avatar), fit: BoxFit.cover, cacheWidth: 264)
                          : Avatar(profile: original.card, size: 88),
                    ),
                    const SizedBox(height: Space.x3),
                    Text('Change photo', style: t.link),
                  ],
                ),
              ),
            ),
          ),
          if (_progress != null) ...[
            const SizedBox(height: Space.x3),
            LinearProgressIndicator(value: _progress, minHeight: 2, color: c.textPrimary, backgroundColor: c.hairline),
          ],
          const SizedBox(height: Space.x8),
          NaroTextField(
            label: 'Name',
            controller: _name,
            textCapitalization: TextCapitalization.words,
            textInputAction: TextInputAction.next,
            enabled: !_saving,
          ),
          const SizedBox(height: Space.x5),
          NaroTextField(
            label: 'Username',
            controller: _username,
            prefixText: '@',
            inputFormatters: [UsernameInputFormatter()],
            onChanged: _onUsername,
            error: _usernameError,
            below: _usernameNote == null ? null : FieldMessage(_usernameNote!, tone: FieldTone.positive),
            textInputAction: TextInputAction.next,
            enabled: !_saving,
          ),
          const SizedBox(height: Space.x5),
          ExcludeSemantics(child: Text('Bio', style: t.label)),
          const SizedBox(height: Space.x2),
          Semantics(
            label: 'Bio',
            child: TextField(
              controller: _bio,
              style: t.input,
              minLines: 2,
              maxLines: 5,
              maxLength: 150,
              enabled: !_saving,
              textCapitalization: TextCapitalization.sentences,
              cursorWidth: 1.5,
              decoration: const InputDecoration(hintText: 'A line or two about you'),
            ),
          ),
          const SizedBox(height: Space.x3),
          NaroTextField(
            label: 'Link',
            controller: _website,
            hint: 'example.com',
            keyboardType: TextInputType.url,
            error: _websiteError,
            enabled: !_saving,
          ),
          const SizedBox(height: Space.x6),
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Private account', style: t.bodyStrong),
                    const SizedBox(height: 2),
                    Text(
                      'Only people you approve can see your photos, Nanos and stories',
                      style: t.caption,
                    ),
                  ],
                ),
              ),
              const SizedBox(width: Space.x3),
              NaroSwitch(
                label: 'Private account',
                value: _private,
                onChanged: _saving ? null : (value) => setState(() => _private = value),
              ),
            ],
          ),
          if (_formError != null) ...[
            const SizedBox(height: Space.x5),
            FieldMessage.error(_formError!),
          ],
        ],
      );
    }

    return NaroPage(
      title: 'Edit profile',
      actions: [
        TopBarAction(label: 'Save', busy: _saving, onPressed: original == null ? null : _save),
      ],
      body: body,
    );
  }
}
