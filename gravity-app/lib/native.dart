import 'package:flutter/services.dart';

/// Calls into the Android side (MainActivity.java): storage paths, APK export, install, share,
/// file import and project zips.
class Native {
  static const _ch = MethodChannel('gravity/native');
  static void Function(String message, int percent)? onProgress;

  static void init() {
    _ch.setMethodCallHandler((call) async {
      if (call.method == 'progress') {
        final a = Map<String, dynamic>.from(call.arguments as Map);
        onProgress?.call('${a['msg'] ?? ''}', (a['pct'] as num?)?.toInt() ?? 0);
      }
      return null;
    });
  }

  static Future<Map<String, dynamic>> _map(String method, [Map<String, dynamic>? args]) async {
    final r = await _ch.invokeMethod<dynamic>(method, args);
    if (r is Map) return Map<String, dynamic>.from(r);
    return <String, dynamic>{'ok': r == true};
  }

  static Future<String> filesDir() async => (await _ch.invokeMethod<String>('filesDir')) ?? '';
  static Future<String> appVersion() async => (await _ch.invokeMethod<String>('appVersion')) ?? '1.0';
  static Future<Map<String, dynamic>> extractWeb(String dest, String version) => _map('extractWeb', {'dest': dest, 'version': version});
  static Future<Map<String, dynamic>> exportApk(Map<String, dynamic> args) => _map('exportApk', args);
  static Future<void> installApk(String path) => _ch.invokeMethod('installApk', {'path': path});
  static Future<void> shareFile(String path, String mime) => _ch.invokeMethod('shareFile', {'path': path, 'mime': mime});
  static Future<Map<String, dynamic>> pickFiles(String destDir) => _map('pickFiles', {'dest': destDir});
  static Future<Map<String, dynamic>> exportProjectZip(String dir, String name) => _map('exportProjectZip', {'dir': dir, 'name': name});
  static Future<Map<String, dynamic>> importProjectZip(String root) => _map('importProjectZip', {'root': root});
  static Future<void> openUrl(String url) => _ch.invokeMethod('openUrl', {'url': url});
  static Future<void> vibrate(int ms) => _ch.invokeMethod('vibrate', {'ms': ms});
  static Future<void> keepScreenOn(bool on) => _ch.invokeMethod('keepScreenOn', {'on': on});
}
