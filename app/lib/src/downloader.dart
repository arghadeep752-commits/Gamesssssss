import 'dart:async';
import 'dart:io';
import 'dart:math';

/// Thrown when the user cancels a download.
class DownloadCancelled implements Exception {
  @override
  String toString() => 'Download cancelled';
}

typedef DownloadProgress = void Function(int received, int total, double bytesPerSecond);

/// Resumable HTTP download. Partial data lives in `<file>.part`; each retry
/// re-resolves redirects (GitHub hands out short-lived signed URLs) and
/// continues with a Range request.
class Downloader {
  Downloader({this.maxAttempts = 12});

  final int maxAttempts;

  Future<void> download(
    Uri url,
    File out, {
    required int expectedSize,
    required DownloadProgress onProgress,
    bool Function()? isCancelled,
  }) async {
    final part = File('${out.path}.part');
    await part.parent.create(recursive: true);
    var failures = 0;
    var lastError = Object();

    while (true) {
      if (isCancelled?.call() ?? false) throw DownloadCancelled();
      var have = await part.exists() ? await part.length() : 0;
      if (expectedSize > 0 && have == expectedSize) break;
      if (expectedSize > 0 && have > expectedSize) {
        await part.delete();
        have = 0;
      }

      final client = HttpClient()
        ..connectionTimeout = const Duration(seconds: 20)
        ..idleTimeout = const Duration(seconds: 30)
        ..userAgent = 'CloudPC/1.0 (Android)';
      IOSink? sink;
      try {
        // Follow redirects by hand so every hop carries the Range header.
        var target = url;
        late HttpClientResponse response;
        for (var hop = 0;; hop++) {
          final request = await client.getUrl(target);
          request.followRedirects = false;
          if (have > 0) request.headers.set(HttpHeaders.rangeHeader, 'bytes=$have-');
          response = await request.close().timeout(const Duration(seconds: 40));
          if (response.isRedirect || (response.statusCode >= 300 && response.statusCode < 400)) {
            final location = response.headers.value(HttpHeaders.locationHeader);
            await response.drain<void>();
            if (location == null || hop >= 8) throw HttpException('Too many redirects', uri: target);
            target = target.resolve(location);
            continue;
          }
          break;
        }

        if (response.statusCode == HttpStatus.partialContent) {
          sink = part.openWrite(mode: FileMode.append);
        } else if (response.statusCode == HttpStatus.ok) {
          have = 0; // the server ignored the range: start over
          sink = part.openWrite(mode: FileMode.write);
        } else if (response.statusCode == HttpStatus.requestedRangeNotSatisfiable) {
          await response.drain<void>();
          await part.delete();
          continue;
        } else {
          await response.drain<void>();
          throw HttpException('Server answered ${response.statusCode}', uri: target);
        }

        final int total = expectedSize > 0 ? expectedSize : have + max<int>(0, response.contentLength);
        final watch = Stopwatch()..start();
        var windowStart = have;
        var lastReport = 0;
        var speed = 0.0;
        await for (final chunk in response.timeout(const Duration(seconds: 45))) {
          if (isCancelled?.call() ?? false) throw DownloadCancelled();
          sink.add(chunk);
          have += chunk.length;
          final ms = watch.elapsedMilliseconds;
          if (ms - lastReport >= 250) {
            final window = ms / 1000.0;
            if (window > 0.5) {
              final current = (have - windowStart) / window;
              speed = speed == 0 ? current : speed * 0.7 + current * 0.3;
              if (window > 3) {
                windowStart = have;
                watch.reset();
              }
            }
            lastReport = watch.elapsedMilliseconds;
            onProgress(have, total, speed);
          }
          failures = 0;
        }
        await sink.flush();
        await sink.close();
        sink = null;
        onProgress(have, total, speed);
        if (expectedSize <= 0 || have >= expectedSize) break;
      } on DownloadCancelled {
        rethrow;
      } catch (e) {
        lastError = e;
        failures++;
        if (failures >= maxAttempts) throw lastError;
        await Future<void>.delayed(Duration(seconds: min(2 * failures, 15)));
      } finally {
        try {
          await sink?.close();
        } catch (_) {}
        client.close(force: true);
      }
    }

    if (await out.exists()) await out.delete();
    await part.rename(out.path);
  }
}
