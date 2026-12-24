import Foundation
import Security

/// Talks to a Philips Hue Bridge on your own Wi-Fi. The bridge signs its own certificate, so iOS
/// can't check it the usual way: Den checks that it carries this bridge's id, and only ever does
/// that for addresses inside your home.
final class HueLink: NSObject, URLSessionDelegate {
  private let bridgeId: String

  /// `bridgeId` is empty only while Den is finding out which bridge it is.
  init(bridgeId: String) {
    self.bridgeId = bridgeId.lowercased()
  }

  static func isLocal(_ host: String) -> Bool {
    let parts = host.split(separator: ".", omittingEmptySubsequences: false).compactMap { UInt8($0) }
    guard parts.count == 4, host.filter({ $0 == "." }).count == 3 else { return false }
    let a = Int(parts[0])
    let b = Int(parts[1])
    if a == 10 { return true }
    if a == 192 { return b == 168 }
    if a == 172 { return b >= 16 && b <= 31 }
    return a == 169 && b == 254
  }

  /// Calls back with the status (0 = never got there) and the answer's text.
  func send(host: String, method: String, path: String, key: String, body: String, done: @escaping (Int, String) -> Void) {
    guard HueLink.isLocal(host), path.hasPrefix("/"), let url = URL(string: "https://\(host)\(path)") else {
      return done(0, "That isn't an address on your Wi-Fi")
    }
    var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
    request.httpMethod = method
    if !key.isEmpty { request.setValue(key, forHTTPHeaderField: "hue-application-key") }
    if !body.isEmpty {
      request.httpBody = body.data(using: .utf8)
      request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    }
    // The session keeps this object alive until the request is done.
    let session = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: nil)
    let task = session.dataTask(with: request) { data, response, error in
      let status = (response as? HTTPURLResponse)?.statusCode ?? 0
      let text = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
      done(status, status == 0 ? (error?.localizedDescription ?? "No answer") : text)
    }
    task.resume()
    session.finishTasksAndInvalidate()
  }

  func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge, completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
    let space = challenge.protectionSpace
    guard space.authenticationMethod == NSURLAuthenticationMethodServerTrust, HueLink.isLocal(space.host), let trust = space.serverTrust else {
      return completionHandler(.performDefaultHandling, nil)
    }
    let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate]
    var owner = ""
    if let first = chain?.first, let summary = SecCertificateCopySubjectSummary(first) { owner = (summary as String).lowercased() }
    if bridgeId.isEmpty || owner == bridgeId {
      completionHandler(.useCredential, URLCredential(trust: trust))
    } else {
      completionHandler(.cancelAuthenticationChallenge, nil)
    }
  }
}

/// A small text kept in this device's Keychain. It never leaves this iPhone or iPad.
enum Secret {
  private static func query(_ name: String) -> [String: Any] {
    return [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: "com.brianmangaru.den",
      kSecAttrAccount as String: name,
    ]
  }

  static func read(_ name: String) -> String {
    var q = query(name)
    q[kSecReturnData as String] = true
    q[kSecMatchLimit as String] = kSecMatchLimitOne
    var found: CFTypeRef?
    guard SecItemCopyMatching(q as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return "" }
    return String(data: data, encoding: .utf8) ?? ""
  }

  /// An empty text removes it.
  static func write(_ name: String, _ text: String) {
    SecItemDelete(query(name) as CFDictionary)
    guard !text.isEmpty, let data = text.data(using: .utf8) else { return }
    var q = query(name)
    q[kSecValueData as String] = data
    q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    SecItemAdd(q as CFDictionary, nil)
  }
}
