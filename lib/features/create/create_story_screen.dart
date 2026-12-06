import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';

import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/auth_scaffold.dart';
import '../../ui/naro_icon.dart';
import '../../ui/social_widgets.dart';
import '../../ui/time_ring.dart';
import '../auth/data/auth_repository.dart' show supabaseClientProvider;
import '../social/data/social_repository.dart';
import '../social/data/uploader.dart';
import 'photo_editor.dart';
import 'upload_overlay.dart';

/// A photo for your story. It disappears after 24 hours.
class CreateStoryScreen extends ConsumerStatefulWidget {
  const CreateStoryScreen({super.key});

  @override
  ConsumerState<CreateStoryScreen> createState() => _CreateStoryScreenState();
}

class _CreateStoryScreenState extends ConsumerState<CreateStoryScreen> {
  final _picker = ImagePicker();
  XFile? _photo;
  bool _publishing = false;
  double _progress = 0;
  MediaUpload? _upload;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _pick(ImageSource.gallery));
  }

  @override
  void dispose() {
    _upload?.cancel();
    super.dispose();
  }

  Future<void> _pick(ImageSource source) async {
    try {
      final photo = await _picker.pickImage(source: source, maxWidth: 1080, maxHeight: 1920, imageQuality: 82);
      if (photo != null && mounted) setState(() => _photo = photo);
    } catch (_) {
      if (mounted) {
        showNaroMessage(
          context,
          source == ImageSource.camera ? "Couldn't open the camera" : "Couldn't open your photos. Check NARO's permissions in Settings.",
        );
      }
    }
  }

  Future<void> _share() async {
    final photo = _photo;
    if (photo == null || _publishing) return;
    final upload = _upload = MediaUpload(ref.read(supabaseClientProvider));
    setState(() {
      _publishing = true;
      _progress = 0;
    });
    try {
      final path = await upload.send(
        File(photo.path),
        folder: 'stories',
        onProgress: (value) {
          if (mounted) setState(() => _progress = value * 0.95);
        },
      );
      await ref.read(socialRepositoryProvider).createStory(path);
      if (!mounted) return;
      ref.read(contentVersionProvider.notifier).state++;
      showNaroMessage(context, 'Added to your story');
      context.pop();
    } on SocialFailure catch (failure) {
      if (mounted) showNaroMessage(context, upload.cancelled ? 'Upload cancelled' : failure.message);
    } finally {
      _upload = null;
      if (mounted) setState(() => _publishing = false);
    }
  }

  Future<void> _edit() async {
    final photo = _photo;
    if (photo == null) return;
    final edited = await editPhotos(context, [photo.path], story: true);
    if (edited != null && edited.isNotEmpty && mounted) setState(() => _photo = XFile(edited.first));
  }

  void _close() {
    if (_publishing) return;
    if (context.canPop()) context.pop();
  }

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    final photo = _photo;
    final size = MediaQuery.sizeOf(context);
    final dpr = MediaQuery.devicePixelRatioOf(context);
    final white = t.body.copyWith(color: Colors.white);

    return PopScope(
      canPop: !_publishing,
      child: AnnotatedRegion<SystemUiOverlayStyle>(
        value: naroSystemBars(Brightness.dark),
        child: Scaffold(
          backgroundColor: Colors.black,
          body: Stack(
            fit: StackFit.expand,
            children: [
              SafeArea(
                child: Column(
                  children: [
                    SizedBox(
                      height: Sizes.topBar,
                      child: Row(
                        children: [
                          const SizedBox(width: Space.x1),
                          IconTap(glyph: NaroGlyph.close, label: 'Close', color: Colors.white, onTap: _close),
                          Expanded(child: Text('New story', style: t.heading.copyWith(color: Colors.white))),
                          const Padding(
                            padding: EdgeInsets.only(right: Space.page),
                            child: TimeRing(remaining: 1, color: Colors.white, trackColor: Colors.white24, size: 20, strokeWidth: 2),
                          ),
                        ],
                      ),
                    ),
                    Expanded(
                      child: photo == null
                          ? Center(
                              child: Padding(
                                padding: const EdgeInsets.all(Space.page),
                                child: Column(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Text('Pick a photo for your story', style: t.heading.copyWith(color: Colors.white)),
                                    const SizedBox(height: Space.x2),
                                    Text(
                                      'Your followers can see it for 24 hours',
                                      style: white.copyWith(color: Colors.white70),
                                      textAlign: TextAlign.center,
                                    ),
                                    const SizedBox(height: Space.x8),
                                    _WhiteButton(label: 'Choose from gallery', onPressed: () => _pick(ImageSource.gallery)),
                                    const SizedBox(height: Space.x3),
                                    _WhiteButton(
                                      label: 'Take a photo',
                                      outlined: true,
                                      onPressed: () => _pick(ImageSource.camera),
                                    ),
                                  ],
                                ),
                              ),
                            )
                          : Padding(
                              padding: const EdgeInsets.symmetric(horizontal: Space.x2),
                              child: ClipRRect(
                                borderRadius: BorderRadius.circular(Radii.sheet),
                                child: Image.file(
                                  File(photo.path),
                                  fit: BoxFit.contain,
                                  cacheWidth: (size.width * dpr).round(),
                                ),
                              ),
                            ),
                    ),
                    if (photo != null)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(Space.page, Space.x4, Space.page, Space.x4),
                        child: Row(
                          children: [
                            Expanded(
                              child: _WhiteButton(
                                label: 'Change',
                                outlined: true,
                                onPressed: _publishing ? null : () => _pick(ImageSource.gallery),
                              ),
                            ),
                            const SizedBox(width: Space.x3),
                            Expanded(
                              child: _WhiteButton(label: 'Edit', outlined: true, onPressed: _publishing ? null : _edit),
                            ),
                            const SizedBox(width: Space.x3),
                            Expanded(
                              flex: 2,
                              child: _WhiteButton(label: 'Share to story', onPressed: _publishing ? null : _share),
                            ),
                          ],
                        ),
                      ),
                  ],
                ),
              ),
              if (_publishing)
                UploadOverlay(title: 'Adding to your story', progress: _progress, onCancel: () => _upload?.cancel()),
            ],
          ),
        ),
      ),
    );
  }
}

/// A white button for the black story screen.
class _WhiteButton extends StatelessWidget {
  const _WhiteButton({required this.label, required this.onPressed, this.outlined = false});

  final String label;
  final VoidCallback? onPressed;
  final bool outlined;

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    final enabled = onPressed != null;
    return SizedBox(
      width: double.infinity,
      height: Sizes.button,
      child: Material(
        color: outlined ? Colors.transparent : (enabled ? Colors.white : Colors.white38),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(Radii.control),
          side: outlined ? const BorderSide(color: Colors.white54) : BorderSide.none,
        ),
        child: InkWell(
          onTap: onPressed,
          borderRadius: BorderRadius.circular(Radii.control),
          splashFactory: NoSplash.splashFactory,
          child: Center(
            child: Text(label, style: t.button.copyWith(color: outlined ? Colors.white : Colors.black)),
          ),
        ),
      ),
    );
  }
}
