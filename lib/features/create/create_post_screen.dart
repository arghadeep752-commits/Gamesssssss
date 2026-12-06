import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';

import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/field_message.dart';
import '../../ui/glass.dart';
import '../../ui/naro_button.dart';
import '../../ui/naro_icon.dart';
import '../../ui/naro_page.dart';
import '../../ui/social_widgets.dart';
import '../auth/data/auth_repository.dart' show supabaseClientProvider;
import '../feed/post_menu.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';
import '../social/data/uploader.dart';
import 'photo_editor.dart';
import 'upload_overlay.dart';

const _maxPhotos = 10;

/// A new photo post: up to ten photos, a caption and alt text. It only
/// counts as posted once the server has saved it.
class CreatePostScreen extends ConsumerStatefulWidget {
  const CreatePostScreen({super.key});

  @override
  ConsumerState<CreatePostScreen> createState() => _CreatePostScreenState();
}

class _CreatePostScreenState extends ConsumerState<CreatePostScreen> {
  final _picker = ImagePicker();
  final List<XFile> _photos = [];
  final _caption = TextEditingController();
  final _alt = TextEditingController();
  final _pages = PageController();
  int _page = 0;
  bool _publishing = false;
  double _progress = 0;
  MediaUpload? _upload;
  String? _error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _fromGallery());
  }

  @override
  void dispose() {
    _upload?.cancel();
    _caption.dispose();
    _alt.dispose();
    _pages.dispose();
    super.dispose();
  }

  Future<void> _fromGallery() async {
    final room = _maxPhotos - _photos.length;
    if (room <= 0) {
      showNaroMessage(context, 'A post can have up to $_maxPhotos photos');
      return;
    }
    try {
      List<XFile> picked;
      if (room == 1) {
        final one = await _picker.pickImage(source: ImageSource.gallery, maxWidth: 1440, maxHeight: 1440, imageQuality: 82);
        picked = one == null ? const [] : [one];
      } else {
        picked = await _picker.pickMultiImage(maxWidth: 1440, maxHeight: 1440, imageQuality: 82, limit: room);
      }
      if (picked.isEmpty || !mounted) return;
      if (picked.length > room) showNaroMessage(context, 'Only the first $room photos were added');
      setState(() {
        _photos.addAll(picked.take(room));
        _error = null;
      });
    } catch (_) {
      if (mounted) showNaroMessage(context, "Couldn't open your photos. Check NARO's permissions in Settings.");
    }
  }

  Future<void> _fromCamera() async {
    if (_photos.length >= _maxPhotos) {
      showNaroMessage(context, 'A post can have up to $_maxPhotos photos');
      return;
    }
    try {
      final shot = await _picker.pickImage(source: ImageSource.camera, maxWidth: 1440, maxHeight: 1440, imageQuality: 82);
      if (shot != null && mounted) {
        setState(() {
          _photos.add(shot);
          _error = null;
        });
      }
    } catch (_) {
      if (mounted) showNaroMessage(context, "Couldn't open the camera");
    }
  }

  Future<void> _edit() async {
    final edited = await editPhotos(context, [for (final p in _photos) p.path]);
    if (edited == null || !mounted) return;
    setState(() {
      _photos
        ..clear()
        ..addAll(edited.map(XFile.new));
    });
  }

  void _remove(int index) {
    setState(() {
      _photos.removeAt(index);
      _page = math.min(_page, math.max(0, _photos.length - 1));
    });
  }

  Future<void> _publish() async {
    if (_photos.isEmpty || _publishing) return;
    FocusScope.of(context).unfocus();
    final upload = _upload = MediaUpload(ref.read(supabaseClientProvider));
    setState(() {
      _publishing = true;
      _progress = 0;
      _error = null;
    });
    try {
      final media = <NewMedia>[];
      final total = _photos.length;
      for (var i = 0; i < total; i++) {
        final file = _photos[i];
        final size = await imageSize(file.path);
        final path = await upload.send(
          File(file.path),
          folder: 'posts',
          onProgress: (value) {
            if (mounted) setState(() => _progress = (i + value) / total * 0.95);
          },
        );
        media.add(NewMedia(path: path, width: size?.$1, height: size?.$2));
      }
      final post = await ref.read(socialRepositoryProvider).createPost(
            kind: PostKind.photo,
            caption: _caption.text.trim(),
            altText: _alt.text.trim(),
            media: media,
          );
      if (!mounted) return;
      ref.read(contentVersionProvider.notifier).state++;
      showNaroMessage(context, 'Posted');
      context.pop(post);
    } on SocialFailure catch (failure) {
      if (!mounted) return;
      if (upload.cancelled) {
        showNaroMessage(context, 'Upload cancelled');
      } else {
        setState(() => _error = failure.message);
      }
    } finally {
      _upload = null;
      if (mounted) setState(() => _publishing = false);
    }
  }

  Future<void> _confirmLeave() async {
    if (_publishing) return;
    if (_photos.isEmpty && _caption.text.trim().isEmpty) {
      context.pop();
      return;
    }
    final leave = await confirm(context, title: 'Discard this post?', message: "Your photos and caption won't be saved", action: 'Discard');
    if (leave && mounted) context.pop();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final width = MediaQuery.sizeOf(context).width;
    final dpr = MediaQuery.devicePixelRatioOf(context);

    Widget body;
    if (_photos.isEmpty) {
      body = Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(Space.page),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 72,
                height: 72,
                decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: c.textPrimary, width: 1.5)),
                alignment: Alignment.center,
                child: NaroIcon(NaroGlyph.image, color: c.textPrimary, size: 30),
              ),
              const SizedBox(height: Space.x5),
              Text('Choose up to $_maxPhotos photos', style: t.heading),
              const SizedBox(height: Space.x2),
              Text('They show in your followers\' feeds and on your profile', style: t.bodySecondary, textAlign: TextAlign.center),
              const SizedBox(height: Space.x8),
              NaroButton(label: 'Choose from gallery', onPressed: _fromGallery),
              const SizedBox(height: Space.x3),
              NaroButton(label: 'Take a photo', kind: NaroButtonKind.secondary, onPressed: _fromCamera),
            ],
          ),
        ),
      );
    } else {
      body = ListView(
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        padding: const EdgeInsets.only(bottom: Space.x10),
        children: [
          AspectRatio(
            aspectRatio: 4 / 5,
            child: Stack(
              fit: StackFit.expand,
              children: [
                PageView.builder(
                  controller: _pages,
                  itemCount: _photos.length,
                  onPageChanged: (index) => setState(() => _page = index),
                  itemBuilder: (context, index) => ColoredBox(
                    color: c.surface,
                    child: Image.file(
                      File(_photos[index].path),
                      fit: BoxFit.cover,
                      cacheWidth: (width * dpr).round(),
                      errorBuilder: (context, error, stack) => Center(child: Text("Can't show this photo", style: t.caption)),
                    ),
                  ),
                ),
                Positioned(
                  top: Space.x3,
                  left: Space.x3,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: Space.x2, vertical: 3),
                    decoration: BoxDecoration(color: const Color(0xB3000000), borderRadius: BorderRadius.circular(Radii.control)),
                    child: Text('${_page + 1}/${_photos.length}', style: t.meta.copyWith(color: Colors.white)),
                  ),
                ),
                Positioned(
                  top: Space.x1,
                  right: Space.x1,
                  child: DarkGlass(
                    borderRadius: BorderRadius.circular(22),
                    child: IconTap(
                      glyph: NaroGlyph.close,
                      label: 'Remove this photo',
                      color: Colors.white,
                      size: 18,
                      onTap: _publishing ? null : () => _remove(_page),
                    ),
                  ),
                ),
                Positioned(
                  left: Space.x3,
                  bottom: Space.x3,
                  child: GestureDetector(
                    onTap: _publishing ? null : _edit,
                    child: DarkGlass(
                      borderRadius: BorderRadius.circular(20),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: Space.x4, vertical: Space.x2),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const NaroIcon(NaroGlyph.sliders, color: Colors.white, size: 18),
                            const SizedBox(width: Space.x2),
                            Text('Edit', style: t.label.copyWith(color: Colors.white, fontSize: 14)),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(Space.x2, Space.x1, Space.page, 0),
            child: Row(
              children: [
                TextButton.icon(
                  onPressed: _publishing || _photos.length >= _maxPhotos ? null : _fromGallery,
                  icon: NaroIcon(NaroGlyph.plus, color: c.textPrimary, size: 18),
                  label: Text('Add', style: t.link),
                ),
                TextButton.icon(
                  onPressed: _publishing || _photos.length >= _maxPhotos ? null : _fromCamera,
                  icon: NaroIcon(NaroGlyph.camera, color: c.textPrimary, size: 18),
                  label: Text('Camera', style: t.link),
                ),
                const Spacer(),
                Text('${_photos.length} of $_maxPhotos', style: t.meta),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(Space.page, Space.x2, Space.page, 0),
            child: TextField(
              controller: _caption,
              style: t.body,
              minLines: 3,
              maxLines: 8,
              maxLength: 2200,
              enabled: !_publishing,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(hintText: 'Write a caption. Use #hashtags and @mentions'),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(Space.page, Space.x4, Space.page, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Alt text', style: t.label),
                const SizedBox(height: Space.x1),
                Text('Describes your photos for people who use screen readers', style: t.caption),
                const SizedBox(height: Space.x2),
                TextField(
                  controller: _alt,
                  style: t.body,
                  minLines: 1,
                  maxLines: 3,
                  maxLength: 500,
                  enabled: !_publishing,
                  textCapitalization: TextCapitalization.sentences,
                  decoration: const InputDecoration(hintText: 'For example: two friends laughing on a rooftop at dusk'),
                ),
              ],
            ),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(Space.page, Space.x4, Space.page, 0),
              child: FieldMessage.error(_error!),
            ),
        ],
      );
    }

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (!didPop) _confirmLeave();
      },
      child: Stack(
        fit: StackFit.expand,
        children: [
          NaroPage(
            title: 'New post',
            onBack: _confirmLeave,
            actions: [
              TopBarAction(label: 'Share', onPressed: _photos.isEmpty || _publishing ? null : _publish),
            ],
            body: body,
          ),
          if (_publishing)
            UploadOverlay(
              title: _photos.length == 1 ? 'Sharing your photo' : 'Sharing ${_photos.length} photos',
              progress: _progress,
              onCancel: () => _upload?.cancel(),
            ),
        ],
      ),
    );
  }
}
