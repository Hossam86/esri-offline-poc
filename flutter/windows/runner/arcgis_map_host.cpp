#include "arcgis_map_host.h"

#include <flutter/standard_method_codec.h>

#include <QFileInfo>
#include <QFuture>
#include <QMouseEvent>
#include <QWindow>

#include <AttributeListModel.h>
#include <Error.h>
#include <GeoElement.h>
#include <IdentifyLayerResult.h>
#include <Map.h>
#include <MapViewWidget.h>
#include <MobileMapPackage.h>

using namespace Esri::ArcGISRuntime;
using flutter::EncodableList;
using flutter::EncodableValue;

namespace {
QString FeatureName(const QList<IdentifyLayerResult*>& results) {
  for (const auto* result : results) {
    for (const auto* feature : result->geoElements()) {
      for (const auto& field : feature->attributes()->attributeNames()) {
        if (field.contains("name", Qt::CaseInsensitive)) {
          const auto name = feature->attributes()->attributeValue(field).toString();
          if (!name.isEmpty()) return name;
        }
      }
      return QStringLiteral("Feature selected");
    }
    const auto name = FeatureName(result->sublayerResults());
    if (!name.isEmpty()) return name;
  }
  return {};
}
}  // namespace

ArcgisMapHost::ArcgisMapHost(HWND parent, flutter::BinaryMessenger* messenger)
    : channel_(messenger, "offline_mapping/native_map",
               &flutter::StandardMethodCodec::GetInstance()),
      parent_(QWindow::fromWinId(reinterpret_cast<WId>(parent))),
      view_(std::make_unique<MapViewWidget>()) {
  if (parent_) {
    view_->winId();
    view_->windowHandle()->setParent(parent_.get());
  }
  channel_.SetMethodCallHandler([this](const auto& call, auto result) {
    if (call.method_name() == "setBounds") {
      const auto* bounds = std::get_if<EncodableList>(call.arguments());
      if (!parent_) {
        result->Error("host-unavailable", "Could not host the native map window.");
      } else if (!bounds || bounds->size() != 4 ||
                 !std::holds_alternative<int32_t>((*bounds)[0]) ||
                 !std::holds_alternative<int32_t>((*bounds)[1]) ||
                 !std::holds_alternative<int32_t>((*bounds)[2]) ||
                 !std::holds_alternative<int32_t>((*bounds)[3])) {
        result->Error("invalid-bounds", "Expected x, y, width and height.");
      } else {
        view_->show();
        view_->windowHandle()->setGeometry(
            std::get<int32_t>((*bounds)[0]), std::get<int32_t>((*bounds)[1]),
            std::get<int32_t>((*bounds)[2]), std::get<int32_t>((*bounds)[3]));
        result->Success();
      }
    } else if (call.method_name() == "openPackage") {
      const auto* path = std::get_if<std::string>(call.arguments());
      if (!path) {
        result->Error("invalid-path", "Expected a local map package path.");
      } else {
        OpenPackage(*path);
        result->Success();
      }
    } else {
      result->NotImplemented();
    }
  });
  QObject::connect(view_.get(), &MapViewWidget::mouseClicked, view_.get(),
                   [this](QMouseEvent& event) {
    if (!view_->map() || !package_) return;
    (void)view_->identifyLayersAsync(event.position(), 10, false, 1,
                                    package_.get())
        .then(package_.get(), [this](const QList<IdentifyLayerResult*>& results) {
          Send("featureSelected", FeatureName(results).toStdString());
        });
  });
  QObject::connect(view_.get(), &MapViewWidget::geoModelErrorChanged, view_.get(),
                   [this](const Error& error) {
    if (!error.isEmpty()) Send("status", error.message().toStdString());
  });
}

ArcgisMapHost::~ArcgisMapHost() {
  channel_.SetMethodCallHandler(nullptr);
}

void ArcgisMapHost::OpenPackage(const std::string& path) {
  const QFileInfo file(QString::fromStdString(path));
  if (!file.isAbsolute() || !file.isFile() ||
      file.suffix().compare("mmpk", Qt::CaseInsensitive) != 0) {
    Send("status", "Enter an absolute path to a local .mmpk file.");
    return;
  }
  view_->setMap(nullptr);
  package_ = std::make_unique<MobileMapPackage>(file.absoluteFilePath());
  Send("featureSelected", "");
  Send("status", "Opening " + file.fileName().toStdString());
  QObject::connect(package_.get(), &MobileMapPackage::doneLoading, view_.get(),
                   [this](const Error& error) {
    if (!error.isEmpty()) {
      Send("status", error.message().toStdString());
    } else if (package_->maps().isEmpty()) {
      Send("status", "The package contains no maps.");
    } else {
      view_->setMap(package_->maps().first());
      Send("status", "Local package opened.");
    }
  });
  package_->load();
}

void ArcgisMapHost::Send(const char* event, const std::string& text) {
  channel_.InvokeMethod(event, std::make_unique<EncodableValue>(text));
}
