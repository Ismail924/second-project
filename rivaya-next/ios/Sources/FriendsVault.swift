import Foundation
import CryptoKit

// Private to the main application. Never use an App Group, the account
// document, or a synchronizing keychain for friends data or signing keys.
enum FriendsVault {
    private struct Request: Decodable {
        let id: Int
        let action: String
        let scope: String
        let room: String?
        let data: String?
        let key: String?
        let signature: String?
    }

    private enum Failure: Error { case invalid }
    private static let maxBytes = 256 * 1024
    private static let lock = NSLock()
    private static let files = FileManager.default
    #if FRIENDS_VAULT_TEST
    static let testRoot = files.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
    #endif

    private static func folder(_ scope: String, create: Bool) throws -> URL {
        let component: String
        if scope == "guest" {
            component = "guest"
        } else {
            guard scope.hasPrefix("user:"), scope.utf8.count == 41,
                  let id = UUID(uuidString: String(scope.dropFirst(5))),
                  scope.lowercased() == "user:" + id.uuidString.lowercased() else { throw Failure.invalid }
            component = id.uuidString
        }
        #if FRIENDS_VAULT_TEST
        let root = testRoot
        #else
        let root = try files.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                 appropriateFor: nil, create: create)
            .appendingPathComponent("RivayaFriends.v1", isDirectory: true)
        #endif
        var directory = root.appendingPathComponent(component, isDirectory: true)
        if create {
            try files.createDirectory(at: directory, withIntermediateDirectories: true)
            #if os(iOS)
            // Set the exclusion on the directory before any atomic file writes:
            // replacing a file can remove attributes set on that file alone.
            var flags = URLResourceValues()
            flags.isExcludedFromBackup = true
            try directory.setResourceValues(flags)
            #endif
        }
        return directory
    }

    private static func save(_ bytes: Data, to file: URL) throws {
        #if os(iOS)
        try bytes.write(to: file, options: [.atomic, .completeFileProtection])
        #elseif FRIENDS_VAULT_TEST
        try bytes.write(to: file, options: .atomic)
        #else
        throw Failure.invalid
        #endif
    }

    private static func read(_ file: URL) throws -> Data? {
        do { return try Data(contentsOf: file) }
        catch let e as CocoaError where e.code == .fileReadNoSuchFile || e.code == .fileNoSuchFile {
            return nil
        }
        // A locked device or a damaged file must never look like a new session.
    }

    private static func remove(_ file: URL) throws {
        do { try files.removeItem(at: file) }
        catch let e as CocoaError where e.code == .fileNoSuchFile || e.code == .fileReadNoSuchFile { }
    }

    private static func encode(_ bytes: Data) -> String {
        bytes.base64EncodedString().replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    private static func decode(_ text: String?, length: Int) throws -> Data {
        guard let value = text, value.utf8.count == length else { throw Failure.invalid }
        let b64 = value.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        let padded = b64 + String(repeating: "=", count: (4 - length % 4) % 4)
        guard let bytes = Data(base64Encoded: padded), encode(bytes) == value else { throw Failure.invalid }
        return bytes
    }

    private static func message(_ text: String?) throws -> Data {
        guard let value = text, (1...1024).contains(value.utf8.count),
              String(data: try decode(value, length: value.utf8.count), encoding: .utf8) != nil
        else { throw Failure.invalid }
        // Sign exactly the unpadded base64url component of the link. The
        // caller includes and checks the room, version and event in that data.
        return Data(value.utf8)
    }

    private static func run(_ r: Request) throws -> [String: String] {
        if let room = r.room {
            guard room.utf8.count == 32, room.utf8.allSatisfy({ (48...57).contains($0) || (97...102).contains($0) })
            else { throw Failure.invalid }
        }
        let dir = try folder(r.scope, create: r.action == "sign" || r.action == "write")
        let state = dir.appendingPathComponent("sessions.json")
        switch r.action {
        case "read":
            guard let bytes = try read(state) else { return ["data": ""] }
            guard bytes.count <= maxBytes, let text = String(data: bytes, encoding: .utf8) else { throw Failure.invalid }
            return ["data": text]
        case "write":
            guard let text = r.data, text.utf8.count <= maxBytes else { throw Failure.invalid }
            try save(Data(text.utf8), to: state)
        case "clear":
            guard r.room == nil else { throw Failure.invalid }
            try remove(dir)
        case "reset", "sign":
            guard let room = r.room else { throw Failure.invalid }
            let file = dir.appendingPathComponent(room + ".key")
            if r.action == "reset" {
                try remove(file)
                return [:]
            }
            let payload = try message(r.data)
            let secret: Curve25519.Signing.PrivateKey
            if let bytes = try read(file) {
                guard bytes.count == 32 else { throw Failure.invalid }
                secret = try Curve25519.Signing.PrivateKey(rawRepresentation: bytes)
            } else {
                secret = Curve25519.Signing.PrivateKey()
                try save(secret.rawRepresentation, to: file)
            }
            return ["key": encode(secret.publicKey.rawRepresentation),
                    "signature": encode(try secret.signature(for: payload))]
        case "verify":
            let publicKey = try Curve25519.Signing.PublicKey(rawRepresentation: decode(r.key, length: 43))
            let valid = try publicKey.isValidSignature(decode(r.signature, length: 86), for: message(r.data))
            guard valid else { throw Failure.invalid }
        default:
            throw Failure.invalid
        }
        return [:]
    }

    static func request(_ text: String) -> String {
        // Allow JSON escaping, but bound the untrusted WebView bridge body.
        guard text.utf8.count <= maxBytes * 6 + 1024,
              let r = try? JSONDecoder().decode(Request.self, from: Data(text.utf8)),
              (-9007199254740991...9007199254740991).contains(r.id)
        else { return #"{"id":null,"ok":false}"# }
        lock.lock()
        defer { lock.unlock() }
        var result: [String: Any] = ["id": r.id, "ok": false]
        do {
            let fields = try run(r)
            for (key, value) in fields { result[key] = value }
            result["ok"] = true
        } catch { /* No file paths or sensitive payloads in errors or logs. */ }
        guard let bytes = try? JSONSerialization.data(withJSONObject: result)
        else { return #"{"id":null,"ok":false}"# }
        return String(decoding: bytes, as: UTF8.self)
    }
}
