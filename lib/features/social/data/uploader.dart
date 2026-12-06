import 'dart:async';
import 'dart:io';
import 'dart:math';
import 'dart:ui' as ui;

import 'package:http/http.dart' as http;
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/config/env.dart';
import 'social_repository.dart';

/// Supabase's free plan accepts files up to 50 MB.
const maxUploadBytes = 50 * 1024 * 1024;

String contentTypeFor(String path) {
  final lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.heic')) return 'image/heic';
  if (lower.endsWith('.heif')) return 'image/heif';
  if (lower.endsWith('.mp4') || lower.endsWith('.m4v')) return 'video/mp4';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.3gp')) return 'video/3gpp';
  return 'image/jpeg';
}

String _extension(String path) {
  final dot = path.lastIndexOf('.');
  if (dot < 0 || dot < path.length - 6) return 'jpg';
  return path.substring(dot + 1).toLowerCase();
}

String _randomName() {
  final random = Random.secure();
  return List.generate(24, (_) => random.nextInt(16).toRadixString(16)).join();
}

/// Width and height of an image file without decoding all its pixels.
Future<(int, int)?> imageSize(String path) async {
  try {
    final buffer = await ui.ImmutableBuffer.fromFilePath(path);
    final descriptor = await ui.ImageDescriptor.encoded(buffer);
    final size = (descriptor.width, descriptor.height);
    descriptor.dispose();
    buffer.dispose();
    return size;
  } catch (_) {
    return null;
  }
}

/// Uploads files into the signed-in person's folder of the `media` bucket,
/// reporting progress and allowing cancel.
class MediaUpload {
  MediaUpload(this._client);

  final SupabaseClient _client;
  http.Client? _http;
  bool _cancelled = false;

  bool get cancelled => _cancelled;

  void cancel() {
    _cancelled = true;
    _http?.close();
  }

  /// Uploads [file] under `<user>/<folder>/` and returns its storage path.
  Future<String> send(File file, {required String folder, void Function(double progress)? onProgress}) async {
    if (_cancelled) throw const SocialFailure('Upload cancelled');
    var session = _client.auth.currentSession;
    if (session == null) throw const SocialFailure('Your session ended. Log in again.');
    if (session.isExpired) {
      session = (await _client.auth.refreshSession()).session ?? session;
    }
    final length = await file.length();
    if (length > maxUploadBytes) {
      throw const SocialFailure('This file is over 50 MB. Pick a shorter or smaller one.');
    }

    final path = '${session.user.id}/$folder/${_randomName()}.${_extension(file.path)}';
    final client = _http = http.Client();
    var sent = 0;
    var reported = 0.0;
    // Bytes are counted as the connection pulls them, so progress follows
    // the real upload instead of a memory buffer.
    final body = file.openRead().transform(
      StreamTransformer<List<int>, List<int>>.fromHandlers(
        handleData: (List<int> chunk, EventSink<List<int>> sink) {
          sent += chunk.length;
          // Report in steps of about 1% so the screen isn't redrawn per chunk.
          final step = length == 0 ? 1.0 : sent / length;
          if (step - reported >= 0.01 || sent == length) {
            reported = step;
            onProgress?.call(step);
          }
          sink.add(chunk);
        },
      ),
    );
    final request = _StreamRequest('POST', Uri.parse('${Env.supabaseUrl}/storage/v1/object/media/$path'), body)
      ..headers.addAll({
        'Authorization': 'Bearer ${session.accessToken}',
        'apikey': Env.supabasePublishableKey,
        'Content-Type': contentTypeFor(file.path),
        'x-upsert': 'false',
        'cache-control': 'max-age=31536000',
      })
      ..contentLength = length;

    try {
      final response = await client.send(request).timeout(const Duration(minutes: 10));
      final text = await response.stream.bytesToString();
      if (response.statusCode >= 300) {
        if (response.statusCode == 413 || text.contains('exceeded')) {
          throw const SocialFailure('This file is over 50 MB. Pick a shorter or smaller one.');
        }
        throw const SocialFailure("Couldn't upload. Please try again.");
      }
      return path;
    } catch (error) {
      if (_cancelled) throw const SocialFailure('Upload cancelled');
      throw mapSocialError(error);
    } finally {
      client.close();
    }
  }
}

/// A request whose body is read from a stream only when the connection asks.
class _StreamRequest extends http.BaseRequest {
  _StreamRequest(super.method, super.url, this._body);

  final Stream<List<int>> _body;

  @override
  http.ByteStream finalize() {
    super.finalize();
    return http.ByteStream(_body);
  }
}
