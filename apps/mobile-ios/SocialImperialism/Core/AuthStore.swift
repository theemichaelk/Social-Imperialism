import Foundation
import Security

@MainActor
final class AuthStore: ObservableObject {
    static let shared = AuthStore()

    @Published private(set) var token: String?
    @Published private(set) var projectId: String?
    @Published private(set) var projects: [ProjectRef] = []
    @Published private(set) var isBootstrapped = false
    @Published var lastError = ""

    var isAuthenticated: Bool { token != nil }

    private let tokenKey = "si_token"
    private let projectKey = "si_project_id"
    private let campaignKey = "siActiveCampaignId"

    init() {
        token = KeychainHelper.load(key: tokenKey)
        let stored = KeychainHelper.load(key: projectKey) ?? KeychainHelper.load(key: campaignKey)
        projectId = sanitize(stored)
        if stored != projectId {
            KeychainHelper.delete(key: projectKey)
            KeychainHelper.delete(key: campaignKey)
        }
    }

    func setSession(_ session: SessionResponse) {
        token = session.token
        KeychainHelper.save(key: tokenKey, value: session.token)
        if let id = sanitize(session.project?.id) {
            setProjectId(id)
        }
    }

    func setProjectId(_ id: String?) {
        let clean = sanitize(id)
        projectId = clean
        if let clean {
            KeychainHelper.save(key: projectKey, value: clean)
            KeychainHelper.save(key: campaignKey, value: clean)
        } else {
            KeychainHelper.delete(key: projectKey)
            KeychainHelper.delete(key: campaignKey)
        }
    }

    func clearSession() {
        token = nil
        projectId = nil
        projects = []
        KeychainHelper.delete(key: tokenKey)
        KeychainHelper.delete(key: projectKey)
        KeychainHelper.delete(key: campaignKey)
    }

    func signOut() async {
        await APIClient.shared.logout()
        clearSession()
    }

    func deleteAccount() async throws {
        try await APIClient.shared.deleteAccount()
        clearSession()
    }

    func bootstrap() async {
        defer { isBootstrapped = true }
        guard token != nil else { return }
        do {
            try await repairSession()
        } catch {
            clearSession()
        }
    }

    func repairSession() async throws {
        let me = try await APIClient.shared.me()
        projects = me.projects ?? []
        let stored = sanitize(projectId)
        let active = (stored.flatMap { id in projects.contains(where: { $0.id == id }) ? id : nil })
            ?? sanitize(me.project?.id)
            ?? projects.first(where: { $0.isActive == true })?.id
            ?? projects.first?.id
        setProjectId(active)
        if projects.isEmpty {
            projects = (try? await APIClient.shared.listProjects()) ?? []
        }
    }

    func switchCampaign(_ id: String) async {
        lastError = ""
        do {
            try await APIClient.shared.activateProject(id)
            try await repairSession()
        } catch {
            setProjectId(id)
            lastError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }

    private func sanitize(_ id: String?) -> String? {
        guard let id, !id.isEmpty, !id.hasPrefix("camp_") else { return nil }
        return id
    }
}

enum KeychainHelper {
    static func save(key: String, value: String) {
        let data = Data(value.utf8)
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrAccount as String: key,
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock,
        ]
        SecItemDelete(query as CFDictionary)
        SecItemAdd(query as CFDictionary, nil)
    }

    static func load(key: String) -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrAccount as String: key,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data,
              let str = String(data: data, encoding: .utf8) else { return nil }
        return str
    }

    static func delete(key: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrAccount as String: key,
        ]
        SecItemDelete(query as CFDictionary)
    }
}
