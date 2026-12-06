import 'package:cloudpc/src/format.dart';
import 'package:cloudpc/src/pc_controller.dart';
import 'package:cloudpc/src/settings.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('resolutionFor', () {
    test('fills a 20:9 phone screen (Galaxy A21s, 720x1600)', () {
      final r = resolutionFor('w1280', 720, 1600);
      expect(r.width, 1280);
      expect(r.height, 576);
    });

    test('16:9 screen gives 1280x720', () {
      expect(resolutionFor('w1280', 1920, 1080), const Resolution(1280, 720));
    });

    test('height never drops below 480 and stays even', () {
      final r = resolutionFor('w1024', 720, 1600);
      expect(r.width, 1024);
      expect(r.height, greaterThanOrEqualTo(480));
      expect(r.height % 2, 0);
    });

    test('unknown preset falls back to Normal', () {
      expect(resolutionFor('nope', 1080, 2400).width, 1280);
    });

    test('preset lookup by width', () {
      expect(presetForWidth(1600), 'w1600');
      expect(presetForWidth(1234), isNull);
    });
  });

  group('format', () {
    test('bytes', () {
      expect(formatBytes(512), '512 B');
      expect(formatBytes(1536), '1.5 KB');
      expect(formatBytes(380 * 1024 * 1024), '380 MB');
      expect(formatBytes(3.6 * 1024 * 1024 * 1024), '3.6 GB');
    });

    test('durations', () {
      expect(formatDuration(const Duration(seconds: 42)), '42 s');
      expect(formatDuration(const Duration(minutes: 3)), '3 min');
      expect(formatDuration(const Duration(minutes: 3, seconds: 5)), '3 min 5s');
    });
  });

  test('random VNC password has 8 safe characters', () {
    final p = randomPassword();
    expect(p.length, 8);
    expect(RegExp(r'^[A-Za-z0-9]+$').hasMatch(p), isTrue);
  });

  group('process warning', () {
    test('mentions the count and the limit', () {
      final t = PcController.processWarning(28, 32);
      expect(t, contains('28'));
      expect(t, contains('32'));
      expect(t.startsWith('Many programs'), isTrue);
    });

    test('is urgent right below the limit', () {
      expect(PcController.processWarning(31, 32).startsWith('Almost at'), isTrue);
      expect(PcController.processWarning(33, 32).startsWith('Almost at'), isTrue);
    });
  });
}
