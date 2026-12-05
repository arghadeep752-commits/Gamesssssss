import 'dart:async';
import 'dart:convert';
import 'dart:io';

/// Where the PC system archives live (GitHub release built by CI).
const systemReleaseBase =
    'https://github.com/arghadeep752-commits/Gamesssssss/releases/download/cloud-pc-system-v1';

/// Describes one PC system archive (manifest-<arch>.json on the release).
class SystemManifest {
  SystemManifest({
    required this.arch,
    required this.file,
    required this.size,
    required this.sha256,
    required this.unpackedBytes,
    required this.version,
  });

  final String arch;
  final String file;
  final int size;
  final String sha256;
  final int unpackedBytes;
  final int version;

  Uri get url => Uri.parse('$systemReleaseBase/$file');

  factory SystemManifest.fromJson(String arch, Map<String, dynamic> j) => SystemManifest(
        arch: arch,
        file: j['file'] as String,
        size: (j['size'] as num).toInt(),
        sha256: (j['sha256'] as String).toLowerCase(),
        unpackedBytes: (j['unpackedBytes'] as num?)?.toInt() ?? 0,
        version: (j['version'] as num?)?.toInt() ?? 1,
      );

  static Future<SystemManifest> fetch(String arch) async {
    final uri = Uri.parse('$systemReleaseBase/manifest-$arch.json');
    Object lastError = Exception('no attempt');
    for (var attempt = 1; attempt <= 4; attempt++) {
      final client = HttpClient()
        ..connectionTimeout = const Duration(seconds: 20)
        ..userAgent = 'CloudPC/1.0 (Android)';
      try {
        final request = await client.getUrl(uri);
        final response = await request.close().timeout(const Duration(seconds: 30));
        if (response.statusCode != HttpStatus.ok) {
          await response.drain<void>();
          throw HttpException('Server answered ${response.statusCode}', uri: uri);
        }
        final body = await response.transform(utf8.decoder).join().timeout(const Duration(seconds: 30));
        return SystemManifest.fromJson(arch, jsonDecode(body) as Map<String, dynamic>);
      } catch (e) {
        lastError = e;
        if (attempt < 4) await Future<void>.delayed(Duration(seconds: attempt * 2));
      } finally {
        client.close(force: true);
      }
    }
    throw lastError;
  }
}
