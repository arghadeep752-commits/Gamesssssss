import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';

import 'downloader.dart';
import 'format.dart';
import 'native.dart';
import 'settings.dart';
import 'system_manifest.dart';

enum PcPhase { idle, preparing, downloading, verifying, installing, booting, running, stopping, error }

/// An error with a message meant for the user.
class UserFacingError implements Exception {
  UserFacingError(this.message);

  final String message;

  @override
  String toString() => message;
}

class _Cancelled implements Exception {}

/// Owns the PC's life cycle: first-time install, boot, run, shut down.
class PcController extends ChangeNotifier {
  PcController(this.settings);

  final AppSettings settings;

  DeviceInfo? device;
  PcPhase phase = PcPhase.idle;
  bool installed = false;
  double? progress; // 0..1, or null for "busy"
  String detail = '';
  String? error;
  int received = 0;
  int total = 0;
  double speed = 0;
  Resolution? resolution;

  String _serviceState = 'stopped';
  String _serviceMessage = '';
  bool _cancel = false;
  StreamSubscription<Map<String, dynamic>>? _events;
  final _notices = StreamController<String>.broadcast();

  /// Short messages for the desktop screen (for example: too many processes).
  Stream<String> get notices => _notices.stream;

  String get pcDir => '${device?.filesDir ?? ''}/pc';
  String get rootfs => '$pcDir/rootfs';
  String get serviceState => _serviceState;

  bool get busy => const {
        PcPhase.preparing,
        PcPhase.downloading,
        PcPhase.verifying,
        PcPhase.installing,
        PcPhase.booting,
        PcPhase.stopping,
      }.contains(phase);

  bool get running => phase == PcPhase.running;

  Future<void> init() async {
    device = await Native.info();
    installed = await File('$rootfs/.cloudpc-installed').exists();
    if (installed) {
      // A system for another processor (e.g. copied from an emulator) is reinstalled.
      final archFile = File('$rootfs/.cloudpc-arch');
      final arch = await archFile.exists() ? (await archFile.readAsString()).trim() : null;
      if (arch != null && arch != device!.systemArch) installed = false;
    }
    _events = Native.events.listen(_onEvent);
    final state = await Native.pcState();
    _serviceState = state['state'] as String? ?? 'stopped';
    if (_serviceState == 'running' || _serviceState == 'starting') {
      // The PC kept running while the app was closed.
      phase = PcPhase.running;
      detail = 'Your PC is running';
    }
    _log('init: installed=$installed service=$_serviceState abi=${device?.abi} sdk=${device?.sdk}');
  }

  @override
  void dispose() {
    _events?.cancel();
    _notices.close();
    super.dispose();
  }

  void _onEvent(Map<String, dynamic> e) {
    switch (e['type']) {
      case 'install':
        if (phase == PcPhase.installing) {
          final read = (e['read'] as num).toDouble();
          final all = (e['total'] as num).toDouble();
          progress = all > 0 ? (read / all).clamp(0.0, 1.0) : null;
          detail = 'Installing… ${e['entries']} files';
          notifyListeners();
        }
        break;
      case 'procs':
        final count = (e['count'] as num?)?.toInt() ?? 0;
        final limit = (e['limit'] as num?)?.toInt() ?? 32;
        _log('process warning $count/$limit');
        _notices.add(processWarning(count, limit));
        break;
      case 'pc':
        _serviceState = e['state'] as String? ?? 'stopped';
        _serviceMessage = e['message'] as String? ?? '';
        _log('service: $_serviceState $_serviceMessage');
        if (_serviceState == 'exited' && phase == PcPhase.running) {
          phase = PcPhase.error;
          error = _serviceMessage.isNotEmpty ? _serviceMessage : 'Your PC stopped.';
        } else if (_serviceState == 'stopped' && phase == PcPhase.running) {
          phase = PcPhase.idle;
          detail = '';
        }
        notifyListeners();
        break;
    }
  }

  /// Installs the PC system if needed, then boots the desktop.
  Future<bool> start(Resolution res) async {
    if (busy) return false;
    if (running) return true;
    error = null;
    _cancel = false;
    try {
      if (!installed) await _install();
      await _boot(res);
      return true;
    } on _Cancelled {
      phase = PcPhase.idle;
      detail = '';
      progress = null;
      _log('cancelled');
      notifyListeners();
      return false;
    } on DownloadCancelled {
      phase = PcPhase.idle;
      detail = '';
      progress = null;
      notifyListeners();
      return false;
    } catch (e, st) {
      _log('start failed: $e\n$st');
      phase = PcPhase.error;
      error = _friendly(e);
      progress = null;
      notifyListeners();
      return false;
    }
  }

  void cancel() {
    _cancel = true;
    if (phase == PcPhase.installing) Native.cancelInstall();
  }

  void _check() {
    if (_cancel) throw _Cancelled();
  }

  void _set(PcPhase p, String text, {double? value}) {
    phase = p;
    detail = text;
    progress = value;
    _log('phase: ${p.name} $text');
    notifyListeners();
  }

  Future<void> _install() async {
    _set(PcPhase.preparing, 'Checking your phone…');
    final d = device = await Native.info();
    final arch = d.systemArch;
    if (arch == null) {
      throw UserFacingError('Your phone (${d.abi}) is not supported. Cloud PC needs a 64-bit phone.');
    }
    if (!d.prootPresent) {
      throw UserFacingError('This APK was made for a different kind of phone. Install the "arm64-v8a" APK from the Releases page.');
    }

    _set(PcPhase.preparing, 'Getting the PC system details…');
    final manifest = await SystemManifest.fetch(arch);
    _check();
    final need = manifest.size + manifest.unpackedBytes + 300 * 1024 * 1024;
    if (d.freeBytes < need) {
      throw UserFacingError('Not enough free storage. Cloud PC needs about ${formatBytes(need)} free, '
          'but your phone has ${formatBytes(d.freeBytes)}. Free up some space and tap Start again.');
    }

    final archive = File('$pcDir/download/${manifest.file}');
    final ready = await archive.exists() && await archive.length() == manifest.size;
    if (!ready) {
      total = manifest.size;
      received = 0;
      speed = 0;
      _set(PcPhase.downloading, 'Downloading the PC system…', value: 0);
      await Downloader().download(
        manifest.url,
        archive,
        expectedSize: manifest.size,
        isCancelled: () => _cancel,
        onProgress: (got, all, bps) {
          received = got;
          total = all;
          speed = bps;
          progress = all > 0 ? got / all : null;
          final left = bps > 0 ? Duration(seconds: ((all - got) / bps).round()) : null;
          detail = '${formatBytes(got)} of ${formatBytes(all)}'
              '${bps > 0 ? ' · ${formatBytes(bps)}/s' : ''}'
              '${left != null ? ' · ${formatDuration(left)} left' : ''}';
          notifyListeners();
        },
      );
    }
    _check();

    _set(PcPhase.verifying, 'Checking the download…');
    final sha = await Native.sha256(archive.path);
    if (sha.toLowerCase() != manifest.sha256) {
      await archive.delete();
      throw UserFacingError('The download was damaged. Tap Start to download it again.');
    }
    _check();

    _set(PcPhase.installing, 'Installing the PC system…', value: 0);
    try {
      await Native.install(archive.path, rootfs);
      await File('$rootfs/.cloudpc-arch').writeAsString(arch);
    } catch (e) {
      if ('$e'.contains('cancelled')) throw _Cancelled();
      rethrow;
    }
    installed = true;
    try {
      await archive.delete(); // free the space; the system is unpacked now
    } catch (_) {}
  }

  Future<void> _boot(Resolution res) async {
    _set(PcPhase.booting, 'Starting your PC…');
    var storage = false;
    if (settings.shareStorage) {
      try {
        storage = await Native.requestStorage();
      } catch (_) {}
    }
    resolution = res;
    _serviceState = 'starting';
    _serviceMessage = '';
    await Native.startPc({
      'rootfs': rootfs,
      'width': res.width,
      'height': res.height,
      'dpi': 96,
      'password': settings.vncPassword,
      'storage': storage,
      'compat': settings.compatMode,
    });

    final watch = Stopwatch()..start();
    while (true) {
      _check();
      if (_serviceState == 'exited' || _serviceState == 'stopped') {
        final log = await Native.readLog(maxBytes: 1500);
        throw UserFacingError('Your PC could not start. ${_serviceMessage.isNotEmpty ? _serviceMessage : ''}'
            '${log.isNotEmpty ? '\n\nLast log lines:\n${_tail(log, 8)}' : ''}');
      }
      if (await desktopReachable()) break;
      if (watch.elapsed > const Duration(minutes: 4)) {
        throw UserFacingError('Your PC is taking too long to start. Close other apps and try again.');
      }
      final secs = watch.elapsed.inSeconds;
      final text = secs < 10 ? 'Starting your PC…' : 'Starting the desktop… ${secs}s';
      if (text != detail) {
        detail = text;
        notifyListeners();
      }
      await Future<void>.delayed(const Duration(milliseconds: 700));
    }
    _set(PcPhase.running, 'Your PC is running');
  }

  /// True when the desktop's web client answers on 127.0.0.1:6080.
  static Future<bool> desktopReachable() async {
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 2);
    try {
      final request = await client.getUrl(Uri.parse('http://127.0.0.1:6080/cloudpc.html'));
      final response = await request.close().timeout(const Duration(seconds: 3));
      await response.drain<void>();
      return response.statusCode == HttpStatus.ok;
    } catch (_) {
      return false;
    } finally {
      client.close(force: true);
    }
  }

  Future<void> stop() async {
    if (phase == PcPhase.stopping) return;
    _set(PcPhase.stopping, 'Shutting down…');
    await Native.stopPc();
    final watch = Stopwatch()..start();
    while ((_serviceState == 'running' || _serviceState == 'starting' || _serviceState == 'stopping') &&
        watch.elapsed < const Duration(seconds: 12)) {
      await Future<void>.delayed(const Duration(milliseconds: 250));
    }
    _set(PcPhase.idle, '');
  }

  /// Deletes the installed PC system (files inside the PC are lost).
  Future<void> reset() async {
    if (_serviceState == 'running' || _serviceState == 'starting') await stop();
    _set(PcPhase.preparing, 'Removing the PC system…');
    await Native.deletePath(pcDir);
    installed = false;
    _set(PcPhase.idle, '');
  }

  /// Clears an error so the home screen shows the normal state again.
  void dismissError() {
    if (phase == PcPhase.error) {
      phase = PcPhase.idle;
      error = null;
      notifyListeners();
    }
  }

  String _friendly(Object e) {
    if (e is UserFacingError) return e.message;
    if (e is SocketException || e is HandshakeException || e is TimeoutException) {
      return 'No internet connection (or it is very slow). Connect to Wi-Fi or mobile data and tap Start again. '
          'The download continues where it stopped.';
    }
    if (e is HttpException) return 'The download server had a problem (${e.message}). Tap Start to try again.';
    final text = '$e';
    if (text.contains('No space') || text.contains('ENOSPC')) {
      return 'Your phone ran out of storage. Free up some space and tap Start again.';
    }
    return 'Something went wrong: $text';
  }

  static String _tail(String text, int lines) {
    final all = text.trim().split('\n');
    return all.sublist(all.length > lines ? all.length - lines : 0).join('\n');
  }

  /// Text shown on the desktop when the PC gets close to Android's limit on
  /// background processes per app.
  static String processWarning(int count, int limit) {
    if (count >= limit - 1) {
      return 'Almost at Android\'s limit: $count of $limit background processes. '
          'Close a window now, or Android may stop your PC.';
    }
    return 'Many programs are open: $count of the $limit background processes Android allows. '
        'Close windows you are not using.';
  }

  static void _log(String message) => debugPrint('CPC: $message');
}
