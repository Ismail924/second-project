// swiftc -D FRIENDS_VAULT_TEST ios/Sources/FriendsVault.swift tests/FriendsVaultTests.swift -o /tmp/friends-tests
#if FRIENDS_VAULT_TEST
import Foundation
import CryptoKit

@main
enum FriendsVaultTests {
    static let first = "0123456789abcdef0123456789abcdef"
    static let second = "1123456789abcdef0123456789abcdef"
    static let user = "user:84293bfe-93e1-4f66-819d-f6929d348781"
    static let payload = "eyJhIjoxfQ" // {"a":1}

    @discardableResult
    static func send(_ action: String, _ scope: String = "guest", room: String? = nil,
                     data: String? = nil, key: String? = nil, signature: String? = nil,
                     ok: Bool = true, line: UInt = #line) -> [String: Any] {
        var q: [String: Any] = ["id": 47, "scope": scope, "action": action]
        q["room"] = room
        q["data"] = data
        q["key"] = key
        q["signature"] = signature
        let body = try! JSONSerialization.data(withJSONObject: q)
        let reply = FriendsVault.request(String(decoding: body, as: UTF8.self))
        let response = try! JSONSerialization.jsonObject(with: Data(reply.utf8)) as! [String: Any]
        precondition(response["id"] as? Int == 47 && response["ok"] as? Bool == ok,
                     "Unexpected status on test line " + String(line))
        if !ok { precondition(response.count == 2) }
        return response
    }

    static func main() throws {
        let root = FriendsVault.testRoot
        defer { try? FileManager.default.removeItem(at: root) }
        precondition(send("read")["data"] as? String == "")
        send("clear")
        send("write", data: "Искра 🦊")
        send("write", user, data: "Account 1")
        precondition(send("read")["data"] as? String == "Искра 🦊")
        precondition(send("read", user)["data"] as? String == "Account 1")
        send("read", "../guest", ok: false)
        send("read", "user:../guest", ok: false)
        send("write", "guest/../" + user, data: "invalid", ok: false)
        send("clear", room: first, ok: false)
        send("export", ok: false)

        let full = String(repeating: "я", count: 131072)
        send("write", data: full)
        send("write", data: full + "x", ok: false)
        precondition(send("read")["data"] as? String == full)
        send("write", ok: false)
        send("sign", data: payload, ok: false)
        for invalid in [first.uppercased(), first + "a", "", "../sessions.json", first + "/.."] {
            send("sign", room: invalid, data: payload, ok: false)
        }
        for invalid in ["", "YQ==", "a", "/", "_w", String(repeating: "a", count: 1025)] {
            send("sign", room: first, data: invalid, ok: false)
        }
        let a = send("sign", room: first, data: payload)
        precondition(Set(a.keys) == Set(["id", "ok", "key", "signature"]))
        let key = a["key"] as! String
        let sig = a["signature"] as! String
        precondition(key.count == 43 && sig.count == 86 && !sig.contains("="))
        let b = send("sign", room: second, data: payload)["key"] as! String
        let c = send("sign", user, room: first, data: payload)["key"] as! String
        precondition(key != b && key != c && c != b)
        precondition(send("sign", room: first, data: payload)["key"] as? String == key)
        send("verify", user, data: payload, key: key, signature: sig)
        send("verify", data: "eyJhIjoyfQ", key: key, signature: sig, ok: false)
        send("verify", data: payload, key: b, signature: sig, ok: false)
        send("verify", data: payload, key: key, signature: sig + "=", ok: false)
        send("verify", data: payload, key: "!?", signature: sig, ok: false)
        // Verify interoperability against CryptoKit outside of the bridge.
        func decoded(_ value: String, _ padding: String) -> Data {
            let base64 = value.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
            return Data(base64Encoded: base64 + padding)!
        }
        let pub = try Curve25519.Signing.PublicKey(rawRepresentation: decoded(key, "="))
        precondition(pub.isValidSignature(decoded(sig, "=="), for: Data(payload.utf8)))

        let damaged = root.appendingPathComponent("guest").appendingPathComponent(first + ".key")
        try Data([0, 1]).write(to: damaged)
        send("sign", room: first, data: payload, ok: false)
        send("reset", room: first)
        send("reset", room: first)
        precondition(send("sign", room: first, data: payload)["key"] as? String != key)
        precondition(send("sign", room: second, data: payload)["key"] as? String == b)
        precondition(send("read")["data"] as? String == full)
        send("clear")
        precondition(send("read")["data"] as? String == "")
        precondition(send("sign", room: second, data: payload)["key"] as? String != b)
        precondition(send("read", user)["data"] as? String == "Account 1")
        precondition(send("sign", user, room: first, data: payload)["key"] as? String == c)
        send("clear", user)
        precondition(send("read", user)["data"] as? String == "")
        print("FriendsVault isolation, storage, signature and recovery checks passed")
    }
}
#endif
