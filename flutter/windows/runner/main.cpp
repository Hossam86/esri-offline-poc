#include <flutter/dart_project.h>
#include <flutter/flutter_view_controller.h>
#include <windows.h>

#include "flutter_window.h"
#include "utils.h"

#ifdef POC_NATIVE_ARCGIS
#include <QApplication>
#include <QCoreApplication>
#endif

int APIENTRY wWinMain(_In_ HINSTANCE instance, _In_opt_ HINSTANCE prev,
                      _In_ wchar_t *command_line, _In_ int show_command) {
  // Attach to console when present (e.g., 'flutter run') or create a
  // new console when running with a debugger.
  if (!::AttachConsole(ATTACH_PARENT_PROCESS) && ::IsDebuggerPresent()) {
    CreateAndAttachConsole();
  }

  // Initialize COM, so that it is available for use in the library and/or
  // plugins.
  ::CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);

#ifdef POC_NATIVE_ARCGIS
  int qt_argc = 1;
  char qt_name[] = "offline_mapping_poc";
  char* qt_argv[] = {qt_name, nullptr};
  QApplication qt_app(qt_argc, qt_argv);
  // Flutter owns the Win32 message loop. Dispatch queued Qt work on the
  // same UI thread, including when the map is idle.
  const UINT_PTR qt_timer = SetTimer(nullptr, 0, 16, nullptr);
#endif

  flutter::DartProject project(L"data");

  std::vector<std::string> command_line_arguments =
      GetCommandLineArguments();

  project.set_dart_entrypoint_arguments(std::move(command_line_arguments));

  FlutterWindow window(project);
  Win32Window::Point origin(10, 10);
  Win32Window::Size size(1280, 720);
  if (!window.Create(L"offline_mapping_poc", origin, size)) {
    return EXIT_FAILURE;
  }
  window.SetQuitOnClose(true);

  ::MSG msg;
  while (::GetMessage(&msg, nullptr, 0, 0)) {
#ifdef POC_NATIVE_ARCGIS
    if (!msg.hwnd && msg.message == WM_TIMER && msg.wParam == qt_timer) {
      QCoreApplication::processEvents();
      continue;
    }
#endif
    ::TranslateMessage(&msg);
    ::DispatchMessage(&msg);
  }

#ifdef POC_NATIVE_ARCGIS
  KillTimer(nullptr, qt_timer);
#endif
  ::CoUninitialize();
  return EXIT_SUCCESS;
}
