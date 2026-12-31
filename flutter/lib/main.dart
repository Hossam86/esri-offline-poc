import 'package:flutter/material.dart';

import 'platform/native/map_surface.dart'
    if (dart.library.js_interop) 'platform/web/map_surface.dart';

void main(List<String> args) =>
    runApp(MappingApp(
      initialPackage: args.isEmpty || args.first == '--webview' ? '' : args.first,
      useWebView: args.contains('--webview'),
    ));

class MappingApp extends StatelessWidget {
  const MappingApp({super.key, this.initialPackage = '', this.useWebView = false});

  final String initialPackage;
  final bool useWebView;
  @override
  Widget build(BuildContext context) => MaterialApp(
        debugShowCheckedModeBanner: false,
        title: 'Esri offline mapping POC',
        home: Scaffold(
          appBar: AppBar(title: const Text('Esri offline mapping POC')),
          body: MapSurface(initialPackage: initialPackage, useWebView: useWebView),
        ),
      );
}
