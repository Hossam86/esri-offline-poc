import 'package:flutter/material.dart';
import 'package:web/web.dart' as web;

class MapSurface extends StatelessWidget {
  const MapSurface({
    super.key,
    String initialPackage = '',
    bool useWebView = false,
  });

  @override
  Widget build(BuildContext context) => HtmlElementView.fromTagName(
        tagName: 'iframe',
        onElementCreated: (Object element) {
          final frame = element as web.HTMLIFrameElement;
          frame.src = '/map/';
          frame.title = 'Esri offline map module';
          frame.style.width = '100%';
          frame.style.height = '100%';
          frame.style.border = '0';
        },
      );
}
