import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Desktop size in pixels.
@immutable
class Resolution {
  const Resolution(this.width, this.height);

  final int width;
  final int height;

  @override
  String toString() => '$width×$height';

  @override
  bool operator ==(Object other) => other is Resolution && other.width == width && other.height == height;

  @override
  int get hashCode => Object.hash(width, height);
}

class SizePreset {
  const SizePreset(this.id, this.width, this.title, this.subtitle);

  final String id;
  final int width;
  final String title;
  final String subtitle;
}

const sizePresets = <SizePreset>[
  SizePreset('w1024', 1024, 'Big', 'Largest text and buttons, easiest to tap'),
  SizePreset('w1280', 1280, 'Normal', 'Recommended for phones'),
  SizePreset('w1600', 1600, 'More space', 'Smaller text, more on screen'),
  SizePreset('w1920', 1920, 'Full HD', 'Like a laptop screen; tiny on a phone'),
];

/// Picks a desktop size that fills a landscape screen of [screenW]×[screenH]
/// (any orientation) for the preset width. Height is kept even and ≥ 480.
Resolution resolutionFor(String presetId, num screenW, num screenH) {
  final preset = sizePresets.firstWhere((p) => p.id == presetId, orElse: () => sizePresets[1]);
  final long = max(screenW, screenH).toDouble();
  final short = min(screenW, screenH).toDouble();
  var aspect = long > 0 && short > 0 ? short / long : 9 / 16;
  aspect = aspect.clamp(0.42, 0.75);
  var h = max(480, (preset.width * aspect).round());
  h -= h % 2;
  return Resolution(preset.width, h);
}

/// The size preset whose width matches [width], if any.
String? presetForWidth(int width) {
  for (final p in sizePresets) {
    if (p.width == width) return p.id;
  }
  return null;
}

/// App settings stored with shared_preferences.
class AppSettings extends ChangeNotifier {
  AppSettings._(this._prefs);

  final SharedPreferences _prefs;

  static Future<AppSettings> load() async => AppSettings._(await SharedPreferences.getInstance());

  String get sizePreset => _prefs.getString('sizePreset') ?? 'w1280';
  set sizePreset(String v) => _set(() => _prefs.setString('sizePreset', v));

  /// noVNC JPEG quality 0-9.
  int get quality => _prefs.getInt('quality') ?? 6;
  set quality(int v) => _set(() => _prefs.setInt('quality', v.clamp(0, 9)));

  bool get keepScreenOn => _prefs.getBool('keepScreenOn') ?? true;
  set keepScreenOn(bool v) => _set(() => _prefs.setBool('keepScreenOn', v));

  bool get shareStorage => _prefs.getBool('shareStorage') ?? true;
  set shareStorage(bool v) => _set(() => _prefs.setBool('shareStorage', v));

  /// Runs proot without its seccomp acceleration (slower, for odd phones).
  bool get compatMode => _prefs.getBool('compatMode') ?? false;
  set compatMode(bool v) => _set(() => _prefs.setBool('compatMode', v));

  /// The desktop's VNC password (VNC uses at most 8 characters).
  String get vncPassword {
    var v = _prefs.getString('vncPassword');
    if (v == null || v.length != 8) {
      v = randomPassword();
      _prefs.setString('vncPassword', v);
    }
    return v;
  }

  void _set(Future<bool> Function() write) {
    write();
    notifyListeners();
  }
}

String randomPassword([int length = 8]) {
  const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  final r = Random.secure();
  return List.generate(length, (_) => chars[r.nextInt(chars.length)]).join();
}
