import 'package:flutter/services.dart';

/// Device facts reported by the Android side.
class DeviceInfo {
  DeviceInfo(this.raw);

  final Map<String, dynamic> raw;

  String get abi => raw['abi'] as String? ?? 'arm64-v8a';
  int get sdk => (raw['sdk'] as num?)?.toInt() ?? 0;
  String get release => raw['release'] as String? ?? '';
  String get model => raw['model'] as String? ?? '';
  String get filesDir => raw['filesDir'] as String? ?? '';
  int get totalRam => (raw['totalRam'] as num?)?.toInt() ?? 0;
  int get availRam => (raw['availRam'] as num?)?.toInt() ?? 0;
  int get freeBytes => (raw['freeBytes'] as num?)?.toInt() ?? 0;
  int get cpus => (raw['cpus'] as num?)?.toInt() ?? 0;
  int get screenW => (raw['screenW'] as num?)?.toInt() ?? 0;
  int get screenH => (raw['screenH'] as num?)?.toInt() ?? 0;
  bool get prootPresent => raw['prootPresent'] == true;

  /// ABI of the app's own native code (the bundled proot): arm64 or x86_64.
  String get appAbi => raw['appAbi'] as String? ?? '';

  /// The PC system flavour that matches the bundled proot, or null when
  /// unsupported. Emulators often list arm64 too (through translation), so
  /// the APK's own ABI decides, not the list of ABIs the phone accepts.
  String? get systemArch {
    switch (appAbi) {
      case 'arm64':
      case 'arm64-v8a':
      case 'aarch64':
        return 'arm64';
      case 'x86_64':
        return 'amd64';
    }
    final primary = (raw['abis'] as List?)?.cast<String>().firstOrNull ?? abi;
    if (primary == 'arm64-v8a') return 'arm64';
    if (primary == 'x86_64') return 'amd64';
    return null;
  }
}

/// Calls into the Kotlin side (MainActivity / PcService / RootfsInstaller).
class Native {
  static const _method = MethodChannel('cloudpc/native');
  static const _eventChannel = EventChannel('cloudpc/events');
  static Stream<Map<String, dynamic>>? _events;

  /// PC state ({type: pc, state, exitCode, message}) and install progress
  /// ({type: install, read, total, entries}) events.
  static Stream<Map<String, dynamic>> get events => _events ??= _eventChannel
      .receiveBroadcastStream()
      .map((e) => Map<String, dynamic>.from(e as Map))
      .asBroadcastStream();

  static Future<DeviceInfo> info() async =>
      DeviceInfo(Map<String, dynamic>.from(await _method.invokeMethod('info') as Map));

  static Future<String> sha256(String path) async =>
      await _method.invokeMethod<String>('sha256', {'path': path}) ?? '';

  static Future<int> install(String archive, String dest) async =>
      await _method.invokeMethod<int>('install', {'archive': archive, 'dest': dest}) ?? 0;

  static Future<void> cancelInstall() => _method.invokeMethod('cancelInstall');

  static Future<void> startPc(Map<String, Object?> args) => _method.invokeMethod('startPc', args);

  static Future<void> stopPc() => _method.invokeMethod('stopPc');

  static Future<Map<String, dynamic>> pcState() async =>
      Map<String, dynamic>.from(await _method.invokeMethod('pcState') as Map);

  static Future<String> readLog({int maxBytes = 65536}) async =>
      await _method.invokeMethod<String>('readLog', {'maxBytes': maxBytes}) ?? '';

  static Future<void> deletePath(String path) => _method.invokeMethod('deletePath', {'path': path});

  static Future<bool> hasStorage() async => await _method.invokeMethod<bool>('hasStorage') ?? false;

  static Future<bool> requestStorage() async => await _method.invokeMethod<bool>('requestStorage') ?? false;

  static Future<void> keepScreenOn(bool on) => _method.invokeMethod('keepScreenOn', {'on': on});

  /// True once if the app was opened with `--ez autostart true` (used by tests).
  static Future<bool> takeAutostart() async => await _method.invokeMethod<bool>('takeAutostart') ?? false;
}
