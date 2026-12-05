String formatBytes(num bytes) {
  if (bytes < 1024) return '${bytes.round()} B';
  const units = ['KB', 'MB', 'GB', 'TB'];
  double v = bytes / 1024;
  var i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  final digits = v >= 100 || i == 0 ? 0 : 1;
  return '${v.toStringAsFixed(digits)} ${units[i]}';
}

String formatDuration(Duration d) {
  if (d.inSeconds < 60) return '${d.inSeconds.clamp(1, 59)} s';
  if (d.inMinutes < 60) {
    final s = d.inSeconds % 60;
    return s == 0 ? '${d.inMinutes} min' : '${d.inMinutes} min ${s}s';
  }
  return '${d.inHours} h ${d.inMinutes % 60} min';
}
