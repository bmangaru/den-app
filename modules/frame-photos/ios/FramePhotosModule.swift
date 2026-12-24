import ExpoModulesCore
import Photos
import PhotosUI
import UIKit

private let group = "group.com.brianmangaru.frame"

/// Frame's native side. Library.swift: your photos and Frame's albums. Render.swift: saving crops and
/// proofs. Look.swift: the Frame look. Tracker.swift: session tracking. Cloud.swift: iCloud.
/// PhotoView.swift: showing a photo. FrameAppDelegate.swift: background prep.
public class FramePhotosModule: Module {
  private var changes: Watcher?

  public func definition() -> ModuleDefinition {
    Name("FramePhotos")
    Events("onLibrary")

    OnCreate { [weak self] in
      self?.changes = Watcher { [weak self] in self?.sendEvent("onLibrary", [:]) }
    }

    OnDestroy {
      self.changes?.stop()
    }

    // Every closure here is one line with its types written out, and the real work is in the helpers
    // below. Swift's checker gives up on this list ("failed to produce diagnostic") when it has to guess.

    // ---------------- Photos access ----------------

    /// "full", "limited", "denied" or "ask".
    Function("access") { () -> String in
      return Library.status()
    }

    AsyncFunction("askAccess") { (promise: Promise) -> Void in
      self.askAccess(promise)
    }

    /// For "limited" access: lets you pick more photos for Frame to see.
    AsyncFunction("pickMore") { (promise: Promise) -> Void in
      FramePhotosModule.pickMore(promise)
    }.runOnQueue(.main)

    // ---------------- Your photos ----------------

    /// Photos taken after `sinceMs` (0 = all), oldest first.
    AsyncFunction("photos") { (sinceMs: Double) -> [[String: Any]] in
      return self.photos(sinceMs)
    }

    /// This device's ids for keys from your other device.
    AsyncFunction("localIds") { (keys: [String]) -> [String: String] in
      return Library.localIds(keys)
    }

    AsyncFunction("addToAlbum") { (album: String, ids: [String]) throws -> Void in
      try Library.add(ids, to: album)
    }

    AsyncFunction("removeFromAlbum") { (album: String, ids: [String]) throws -> Void in
      try Library.remove(ids, from: album)
    }

    /// A size was renamed: its album and its iCloud Drive folder follow.
    AsyncFunction("renameSize") { (oldName: String, newName: String) -> Void in
      FramePhotosModule.renameSize(oldName, newName)
    }

    /// Moves photos to Recently Deleted. iOS asks you first; resolves false if you said no.
    AsyncFunction("deletePhotos") { (ids: [String], promise: Promise) -> Void in
      FramePhotosModule.deletePhotos(ids, promise)
    }

    // ---------------- Saving crops and proofs ----------------

    AsyncFunction("render") { (json: String) throws -> [String: Any] in
      return try Render.run(json)
    }

    AsyncFunction("lookPreview") { (id: String, profile: String, strength: Double, maxPx: Double) -> String in
      return Render.lookPreview(id: id, profile: profile, strength: strength, maxPx: CGFloat(maxPx))
    }

    /// Which look Auto picks for a photo (from background prep when it already looked).
    AsyncFunction("autoLook") { (id: String, key: String) -> String in
      return FramePhotosModule.autoLook(id: id, key: key)
    }

    // ---------------- Session tracking ----------------

    /// json: { ids, car: [x,y,w,h] | null, boat: [x,y,w,h] | null }. One result per photo.
    AsyncFunction("track") { (json: String) -> [[String: Any]] in
      return FramePhotosModule.track(json)
    }

    // ---------------- iCloud ----------------

    Function("cloudOn") { () -> Bool in
      return Cloud.on
    }

    AsyncFunction("readState") { () -> String in
      return Cloud.readState()
    }

    AsyncFunction("writeState") { (text: String) throws -> Void in
      try Cloud.writeState(text)
    }

    AsyncFunction("deleteDrive") { (folder: String, name: String) -> Void in
      Cloud.deleteDrive(folder: folder, name: name)
    }

    // ---------------- Open in Frame ----------------

    /// Photos sent from the share button since last time, once: [{ t, w, h }].
    Function("takeInbox") { () -> String in
      return FramePhotosModule.takeInbox()
    }

    // ---------------- Showing a photo ----------------

    View(PhotoView.self) {
      Prop("assetId") { (view: PhotoView, id: String) -> Void in
        view.assetId = id
      }
      Prop("maxPx") { (view: PhotoView, px: Double) -> Void in
        view.maxPx = CGFloat(px)
      }
      Prop("fit") { (view: PhotoView, fit: Bool) -> Void in
        view.fit = fit
      }
    }
  }

  // ---------------- Helpers ----------------

  private func askAccess(_ promise: Promise) {
    Library.ask { (status: String) in
      if status == "full" || status == "limited" { self.changes?.start() }
      promise.resolve(status)
    }
  }

  private func photos(_ sinceMs: Double) -> [[String: Any]] {
    changes?.start()
    return Library.list(sinceMs: sinceMs)
  }

  private static func pickMore(_ promise: Promise) {
    let windows = UIApplication.shared.connectedScenes.compactMap { (scene: UIScene) -> UIViewController? in
      return (scene as? UIWindowScene)?.keyWindow?.rootViewController
    }
    guard let top = windows.first else {
      promise.resolve()
      return
    }
    PHPhotoLibrary.shared().presentLimitedLibraryPicker(from: top) { (_: [String]) in
      promise.resolve()
    }
  }

  private static func renameSize(_ oldName: String, _ newName: String) {
    try? Library.renameAlbum(oldName, newName)
    Cloud.renameDrive(oldName, newName)
  }

  private static func deletePhotos(_ ids: [String], _ promise: Promise) {
    Library.delete(ids) { (ok: Bool) in
      promise.resolve(ok)
    }
  }

  private static func autoLook(id: String, key: String) -> String {
    if let known = Prep.looks()[key] { return known }
    return Render.autoProfile(id: id)
  }

  private static func box(_ v: Any?) -> CGRect? {
    guard let r = v as? [Double], r.count == 4 else { return nil }
    return CGRect(x: r[0], y: r[1], width: r[2], height: r[3])
  }

  private static func track(_ json: String) -> [[String: Any]] {
    guard let data = json.data(using: .utf8),
          let obj = try? JSONSerialization.jsonObject(with: data),
          let d = obj as? [String: Any],
          let ids = d["ids"] as? [String] else { return [] }
    return Tracker.run(ids: ids, car: box(d["car"]), boat: box(d["boat"]))
  }

  private static func takeInbox() -> String {
    let store = UserDefaults(suiteName: group) ?? .standard
    let items: [Any] = store.array(forKey: "frame.inbox") ?? []
    store.removeObject(forKey: "frame.inbox")
    guard let data = try? JSONSerialization.data(withJSONObject: items) else { return "[]" }
    return String(data: data, encoding: .utf8) ?? "[]"
  }
}

/// Tells JavaScript when your library changes (new photos after a shoot), at most every 2 seconds.
final class Watcher: NSObject, PHPhotoLibraryChangeObserver {
  private let tell: () -> Void
  private var on = false
  private var pending = false

  init(_ tell: @escaping () -> Void) {
    self.tell = tell
    super.init()
  }

  func start() {
    guard !on, PHPhotoLibrary.authorizationStatus(for: .readWrite) == .authorized || PHPhotoLibrary.authorizationStatus(for: .readWrite) == .limited else { return }
    on = true
    PHPhotoLibrary.shared().register(self)
  }

  func stop() {
    if on { PHPhotoLibrary.shared().unregisterChangeObserver(self) }
    on = false
  }

  func photoLibraryDidChange(_ changeInstance: PHChange) {
    guard !pending else { return }
    pending = true
    DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
      self.pending = false
      self.tell()
    }
  }
}
