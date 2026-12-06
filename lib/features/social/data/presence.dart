import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/theme/effects.dart';
import '../../auth/data/auth_repository.dart' show supabaseClientProvider;

/// Who has NARO open right now, for "Active now" in chats. Each phone shares
/// only its own account id, and only while the activity status setting is on.
/// Turning it off also hides everyone else's status, both ways.
class PresenceController extends AutoDisposeNotifier<Set<String>> {
  RealtimeChannel? _channel;

  @override
  Set<String> build() {
    final share = ref.watch(activityStatusProvider);
    final client = ref.watch(supabaseClientProvider);
    final me = client.auth.currentUser?.id;
    ref.onDispose(() {
      final channel = _channel;
      _channel = null;
      if (channel != null) client.removeChannel(channel);
    });
    if (!share || me == null) return const {};

    final channel = client.channel('naro-online', opts: RealtimeChannelConfig(key: me));
    _channel = channel;
    channel.onPresenceSync((_) {
      if (_channel != channel) return;
      final online = <String>{};
      for (final entry in channel.presenceState()) {
        for (final presence in entry.presences) {
          final id = presence.payload['user_id'];
          if (id is String) online.add(id);
        }
      }
      state = online;
    });
    channel.subscribe((status, error) {
      if (status == RealtimeSubscribeStatus.subscribed && _channel == channel) {
        channel.track({'user_id': me}).then((_) {}, onError: (Object _) {});
      }
    });
    return const {};
  }
}

final presenceProvider = NotifierProvider.autoDispose<PresenceController, Set<String>>(PresenceController.new);
