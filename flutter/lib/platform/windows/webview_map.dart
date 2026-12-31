import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:webview_windows/webview_windows.dart';

class WindowsWebViewMap extends StatefulWidget {
  const WindowsWebViewMap({super.key});

  @override
  State<WindowsWebViewMap> createState() => _WindowsWebViewMapState();
}

class _WindowsWebViewMapState extends State<WindowsWebViewMap> {
  static const _mapUrl = 'http://localhost:8080/map/';
  final _controller = WebviewController();
  StreamSubscription<dynamic>? _messages;
  StreamSubscription<WebErrorStatus>? _loadErrors;
  Future<void>? _startup;
  bool _ready = false;
  String? _error;
  String _feature = 'No feature selected';

  @override
  void initState() {
    super.initState();
    _startup = _initialize();
  }

  Future<void> _initialize() async {
    try {
      if (await WebviewController.getWebViewVersion() == null) {
        throw StateError('Install the Microsoft Edge WebView2 Runtime.');
      }
      final appData = Platform.environment['LOCALAPPDATA'];
      if (appData == null || appData.isEmpty) {
        throw StateError('LOCALAPPDATA is unavailable for the WebView2 profile.');
      }
      await WebviewController.initializeEnvironment(
        userDataPath: '$appData\\EsriOfflineMappingPoc\\WebView2',
      );
      if (!mounted) return;
      await _controller.initialize();
      if (!mounted) return;
      _messages = _controller.webMessage.listen((message) {
        if (mounted && message is String) setState(() => _feature = message);
      });
      _loadErrors = _controller.onLoadError.listen((error) {
        if (mounted) {
          setState(() => _error = 'Could not load the map (${error.name}).');
        }
      });
      await _controller.addScriptToExecuteOnDocumentCreated(r'''
        if (location.origin === 'http://localhost:8080') {
          document.addEventListener('DOMContentLoaded', () => {
            const feature = document.getElementById('feature');
            if (!feature) return;
            const publish = () => chrome.webview.postMessage(feature.textContent);
            new MutationObserver(publish).observe(feature, {
              childList: true, subtree: true, characterData: true,
            });
            publish();
          });
        }
      ''');
      if (!mounted) return;
      setState(() => _ready = true);
      await _controller.loadUrl(_mapUrl);
    } catch (error) {
      if (mounted) setState(() => _error = error.toString());
    }
  }

  Future<void> _reload() async {
    setState(() => _error = null);
    try {
      await _controller.loadUrl(_mapUrl);
    } catch (error) {
      if (mounted) setState(() => _error = error.toString());
    }
  }

  @override
  void dispose() {
    unawaited(_disposeWebView());
    super.dispose();
  }

  Future<void> _disposeWebView() async {
    await _startup;
    await _messages?.cancel();
    await _loadErrors?.cancel();
    await _controller.dispose();
  }

  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ListTile(
            title: const Text('Windows WebView2 comparison'),
            subtitle: Text(_error ?? _feature),
            trailing: IconButton(
              tooltip: 'Reload map',
              onPressed: _ready ? _reload : null,
              icon: const Icon(Icons.refresh),
            ),
          ),
          Expanded(
            child: _error != null
                ? const Center(
                    child: Text('For first use, start the POC server on port 8080.'),
                  )
                : _ready
                    ? Webview(_controller)
                    : const Center(child: CircularProgressIndicator()),
          ),
        ],
      );
}
