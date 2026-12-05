import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../native.dart';
import 'theme.dart';

class LogPage extends StatefulWidget {
  const LogPage({super.key});

  @override
  State<LogPage> createState() => _LogPageState();
}

class _LogPageState extends State<LogPage> {
  String _log = '';
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _refresh();
  }

  Future<void> _refresh() async {
    setState(() => _loading = true);
    String text;
    try {
      text = await Native.readLog(maxBytes: 200000);
    } catch (e) {
      text = 'Could not read the log: $e';
    }
    if (mounted) {
      setState(() {
        _log = text.isEmpty ? 'No log yet. Start the PC first.' : text;
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: const Text('PC log'),
          actions: [
            IconButton(
              tooltip: 'Copy',
              icon: const Icon(Icons.copy_rounded),
              onPressed: () {
                Clipboard.setData(ClipboardData(text: _log));
                ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Log copied')));
              },
            ),
            IconButton(tooltip: 'Refresh', icon: const Icon(Icons.refresh_rounded), onPressed: _refresh),
          ],
        ),
        body: _loading
            ? const Center(child: CircularProgressIndicator())
            : SingleChildScrollView(
                reverse: true,
                padding: const EdgeInsets.all(14),
                child: SelectableText(
                  _log,
                  style: const TextStyle(fontFamily: 'monospace', fontSize: 11.5, height: 1.35, color: CpcColors.text),
                ),
              ),
      );
}
