#pragma once

#include <flutter/method_channel.h>
#include <windows.h>

#include <memory>

class QWindow;
namespace Esri::ArcGISRuntime {
class MapViewWidget;
class MobileMapPackage;
}

class ArcgisMapHost {
 public:
  ArcgisMapHost(HWND parent, flutter::BinaryMessenger* messenger);
  ~ArcgisMapHost();

 private:
  void OpenPackage(const std::string& path);
  void Send(const char* event, const std::string& text);

  flutter::MethodChannel<flutter::EncodableValue> channel_;
  std::unique_ptr<QWindow> parent_;
  std::unique_ptr<Esri::ArcGISRuntime::MobileMapPackage> package_;
  std::unique_ptr<Esri::ArcGISRuntime::MapViewWidget> view_;
};
