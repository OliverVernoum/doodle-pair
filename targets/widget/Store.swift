import Foundation

/// What the server's `latest_drawing` function replies.
struct Reply: Codable {
    var state: String
    var version: Int64?
    var sent_at: Double?
    var png: String?
}

/// The settings the app shares with the widget, and the last drawing the widget fetched.
struct Store {
    static let group: String = {
        // "com.you.app.widget" -> "group.com.you.app"
        let parts = (Bundle.main.bundleIdentifier ?? "").split(separator: ".").dropLast()
        return "group." + parts.joined(separator: ".")
    }()

    let defaults = UserDefaults(suiteName: Store.group)
    var file: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Store.group)?
            .appendingPathComponent("latest.png")
    }

    var saved: Reply {
        guard let data = defaults?.data(forKey: "reply"),
              let reply = try? JSONDecoder().decode(Reply.self, from: data)
        else { return Reply(state: "unpaired") }
        return reply
    }

    /// Asks the server for the latest drawing. On any failure the last one stays.
    func refresh() async {
        guard let base = defaults?.string(forKey: "url"),
              let url = URL(string: base + "/rest/v1/rpc/latest_drawing"),
              let apiKey = defaults?.string(forKey: "apiKey"),
              let widgetKey = defaults?.string(forKey: "widgetKey"),
              let file
        else { return }

        var body: [String: Any] = ["widget_key": widgetKey]
        if let version = saved.version, FileManager.default.fileExists(atPath: file.path) { body["have"] = version }

        var request = URLRequest(url: url, timeoutInterval: 10)
        request.httpMethod = "POST"
        request.setValue(apiKey, forHTTPHeaderField: "apikey")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)

        guard let (data, response) = try? await URLSession.shared.data(for: request),
              (response as? HTTPURLResponse)?.statusCode == 200,
              var reply = try? JSONDecoder().decode(Reply.self, from: data)
        else { return }

        if let png = reply.png {
            guard let image = Data(base64Encoded: png), (try? image.write(to: file, options: .atomic)) != nil
            else { return }
        } else if reply.state != "drawing" {
            try? FileManager.default.removeItem(at: file)
        }
        reply.png = nil
        defaults?.set(try? JSONEncoder().encode(reply), forKey: "reply")
    }
}
