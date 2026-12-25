import Foundation

enum InviteURL {
    /// Accept only the exact HTTPS link produced by the invitation page.
    static func path(_ raw: String?, origin: URL) -> String? {
        guard let raw, raw.utf8.count <= 2048, origin.scheme == "https", let host = origin.host else { return nil }
        let url = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        let prefix = "https://" + host + (origin.port.map { ":\($0)" } ?? "")
        guard url.hasPrefix(prefix) else { return nil }
        let path = String(url.dropFirst(prefix.count))
        guard path.utf8.count == 28, path.range(of: "^/join/[A-Za-z0-9_-]{22}$", options: .regularExpression) != nil else { return nil }
        return path
    }
}
