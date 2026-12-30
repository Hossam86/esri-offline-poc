import 'package:flutter/material.dart';
import 'package:web/web.dart' as web;
void main() => runApp(const MappingApp());
class MappingApp extends StatelessWidget {
  const MappingApp({super.key});
  @override
  Widget build(BuildContext context) => MaterialApp(
    debugShowCheckedModeBanner: false,
    title: 'Esri offline mapping POC',
    home: Scaffold(
      appBar: AppBar(title: const Text('Option C | Flutter Web integration')),
      body: HtmlElementView.fromTagName(
        tagName: 'iframe',
        onElementCreated: (Object element) {
          final frame = element as web.HTMLIFrameElement;
          frame.src = '/map/';
          frame.title = 'Esri offline map module';
          frame.style.width = '100%';
          frame.style.height = '100%';
          frame.style.border = '0';
        },
      ),
    ),
  );
}
