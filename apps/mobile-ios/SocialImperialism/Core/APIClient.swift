import Foundation

enum APIError: LocalizedError {
    case unauthorized
    case server(String)
    case network(Error)

    var errorDescription: String? {
        switch self {
        case .unauthorized: return "Session expired. Please sign in again."
        case .server(let msg): return msg
        case .network(let err): return err.localizedDescription
        }
    }
}

final class APIClient {
    static let shared = APIClient()
    static let productionBase = "https://api.socialimperialism.com"
    static let webBase = "https://www.socialimperialism.com"

    var baseURL: String {
        ProcessInfo.processInfo.environment["SI_API_URL"] ?? Self.productionBase
    }

    private let session: URLSession

    init(session: URLSession = .shared) {
        self.session = session
    }

    func login(email: String, password: String) async throws -> SessionResponse {
        try await postJSON("/api/auth/login", body: ["email": email, "password": password], auth: false)
    }

    func logout() async {
        _ = try? await request(path: "/api/auth/logout", method: "POST", body: [:], auth: true, allowRetry: false)
    }

    func me() async throws -> MeResponse {
        try await getJSON("/api/auth/me")
    }

    func listProjects() async throws -> [ProjectRef] {
        let data = try await request(path: "/api/orgs/projects", method: "GET", body: nil, auth: true)
        let json = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        let raw = json?["projects"] as? [[String: Any]] ?? []
        return raw.compactMap { ProjectRef(dict: $0) }
    }

    func createProject(name: String) async throws -> ProjectRef {
        let data = try await request(path: "/api/orgs/projects", method: "POST", body: [
            "name": name,
            "brandName": name,
        ], auth: true)
        let json = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        guard let project = json?["project"] as? [String: Any], let ref = ProjectRef(dict: project) else {
            throw APIError.server("Could not create campaign")
        }
        return ref
    }

    func activateProject(_ id: String) async throws {
        _ = try await request(
            path: "/api/orgs/projects/\(id)/activate",
            method: "POST",
            body: [:],
            auth: true
        )
        await MainActor.run { AuthStore.shared.setProjectId(id) }
    }

    func invoke<T: Decodable>(_ channel: String, args: [Any] = []) async throws -> T {
        let data = try await invokeData(channel, args: args)
        return try decodeFlexible(T.self, from: data)
    }

    func invokeJSON(_ channel: String, args: [Any] = []) async throws -> Any {
        let data = try await invokeData(channel, args: args)
        let json = try JSONSerialization.jsonObject(with: data)
        if let dict = json as? [String: Any] {
            if let checkout = dict["checkoutUrl"] as? String ?? (dict["data"] as? [String: Any])?["checkoutUrl"] as? String {
                await MainActor.run {
                    NotificationCenter.default.post(name: .siOpenCheckout, object: checkout)
                }
            }
            if let oauth = dict["pendingOAuthUrl"] as? String {
                await MainActor.run {
                    NotificationCenter.default.post(name: .siOpenCheckout, object: oauth)
                }
            }
            if dict.keys.contains("data") { return dict["data"] as Any }
        }
        return json
    }

    func invokeText(_ channel: String, args: [Any] = []) async throws -> String {
        let value = try await invokeJSON(channel, args: args)
        return JSONText.stringify(value)
    }

    func invokeRaw(_ channel: String, args: [Any] = []) async throws -> [String: Any] {
        let data = try await invokeData(channel, args: args)
        guard let json = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw APIError.server("Invalid JSON")
        }
        if let checkout = json["checkoutUrl"] as? String ?? (json["data"] as? [String: Any])?["checkoutUrl"] as? String {
            await MainActor.run {
                NotificationCenter.default.post(name: .siOpenCheckout, object: checkout)
            }
        }
        return json
    }

    private func invokeData(_ channel: String, args: [Any]) async throws -> Data {
        try await request(
            path: "/api/invoke/\(channel)",
            method: "POST",
            body: ["args": args],
            auth: true
        )
    }

    private func getJSON<T: Decodable>(_ path: String) async throws -> T {
        let data = try await request(path: path, method: "GET", body: nil, auth: true)
        return try decodeFlexible(T.self, from: data)
    }

    private func postJSON<T: Decodable>(_ path: String, body: [String: Any], auth: Bool) async throws -> T {
        let data = try await request(path: path, method: "POST", body: body, auth: auth)
        return try decodeFlexible(T.self, from: data)
    }

    private func request(path: String, method: String, body: [String: Any]?, auth: Bool, allowRetry: Bool = true) async throws -> Data {
        guard let url = URL(string: baseURL + path) else {
            throw APIError.server("Invalid URL")
        }
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("application/json", forHTTPHeaderField: "Accept")

        if auth {
            let token = await MainActor.run { AuthStore.shared.token }
            guard let token else { throw APIError.unauthorized }
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            let projectId = await MainActor.run { AuthStore.shared.projectId }
            if let projectId, !projectId.hasPrefix("camp_") {
                req.setValue(projectId, forHTTPHeaderField: "x-project-id")
            }
        }

        if let body {
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }

        do {
            let (data, response) = try await session.data(for: req)
            guard let http = response as? HTTPURLResponse else {
                throw APIError.server("No response")
            }
            if http.statusCode == 401 {
                if auth && !path.contains("/api/auth/login") {
                    await MainActor.run { AuthStore.shared.clearSession() }
                }
                let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
                throw APIError.server((json?["error"] as? String) ?? "Session expired. Please sign in again.")
            }
            if http.statusCode >= 400 {
                let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
                let msg = (json?["error"] as? String) ?? HTTPURLResponse.localizedString(forStatusCode: http.statusCode)
                if auth, allowRetry, msg.lowercased().contains("project not found") {
                    await MainActor.run { AuthStore.shared.setProjectId(nil) }
                    _ = try? await AuthStore.shared.repairSession()
                    return try await request(path: path, method: method, body: body, auth: auth, allowRetry: false)
                }
                if allowRetry && (http.statusCode == 503 || http.statusCode == 502 || http.statusCode == 429) {
                    try await Task.sleep(nanoseconds: 400_000_000)
                    return try await request(path: path, method: method, body: body, auth: auth, allowRetry: false)
                }
                throw APIError.server(msg)
            }
            return data
        } catch let err as APIError {
            throw err
        } catch {
            throw APIError.network(error)
        }
    }

    private func decodeFlexible<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
        let decoder = JSONDecoder()
        if let direct = try? decoder.decode(T.self, from: data) {
            return direct
        }
        if let wrapper = try? decoder.decode(APIWrapper<T>.self, from: data), let inner = wrapper.data {
            return inner
        }
        if T.self == String.self, let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            let text = JSONText.stringify(json["data"] ?? json)
            return text as! T
        }
        throw APIError.server("Could not decode response")
    }
}

enum JSONText {
    static func stringify(_ value: Any?) -> String {
        guard let value else { return "" }
        if let s = value as? String { return s }
        if let dict = value as? [String: Any] {
            if let t = dict["text"] as? String { return t }
            if let t = dict["content"] as? String { return t }
            if let t = dict["prompt"] as? String { return t }
        }
        if JSONSerialization.isValidJSONObject(value),
           let data = try? JSONSerialization.data(withJSONObject: value, options: [.prettyPrinted]),
           let s = String(data: data, encoding: .utf8) {
            return s
        }
        return String(describing: value)
    }
}

extension Notification.Name {
    static let siOpenCheckout = Notification.Name("siOpenCheckout")
}

struct APIWrapper<T: Decodable>: Decodable {
    let data: T?
    let error: String?
}

struct SessionResponse: Decodable {
    let token: String
    let project: ProjectRef?
}

struct MeResponse: Decodable {
    let project: ProjectRef?
    let projects: [ProjectRef]?
    let user: UserRef?
    let hasActiveSubscription: Bool?
    let needsPasswordSetup: Bool?
}

struct UserRef: Decodable {
    let id: String?
    let email: String?
    let name: String?
    let isAdmin: Bool?
}

struct ProjectRef: Decodable, Identifiable, Hashable {
    let id: String
    let name: String?
    let brandName: String?
    let domain: String?
    let description: String?
    let isActive: Bool?

    init(id: String, name: String?, brandName: String? = nil, domain: String? = nil, description: String? = nil, isActive: Bool?) {
        self.id = id
        self.name = name
        self.brandName = brandName
        self.domain = domain
        self.description = description
        self.isActive = isActive
    }

    init?(dict: [String: Any]) {
        guard let id = dict["id"] as? String, !id.hasPrefix("camp_") else { return nil }
        self.init(
            id: id,
            name: dict["name"] as? String,
            brandName: dict["brandName"] as? String,
            domain: dict["domain"] as? String,
            description: dict["description"] as? String,
            isActive: dict["isActive"] as? Bool
        )
    }

    var displayName: String { brandName ?? name ?? "Untitled campaign" }
}
