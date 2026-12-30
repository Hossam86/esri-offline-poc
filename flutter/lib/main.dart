import 'package:flutter/material.dart';

import 'platform/native/map_surface.dart'
    if (dart.library.js_interop) 'platform/web/map_surface.dart';

void main() => runApp(const MappingApp());

class MappingApp extends StatelessWidget {
  const MappingApp({super.key});
  @override
  Widget build(BuildContext context) => MaterialApp(
        debugShowCheckedModeBanner: false,
        title: 'Esri offline mapping POC',
        home: Scaffold(
          appBar: AppBar(title: const Text('Esri offline mapping POC')),
          body: const MapSurface(),
        ),
      );
}
