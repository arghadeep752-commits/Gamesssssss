const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// "now", "5m", "3h", "2d", "4w", then a date.
String shortTimeAgo(DateTime time, {DateTime? now}) {
  final current = now ?? DateTime.now();
  final diff = current.difference(time);
  if (diff.inMinutes < 1) return 'now';
  if (diff.inHours < 1) return '${diff.inMinutes}m';
  if (diff.inDays < 1) return '${diff.inHours}h';
  if (diff.inDays < 7) return '${diff.inDays}d';
  if (diff.inDays < 35) return '${diff.inDays ~/ 7}w';
  final day = '${time.day} ${_months[time.month - 1]}';
  return time.year == current.year ? day : '$day ${time.year}';
}

/// "980", "1,204", "12.4K", "3.1M".
String compactCount(int value) {
  if (value < 10000) {
    final text = value.toString();
    if (value < 1000) return text;
    return '${text.substring(0, text.length - 3)},${text.substring(text.length - 3)}';
  }
  if (value < 1000000) return '${_oneDecimal(value / 1000)}K';
  return '${_oneDecimal(value / 1000000)}M';
}

String _oneDecimal(double value) {
  final rounded = (value * 10).floor() / 10;
  return rounded == rounded.roundToDouble() ? rounded.toInt().toString() : rounded.toStringAsFixed(1);
}

/// "1 like", "24 likes".
String plural(int count, String one, String many) => '${compactCount(count)} ${count == 1 ? one : many}';

/// Clock time for chats: "9:41 pm".
String clockTime(DateTime time) {
  final hour = time.hour % 12 == 0 ? 12 : time.hour % 12;
  final minute = time.minute.toString().padLeft(2, '0');
  return '$hour:$minute ${time.hour < 12 ? 'am' : 'pm'}';
}
