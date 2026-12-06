import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'theme_mode_controller.dart';

/// Glass blur and 3D motion. On by default; people on slower phones can turn
/// them off in Settings, and they stay off when the phone asks for less motion.
class EffectsController extends Notifier<bool> {
  static const _key = 'naro.effects';

  @override
  bool build() => ref.watch(sharedPreferencesProvider).getBool(_key) ?? true;

  Future<void> set(bool on) async {
    state = on;
    await ref.read(sharedPreferencesProvider).setBool(_key, on);
  }
}

final effectsProvider = NotifierProvider<EffectsController, bool>(EffectsController.new);

/// Shows the activity status ("Active now") to the people you message.
class ActivityStatusController extends Notifier<bool> {
  static const _key = 'naro.activity_status';

  @override
  bool build() => ref.watch(sharedPreferencesProvider).getBool(_key) ?? true;

  Future<void> set(bool on) async {
    state = on;
    await ref.read(sharedPreferencesProvider).setBool(_key, on);
  }
}

final activityStatusProvider = NotifierProvider<ActivityStatusController, bool>(ActivityStatusController.new);

/// Passes the effects setting down the tree so any widget can read it
/// without a provider.
class NaroEffects extends InheritedWidget {
  const NaroEffects({super.key, required this.enabled, required super.child});

  final bool enabled;

  static bool of(BuildContext context) {
    final scope = context.dependOnInheritedWidgetOfExactType<NaroEffects>();
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    return (scope?.enabled ?? true) && !reduceMotion;
  }

  @override
  bool updateShouldNotify(NaroEffects oldWidget) => oldWidget.enabled != enabled;
}
