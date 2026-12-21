import Flutter
import UIKit
import VisionKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  static var incomingChannel: FlutterMethodChannel?
  static var pendingIncoming = [[String: String]]()
  static var listenerReady = false

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  override func application(
    _ app: UIApplication,
    open url: URL,
    options: [UIApplication.OpenURLOptionsKey: Any] = [:]
  ) -> Bool {
    AppDelegate.handleIncomingURL(url)
    return true
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
    if let registrar = engineBridge.pluginRegistry.registrar(forPlugin: "IncomingFilesPlugin") {
      AppDelegate.attachIncomingChannel(messenger: registrar.messenger())
      let camera = FlutterMethodChannel(name: "greenlight/scanner", binaryMessenger: registrar.messenger())
      camera.setMethodCallHandler { call, reply in
        guard call.method == "scan" else { reply(FlutterMethodNotImplemented); return }
        Scanner.shared.start(reply)
      }
    }
  }

  static func attachIncomingChannel(messenger: FlutterBinaryMessenger) {
    let channel = FlutterMethodChannel(
      name: "greenlight/incoming_file",
      binaryMessenger: messenger
    )
    listenerReady = false
    channel.setMethodCallHandler { call, result in
      if call.method == "takePending" {
        listenerReady = true
        result(pendingIncoming)
        pendingIncoming.removeAll()
      } else {
        result(FlutterMethodNotImplemented)
      }
    }
    incomingChannel = channel
  }

  static func handleIncomingURL(_ url: URL) {
    guard url.isFileURL else { return }
    let scoped = url.startAccessingSecurityScopedResource()
    defer {
      if scoped { url.stopAccessingSecurityScopedResource() }
    }

    let rawName = url.lastPathComponent.isEmpty ? "document" : url.lastPathComponent
    let invalid = CharacterSet(charactersIn: "\\/:*?\"<>|")
    let safeName = rawName.components(separatedBy: invalid).joined(separator: "_")
    let dir = FileManager.default.temporaryDirectory
      .appendingPathComponent("incoming/\(UUID().uuidString)", isDirectory: true)
    let targetURL = dir.appendingPathComponent(safeName)

    do {
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      if FileManager.default.fileExists(atPath: targetURL.path) {
        try FileManager.default.removeItem(at: targetURL)
      }
      try FileManager.default.copyItem(at: url, to: targetURL)
    } catch {
      return
    }

    let payload: [String: String] = ["name": safeName, "path": targetURL.path]
    DispatchQueue.main.async {
      if listenerReady, let channel = incomingChannel {
        channel.invokeMethod("incoming", arguments: payload)
      } else {
        pendingIncoming.append(payload)
      }
    }
  }
}

private final class Scanner: NSObject, VNDocumentCameraViewControllerDelegate {
  static let shared = Scanner()
  private var callback: FlutterResult?

  func start(_ reply: @escaping FlutterResult) {
    guard VNDocumentCameraViewController.isSupported else { reply(nil); return }
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    guard callback == nil, let root = scenes.first(where: { $0.activationState == .foregroundActive })?
      .windows.first(where: { $0.isKeyWindow })?.rootViewController, root.presentedViewController == nil
    else { reply(FlutterError(code: "busy", message: "Camera unavailable", details: nil)); return }
    callback = reply
    let camera = VNDocumentCameraViewController()
    camera.delegate = self
    camera.modalPresentationStyle = .fullScreen
    root.present(camera, animated: true)
  }

  private func finish(_ camera: VNDocumentCameraViewController, _ value: Any) {
    let reply = callback
    callback = nil
    camera.dismiss(animated: true) { reply?(value) }
  }

  func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) {
    finish(controller, [String]())
  }

  func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFailWithError error: Error) {
    finish(controller, FlutterError(code: "scan", message: error.localizedDescription, details: nil))
  }

  func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan) {
    var paths = [String]()
    do {
      for i in 0..<scan.pageCount {
        try autoreleasepool {
          let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".jpg")
          guard let bytes = scan.imageOfPage(at: i).jpegData(compressionQuality: 0.92) else {
            throw CocoaError(.fileWriteUnknown)
          }
          try bytes.write(to: url, options: .atomic)
          paths.append(url.path)
        }
      }
      finish(controller, paths)
    } catch {
      for path in paths { try? FileManager.default.removeItem(atPath: path) }
      documentCameraViewController(controller, didFailWithError: error)
    }
  }
}
