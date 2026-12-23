import SwiftUI
import UIKit

struct MoreHubView: View {
    @ObservedObject var billing: BillingGate
    @ObservedObject private var auth = AuthStore.shared

    var body: some View {
        NavigationStack {
            List {
                Section {
                    CampaignBar()
                        .listRowBackground(Color.clear)
                        .listRowInsets(EdgeInsets())
                }
                Section("Create & publish") {
                    hubLink("Account Hub", "person.2", AccountsView())
                    hubLink("Content Library", "folder", LibraryView())
                    hubLink("Prompt Vault", "lock.doc", VaultView(billing: billing))
                    hubLink("Design Studio", "paintpalette", DesignStudioView())
                    hubLink("Video Studio", "video", VideoStudioView())
                    hubLink("Brand Brain", "target", BrandBrainView())
                }
                Section("Discovery") {
                    hubLink("Keywords", "tag", KeywordsView())
                    hubLink("Engagement", "bubble.left.and.bubble.right", EngageView(billing: billing))
                    hubLink("SEO Tools", "magnifyingglass", SeoView())
                    hubLink("Analytics & Leads", "chart.bar", AnalyticsView())
                    hubLink("Scheduler", "timer", SchedulerView())
                    hubLink("Campaigns", "flag", CampaignsView())
                }
                Section("System") {
                    hubLink("Settings", "gearshape", SettingsView(billing: billing))
                }
            }
            .scrollContentBackground(.hidden)
            .background(SITheme.bg)
            .navigationTitle("More")
        }
    }

    private func hubLink<V: View>(_ title: String, _ icon: String, _ dest: V) -> some View {
        NavigationLink {
            dest
        } label: {
            Label(title, systemImage: icon)
        }
        .listRowBackground(SITheme.panel)
    }
}

struct CampaignsView: View {
    @ObservedObject private var auth = AuthStore.shared
    @State private var name = ""
    @State private var message = ""
    @State private var busy = false

    var body: some View {
        List {
            if auth.projects.isEmpty {
                SIEmptyState(title: "No campaigns", bodyText: "Create a brand campaign to scope this workspace.")
                    .listRowBackground(Color.clear)
            }
            ForEach(auth.projects) { project in
                Button {
                    SIHaptics.tap()
                    Task { await auth.switchCampaign(project.id) }
                } label: {
                    HStack {
                        VStack(alignment: .leading) {
                            Text(project.displayName).foregroundStyle(SITheme.text)
                            Text(project.domain ?? project.id).font(.caption).foregroundStyle(SITheme.muted)
                        }
                        Spacer()
                        if project.id == auth.projectId {
                            Image(systemName: "checkmark.circle.fill").foregroundStyle(SITheme.accent)
                        }
                    }
                }
                .listRowBackground(SITheme.panel)
            }
            Section("New campaign") {
                SITextField(placeholder: "Campaign name", text: $name)
                    .listRowBackground(Color.clear)
                Button(busy ? "Creating…" : "Create campaign") {
                    Task { await create() }
                }
                .disabled(busy || name.trimmingCharacters(in: .whitespaces).isEmpty)
            }
            if !message.isEmpty { Text(message).foregroundStyle(SITheme.muted) }
            if !auth.lastError.isEmpty { Text(auth.lastError).foregroundStyle(SITheme.warn) }
        }
        .scrollContentBackground(.hidden)
        .background(SITheme.bg)
        .navigationTitle("Campaigns")
        .task { try? await auth.repairSession() }
    }

    private func create() async {
        busy = true
        defer { busy = false }
        do {
            let project = try await APIClient.shared.createProject(name: name.trimmingCharacters(in: .whitespaces))
            try await APIClient.shared.activateProject(project.id)
            try await auth.repairSession()
            name = ""
            message = "Campaign created."
        } catch {
            message = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }
}

struct AccountsView: View {
    @State private var accounts: [LinkedAccount] = []
    @State private var error = ""
    @State private var loading = true
    @State private var platform = "LinkedIn"
    @State private var handle = ""
    @State private var message = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                CampaignBar()
                SIErrorBanner(message: error) { Task { await load() } }
                if loading { SISkeleton(rows: 3) }
                if !loading && accounts.isEmpty {
                    SIEmptyState(title: "No linked accounts", bodyText: "Save a handle for this campaign or finish OAuth on the web.")
                }
                SIStatusPill(label: accounts.isEmpty ? "No connections" : "\(accounts.count) linked", tone: accounts.isEmpty ? SITheme.warn : SITheme.success)
                ForEach(accounts) { acc in
                    SICard {
                        Text(acc.platform ?? "Social").font(.caption.bold()).foregroundStyle(SITheme.accent)
                        Text(acc.name ?? acc.handle ?? acc.username ?? acc.stableId).foregroundStyle(SITheme.text)
                        Button("Disconnect", role: .destructive) {
                            Task { await unlink(acc) }
                        }
                    }
                }
                SITextField(placeholder: "Platform", text: $platform)
                SITextField(placeholder: "Handle", text: $handle)
                SIPrimaryButton(title: "Save account") { Task { await link() } }
                if !message.isEmpty { Text(message).font(.footnote).foregroundStyle(SITheme.muted) }
            }
            .padding(16)
        }
        .background(SITheme.bg)
        .navigationTitle("Account Hub")
        .task(id: AuthStore.shared.projectId) { await load() }
        .refreshable { await load() }
    }

    private func load() async {
        loading = true
        error = ""
        defer { loading = false }
        do { accounts = try await APIClient.shared.invoke("get-linked-accounts") }
        catch { self.error = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription }
    }

    private func unlink(_ acc: LinkedAccount) async {
        do {
            _ = try await APIClient.shared.invokeRaw("unlink-account", args: [acc.stableId])
            await load()
        } catch {
            message = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }

    private func link() async {
        do {
            _ = try await APIClient.shared.invokeRaw("link-account", args: [[
                "platform": platform, "username": handle, "handle": handle, "method": "credentials",
            ]])
            handle = ""
            message = "Account saved."
            await load()
        } catch {
            message = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }
}

struct CalendarNativeView: View {
    var body: some View {
        NavigationStack { CalendarBody() }
    }
}

struct CalendarBody: View {
    @State private var posts: [[String: Any]] = []
    @State private var error = ""
    @State private var loading = true
    @State private var message = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                CampaignBar()
                SIErrorBanner(message: error) { Task { await load() } }
                if loading { SISkeleton(rows: 3) }
                if !loading && posts.isEmpty {
                    SIEmptyState(title: "Nothing scheduled", bodyText: "Schedule a post from Create.")
                }
                ForEach(Array(posts.enumerated()), id: \.offset) { _, post in
                    SICard {
                        Text((post["platform"] as? String) ?? "Social").font(.caption.bold()).foregroundStyle(SITheme.accent)
                        Text((post["content"] as? String) ?? "").foregroundStyle(SITheme.text).lineLimit(4)
                        Text((post["timestamp"] as? String) ?? (post["scheduleTime"] as? String) ?? "").font(.caption).foregroundStyle(SITheme.muted)
                        if let id = post["id"] as? String {
                            Button("Publish now") { Task { await publish(id) } }
                            Button("Remove", role: .destructive) { Task { await remove(id) } }
                        }
                    }
                }
                if !message.isEmpty { Text(message).font(.footnote).foregroundStyle(SITheme.muted) }
            }
            .padding(16)
        }
        .background(SITheme.bg)
        .navigationTitle("Calendar")
        .task(id: AuthStore.shared.projectId) { await load() }
        .refreshable { await load() }
    }

    private func load() async {
        loading = true
        error = ""
        defer { loading = false }
        do {
            let value = try await APIClient.shared.invokeJSON("get-scheduled-posts")
            posts = value as? [[String: Any]] ?? []
        } catch {
            self.error = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }

    private func remove(_ id: String) async {
        _ = try? await APIClient.shared.invokeRaw("delete-scheduled-post", args: [id])
        await load()
    }

    private func publish(_ id: String) async {
        do {
            _ = try await APIClient.shared.invokeRaw("publish-scheduled-post-now", args: [id])
            message = "Published."
            await load()
        } catch {
            message = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }
}

struct LibraryView: View {
    @State private var assets: [[String: Any]] = []
    @State private var query = ""
    @State private var error = ""
    @State private var loading = true
    @State private var message = ""

    var filtered: [[String: Any]] {
        assets.filter { item in
            let hay = "\(item["title"] ?? "") \(item["body"] ?? "") \(item["content"] ?? "")".lowercased()
            return query.isEmpty || hay.contains(query.lowercased())
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                CampaignBar()
                SITextField(placeholder: "Search library…", text: $query)
                SIErrorBanner(message: error) { Task { await load() } }
                if loading { SISkeleton(rows: 3) }
                if !loading && filtered.isEmpty {
                    SIEmptyState(title: "No matching assets", bodyText: "Save a caption or clear search.")
                }
                ForEach(Array(filtered.enumerated()), id: \.offset) { _, asset in
                    SICard {
                        HStack {
                            Text((asset["title"] as? String) ?? (asset["name"] as? String) ?? "Asset")
                                .foregroundStyle(SITheme.text)
                            Spacer()
                            SIStatusPill(label: (asset["type"] as? String) ?? "item")
                        }
                        Text((asset["body"] as? String) ?? (asset["content"] as? String) ?? "")
                            .font(.footnote)
                            .foregroundStyle(SITheme.muted)
                            .lineLimit(4)
                        Button("Copy") {
                            UIPasteboard.general.string = (asset["body"] as? String) ?? (asset["content"] as? String) ?? ""
                            message = "Copied"
                            SIHaptics.success()
                        }
                        if let id = asset["id"] as? String {
                            Button("Delete", role: .destructive) { Task { await remove(id) } }
                        }
                    }
                }
                if !message.isEmpty { Text(message).font(.footnote).foregroundStyle(SITheme.muted) }
            }.padding(16)
        }
        .background(SITheme.bg)
        .navigationTitle("Library")
        .task(id: AuthStore.shared.projectId) { await load() }
        .refreshable { await load() }
    }

    private func load() async {
        loading = true
        error = ""
        defer { loading = false }
        do {
            let value = try await APIClient.shared.invokeJSON("get-content-library")
            if let dict = value as? [String: Any], let list = dict["assets"] as? [[String: Any]] { assets = list }
            else { assets = value as? [[String: Any]] ?? [] }
        } catch {
            self.error = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }

    private func remove(_ id: String) async {
        _ = try? await APIClient.shared.invokeRaw("delete-content-asset", args: [["id": id]])
        await load()
    }
}
struct KeywordsView: View {
    var body: some View {
        JSONListScreen(title: "Keywords", channel: "get-keywords")
    }
}
struct AnalyticsView: View {
    var body: some View {
        JSONObjectScreen(title: "Analytics", loader: {
            let stats = try await APIClient.shared.invokeJSON("get-dashboard-stats")
            let metrics = try? await APIClient.shared.invokeJSON("get-project-metrics")
            let leads = try? await APIClient.shared.invokeJSON("get-leads")
            return ["stats": stats, "metrics": metrics as Any, "leads": leads as Any]
        })
    }
}

struct SeoView: View {
    @State private var query = ""
    @State private var result = ""
    @State private var error = ""
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                CampaignBar()
                SIErrorBanner(message: error)
                SITextField(placeholder: "SEO query or URL", text: $query)
                SIPrimaryButton(title: "Run brief") { Task { await run() } }
                if !result.isEmpty { SICard { Text(result).font(.footnote).foregroundStyle(SITheme.text) } }
            }.padding(16)
        }
        .background(SITheme.bg)
        .navigationTitle("SEO Tools")
    }
    private func run() async {
        error = ""
        do {
            let tools = try await APIClient.shared.invokeJSON("get-seo-tools-list")
            result = JSONText.stringify(tools)
            if !query.isEmpty {
                let run = try await APIClient.shared.invokeJSON("run-seo-tool", args: [["toolId": "serp", "payload": ["query": query]]])
                result = JSONText.stringify(run)
            }
        } catch {
            self.error = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }
}

struct BrandBrainView: View {
    @State private var brandName = ""
    @State private var tone = ""
    @State private var audience = ""
    @State private var description = ""
    @State private var message = ""
    @State private var error = ""
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                CampaignBar()
                SIErrorBanner(message: error) { Task { await load() } }
                SITextField(placeholder: "Brand name", text: $brandName)
                SITextField(placeholder: "Tone", text: $tone)
                SITextField(placeholder: "Audience", text: $audience)
                SITextField(placeholder: "Description", text: $description)
                SIPrimaryButton(title: "Save brand brain") { Task { await save() } }
                if !message.isEmpty { Text(message).font(.footnote).foregroundStyle(SITheme.muted) }
            }.padding(16)
        }
        .background(SITheme.bg)
        .navigationTitle("Brand Brain")
        .task { await load() }
    }
    private func load() async {
        do {
            let value = try await APIClient.shared.invokeJSON("get-brand-guidelines") as? [String: Any] ?? [:]
            brandName = value["brandName"] as? String ?? ""
            tone = value["tone"] as? String ?? ""
            audience = value["audience"] as? String ?? ""
            description = value["description"] as? String ?? ""
        } catch {
            self.error = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }
    private func save() async {
        do {
            _ = try await APIClient.shared.invokeRaw("save-brand-guidelines", args: [[
                "brandName": brandName, "tone": tone, "audience": audience, "description": description,
            ]])
            message = "Saved."
        } catch {
            message = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }
}

struct DesignStudioView: View {
    @State private var headline = ""
    @State private var result = ""
    @State private var error = ""
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                CampaignBar()
                SIErrorBanner(message: error)
                SITextField(placeholder: "Headline", text: $headline)
                SIPrimaryButton(title: "Render promo template") { Task { await render() } }
                if !result.isEmpty { SICard { Text(result).font(.footnote).foregroundStyle(SITheme.text) } }
            }.padding(16)
        }
        .background(SITheme.bg)
        .navigationTitle("Design Studio")
    }
    private func render() async {
        do {
            let templates = try await APIClient.shared.invokeJSON("get-design-templates")
            let rendered = try await APIClient.shared.invokeJSON("render-design-post", args: [[
                "templateId": "promo-bold",
                "fields": ["headline": headline, "body": "", "cta": "Learn more"],
            ]])
            result = JSONText.stringify(["templates": templates, "render": rendered])
        } catch {
            self.error = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }
}

struct VideoStudioView: View {
    @State private var brief = ""
    @State private var result = ""
    @State private var error = ""
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                CampaignBar()
                SIErrorBanner(message: error)
                SITextField(placeholder: "Video brief", text: $brief)
                SIPrimaryButton(title: "Run quick pipeline") { Task { await run() } }
                if !result.isEmpty { SICard { Text(result).font(.footnote).foregroundStyle(SITheme.text) } }
            }.padding(16)
        }
        .background(SITheme.bg)
        .navigationTitle("Video Studio")
    }
    private func run() async {
        do {
            let config = try await APIClient.shared.invokeJSON("get-imperial-video-studio-config")
            let pipeline = try await APIClient.shared.invokeJSON("run-imperial-video-pipeline", args: [[
                "pipelineId": "social-explainer", "brief": brief, "quick": true,
            ]])
            result = JSONText.stringify(["config": config, "pipeline": pipeline])
        } catch {
            self.error = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }
}

struct SchedulerView: View {
    var body: some View {
        JSONObjectScreen(title: "Scheduler", loader: {
            let settings = try? await APIClient.shared.invokeJSON("get-background-run-settings")
            let status = try? await APIClient.shared.invokeJSON("get-background-run-status")
            return ["settings": settings as Any, "status": status as Any]
        })
    }
}

struct JSONListScreen: View {
    let title: String
    let channel: String
    var arrayKey: String? = nil
    @State private var rows: [String] = []
    @State private var error = ""
    @State private var loading = true

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                CampaignBar()
                SIErrorBanner(message: error) { Task { await load() } }
                if loading { ProgressView().tint(SITheme.accent) }
                if !loading && rows.isEmpty {
                    SIEmptyState(title: "Nothing here yet", bodyText: "This campaign has no \(title.lowercased()) items.")
                }
                ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                    SICard { Text(row).font(.footnote).foregroundStyle(SITheme.text) }
                }
            }.padding(16)
        }
        .background(SITheme.bg)
        .navigationTitle(title)
        .task { await load() }
        .refreshable { await load() }
    }

    private func load() async {
        loading = true
        error = ""
        defer { loading = false }
        do {
            let value = try await APIClient.shared.invokeJSON(channel)
            let list: [Any]
            if let arr = value as? [Any] { list = arr }
            else if let dict = value as? [String: Any], let key = arrayKey, let arr = dict[key] as? [Any] { list = arr }
            else { list = [value] }
            rows = list.map { JSONText.stringify($0) }
        } catch {
            self.error = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }
}

struct JSONObjectScreen: View {
    let title: String
    let loader: () async throws -> Any
    @State private var text = ""
    @State private var error = ""
    @State private var loading = true

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                CampaignBar()
                SIErrorBanner(message: error) { Task { await load() } }
                if loading { ProgressView().tint(SITheme.accent) }
                if !text.isEmpty { SICard { Text(text).font(.footnote).foregroundStyle(SITheme.text) } }
            }.padding(16)
        }
        .background(SITheme.bg)
        .navigationTitle(title)
        .task { await load() }
        .refreshable { await load() }
    }

    private func load() async {
        loading = true
        error = ""
        defer { loading = false }
        do { text = JSONText.stringify(try await loader()) }
        catch { self.error = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription }
    }
}
