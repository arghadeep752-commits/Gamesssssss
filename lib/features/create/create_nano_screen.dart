import 'dart:io';

import 'package:fc_native_video_thumbnail/fc_native_video_thumbnail.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:video_player/video_player.dart';

import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/field_message.dart';
import '../../ui/naro_button.dart';
import '../../ui/naro_icon.dart';
import '../../ui/naro_page.dart';
import '../../ui/social_widgets.dart';
import '../auth/data/auth_repository.dart' show supabaseClientProvider;
import '../feed/post_menu.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';
import '../social/data/uploader.dart';
import 'upload_overlay.dart';

const _maxLength = Duration(seconds: 60);
const _videoTypes = {'mp4', 'm4v', 'mov', 'webm', '3gp'};

String _clock(Duration d) => '${d.inMinutes}:${(d.inSeconds % 60).toString().padLeft(2, '0')}';

/// A new Nano: one vertical video up to a minute, a cover and a caption.
class CreateNanoScreen extends ConsumerStatefulWidget {
  const CreateNanoScreen({super.key});

  @override
  ConsumerState<CreateNanoScreen> createState() => _CreateNanoScreenState();
}

class _CreateNanoScreenState extends ConsumerState<CreateNanoScreen> {
  final _picker = ImagePicker();
  final _caption = TextEditingController();
  XFile? _video;
  VideoPlayerController? _player;
  String? _cover;
  bool _customCover = false;
  bool _preparing = false;
  bool _muted = false;
  bool _publishing = false;
  double _progress = 0;
  MediaUpload? _upload;
  String? _problem;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _pick(ImageSource.gallery));
  }

  @override
  void dispose() {
    _upload?.cancel();
    _player?.dispose();
    _caption.dispose();
    super.dispose();
  }

  Future<void> _pick(ImageSource source) async {
    try {
      final file = await _picker.pickVideo(source: source, maxDuration: _maxLength);
      if (file == null || !mounted) return;
      await _use(file);
    } catch (_) {
      if (mounted) {
        showNaroMessage(
          context,
          source == ImageSource.camera ? "Couldn't open the camera" : "Couldn't open your videos. Check NARO's permissions in Settings.",
        );
      }
    }
  }

  Future<void> _use(XFile file) async {
    final name = file.path.toLowerCase();
    final dot = name.lastIndexOf('.');
    final type = dot < 0 ? '' : name.substring(dot + 1);
    if (!_videoTypes.contains(type)) {
      setState(() => _problem = "This video type isn't supported. Pick an MP4 video.");
      return;
    }
    final bytes = await File(file.path).length();
    if (bytes > maxUploadBytes) {
      setState(() => _problem = 'This video is over 50 MB. Record a shorter clip or pick a smaller one.');
      return;
    }

    setState(() {
      _preparing = true;
      _problem = null;
    });
    final previous = _player;
    final player = VideoPlayerController.file(File(file.path), videoPlayerOptions: VideoPlayerOptions(mixWithOthers: true));
    try {
      await player.initialize();
    } catch (_) {
      await player.dispose();
      if (mounted) {
        setState(() {
          _preparing = false;
          _problem = "This video can't be played. Try another one.";
        });
      }
      return;
    }
    if (!mounted) {
      await player.dispose();
      return;
    }
    final length = player.value.duration;
    if (length > _maxLength + const Duration(milliseconds: 900)) {
      await player.dispose();
      setState(() {
        _preparing = false;
        _problem = 'Nanos can be up to a minute. This video is ${_clock(length)}.';
      });
      return;
    }
    await player.setLooping(true);
    await player.setVolume(_muted ? 0 : 1);
    await player.play();
    setState(() {
      _video = file;
      _player = player;
      _preparing = false;
      if (!_customCover) _cover = null;
    });
    await previous?.dispose();
    if (!_customCover) await _makeCover(file.path, length);
  }

  /// A frame from about a second in, as the cover for grids.
  Future<void> _makeCover(String videoPath, Duration length) async {
    final dest = '${File(videoPath).parent.path}/naro_cover_${DateTime.now().microsecondsSinceEpoch}.jpg';
    try {
      final made = await FcNativeVideoThumbnail().saveThumbnailToFile(
        srcFile: videoPath,
        destFile: dest,
        width: 720,
        height: 1280,
        format: 'jpeg',
        quality: 82,
      );
      if (made && mounted && !_customCover && _video?.path == videoPath) setState(() => _cover = dest);
    } catch (_) {
      // Without a cover the grid shows a plain tile; the Nano still posts.
    }
  }

  Future<void> _pickCover() async {
    try {
      final image = await _picker.pickImage(source: ImageSource.gallery, maxWidth: 1080, maxHeight: 1920, imageQuality: 82);
      if (image != null && mounted) {
        setState(() {
          _cover = image.path;
          _customCover = true;
        });
      }
    } catch (_) {
      if (mounted) showNaroMessage(context, "Couldn't open your photos");
    }
  }

  void _togglePlay() {
    final player = _player;
    if (player == null) return;
    if (player.value.isPlaying) {
      player.pause();
    } else {
      player.play();
    }
    setState(() {});
  }

  void _toggleMute() {
    final player = _player;
    setState(() => _muted = !_muted);
    player?.setVolume(_muted ? 0 : 1);
  }

  Future<void> _publish() async {
    final video = _video;
    final player = _player;
    if (video == null || player == null || _publishing) return;
    FocusScope.of(context).unfocus();
    await player.pause();
    final upload = _upload = MediaUpload(ref.read(supabaseClientProvider));
    setState(() {
      _publishing = true;
      _progress = 0;
      _problem = null;
    });
    try {
      final cover = _cover;
      final videoPath = await upload.send(
        File(video.path),
        folder: 'nano',
        onProgress: (value) {
          if (mounted) setState(() => _progress = value * (cover == null ? 0.95 : 0.88));
        },
      );
      String? coverPath;
      if (cover != null) {
        coverPath = await upload.send(
          File(cover),
          folder: 'nano',
          onProgress: (value) {
            if (mounted) setState(() => _progress = 0.88 + value * 0.07);
          },
        );
      }
      final size = player.value.size;
      final post = await ref.read(socialRepositoryProvider).createPost(
        kind: PostKind.nano,
        caption: _caption.text.trim(),
        media: [
          NewMedia(
            path: videoPath,
            coverPath: coverPath,
            width: size.width > 0 ? size.width.round() : null,
            height: size.height > 0 ? size.height.round() : null,
            durationMs: player.value.duration.inMilliseconds,
          ),
        ],
      );
      if (!mounted) return;
      ref.read(contentVersionProvider.notifier).state++;
      showNaroMessage(context, 'Your Nano is up');
      context.pop(post);
    } on SocialFailure catch (failure) {
      if (!mounted) return;
      if (upload.cancelled) {
        showNaroMessage(context, 'Upload cancelled');
      } else {
        setState(() => _problem = failure.message);
      }
      player.play();
    } finally {
      _upload = null;
      if (mounted) setState(() => _publishing = false);
    }
  }

  Future<void> _confirmLeave() async {
    if (_publishing) return;
    if (_video == null) {
      context.pop();
      return;
    }
    final leave = await confirm(context, title: 'Discard this Nano?', message: "Your video and caption won't be saved", action: 'Discard');
    if (leave && mounted) context.pop();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final player = _player;
    final screen = MediaQuery.sizeOf(context);

    Widget body;
    if (player == null) {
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
                child: NaroIcon(NaroGlyph.nano, color: c.textPrimary, size: 30),
              ),
              const SizedBox(height: Space.x5),
              Text('Make a Nano', style: t.heading),
              const SizedBox(height: Space.x2),
              Text('One vertical video, up to a minute and 50 MB', style: t.bodySecondary, textAlign: TextAlign.center),
              const SizedBox(height: Space.x8),
              if (_preparing)
                const Padding(
                  padding: EdgeInsets.all(Space.x4),
                  child: SizedBox.square(dimension: 22, child: CircularProgressIndicator(strokeWidth: 2)),
                )
              else ...[
                NaroButton(label: 'Choose a video', onPressed: () => _pick(ImageSource.gallery)),
                const SizedBox(height: Space.x3),
                NaroButton(label: 'Record a video', kind: NaroButtonKind.secondary, onPressed: () => _pick(ImageSource.camera)),
              ],
              if (_problem != null) ...[
                const SizedBox(height: Space.x5),
                FieldMessage.error(_problem!),
              ],
            ],
          ),
        ),
      );
    } else {
      final value = player.value;
      final previewHeight = screen.height * 0.5;
      final cover = _cover;
      body = ListView(
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        padding: const EdgeInsets.fromLTRB(Space.page, Space.x2, Space.page, Space.x10),
        children: [
          Center(
            child: SizedBox(
              height: previewHeight,
              width: previewHeight * 9 / 16,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(Radii.control),
                child: GestureDetector(
                  onTap: _togglePlay,
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      const ColoredBox(color: Colors.black),
                      FittedBox(
                        fit: value.aspectRatio < 0.8 ? BoxFit.cover : BoxFit.contain,
                        clipBehavior: Clip.hardEdge,
                        child: SizedBox(
                          width: value.size.width <= 0 ? 9 : value.size.width,
                          height: value.size.height <= 0 ? 16 : value.size.height,
                          child: VideoPlayer(player),
                        ),
                      ),
                      if (!value.isPlaying)
                        const Center(child: NaroIcon(NaroGlyph.play, color: Colors.white, size: 48)),
                      Positioned(
                        right: 0,
                        top: 0,
                        child: IconTap(
                          glyph: _muted ? NaroGlyph.soundOff : NaroGlyph.soundOn,
                          label: _muted ? 'Turn sound on' : 'Turn sound off',
                          color: Colors.white,
                          size: 20,
                          onTap: _toggleMute,
                        ),
                      ),
                      Positioned(
                        left: Space.x2,
                        bottom: Space.x2,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: Space.x2, vertical: 3),
                          decoration: BoxDecoration(color: const Color(0xB3000000), borderRadius: BorderRadius.circular(Radii.control)),
                          child: Text(_clock(value.duration), style: t.meta.copyWith(color: Colors.white)),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          const SizedBox(height: Space.x4),
          Row(
            children: [
              Container(
                width: 44,
                height: 78,
                clipBehavior: Clip.antiAlias,
                decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(4), border: Border.all(color: c.hairline)),
                child: cover == null
                    ? Center(child: NaroIcon(NaroGlyph.image, color: c.textMuted, size: 18))
                    : Image.file(File(cover), fit: BoxFit.cover, cacheWidth: 132),
              ),
              const SizedBox(width: Space.x3),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Cover', style: t.label),
                    Text(
                      cover == null ? 'Shown on your profile grid' : (_customCover ? 'Your photo' : 'A frame from your video'),
                      style: t.caption,
                    ),
                  ],
                ),
              ),
              TextButton(
                onPressed: _publishing ? null : _pickCover,
                child: Text(cover == null ? 'Add cover' : 'Change', style: t.link),
              ),
            ],
          ),
          const SizedBox(height: Space.x4),
          TextField(
            controller: _caption,
            style: t.body,
            minLines: 2,
            maxLines: 6,
            maxLength: 2200,
            enabled: !_publishing,
            textCapitalization: TextCapitalization.sentences,
            decoration: const InputDecoration(hintText: 'Write a caption. Use #hashtags and @mentions'),
          ),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
              onPressed: _publishing ? null : () => _pick(ImageSource.gallery),
              child: Text('Pick a different video', style: t.link),
            ),
          ),
          if (_problem != null) ...[
            const SizedBox(height: Space.x2),
            FieldMessage.error(_problem!),
          ],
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
            title: 'New Nano',
            onBack: _confirmLeave,
            actions: [
              TopBarAction(label: 'Share', onPressed: player == null || _publishing ? null : _publish),
            ],
            body: body,
          ),
          if (_publishing) UploadOverlay(title: 'Sharing your Nano', progress: _progress, onCancel: () => _upload?.cancel()),
        ],
      ),
    );
  }
}
