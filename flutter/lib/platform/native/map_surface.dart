import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../windows/webview_map.dart';

class MapSurface extends StatefulWidget {
  const MapSurface({
    super.key,
    this.initialPackage = '',
    this.useWebView = false,
  });

  final String initialPackage;
  final bool useWebView;

  @override
  State<MapSurface> createState() => _MapSurfaceState();
}

class _MapSurfaceState extends State<MapSurface> {
  static const _channel = MethodChannel('offline_mapping/native_map');

  final _viewport = GlobalKey();
  late final _path = TextEditingController(text: widget.initialPackage);
  Rect? _lastBounds;
  String _status = 'Open a local mobile map package.';
  String _feature = '';
  bool _unavailable = false;

  @override
  void initState() {
    super.initState();
    if (!Platform.isWindows || widget.useWebView) return;
    _channel.setMethodCallHandler((call) async {
      if (!mounted) return;
      switch (call.method) {
        case 'status':
          setState(() => _status = call.arguments as String);
        case 'featureSelected':
          setState(() => _feature = call.arguments as String);
      }
    });
    if (widget.initialPackage.isNotEmpty) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _open();
      });
    }
  }

  @override
  void dispose() {
    if (Platform.isWindows && !widget.useWebView) {
      _channel.setMethodCallHandler(null);
    }
    _path.dispose();
    super.dispose();
  }

  Future<void> _invoke(String method, Object argument) async {
    try {
      await _channel.invokeMethod<void>(method, argument);
    } on MissingPluginException {
      if (!mounted) return;
      setState(() {
        _unavailable = true;
        _status = 'This build does not include the ArcGIS SDK.';
      });
    } on PlatformException catch (error) {
      if (mounted) setState(() => _status = error.message ?? error.code);
    }
  }

  void _open() => _invoke('openPackage', _path.text.trim());

  void _syncBounds() {
    final box = _viewport.currentContext?.findRenderObject() as RenderBox?;
    if (!mounted || _unavailable || box == null || !box.hasSize) return;
    final bounds = box.localToGlobal(Offset.zero) & box.size;
    if (_lastBounds == bounds) return;
    _lastBounds = bounds;
    _invoke('setBounds', [
      bounds.left.round(),
      bounds.top.round(),
      bounds.width.round(),
      bounds.height.round(),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    if (!Platform.isWindows) {
      return const Center(child: Text('Native ArcGIS map is not connected yet.'));
    }
    if (widget.useWebView) return const WindowsWebViewMap();
    return Row(
      children: [
        SizedBox(
          width: 290,
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              TextField(
                controller: _path,
                decoration: const InputDecoration(labelText: 'Local .mmpk path'),
                enabled: !_unavailable,
                onSubmitted: (_) => _open(),
              ),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: _unavailable ? null : _open,
                child: const Text('Open map'),
              ),
              const SizedBox(height: 16),
              Text(_status),
              const SizedBox(height: 16),
              Text(_feature.isEmpty ? 'No feature selected' : _feature),
            ],
          ),
        ),
        Expanded(
          child: LayoutBuilder(
            builder: (context, constraints) {
              WidgetsBinding.instance.addPostFrameCallback((_) => _syncBounds());
              return ColoredBox(
                key: _viewport,
                color: Theme.of(context).colorScheme.surfaceContainer,
                child: const SizedBox.expand(),
              );
            },
          ),
        ),
      ],
    );
  }
}
