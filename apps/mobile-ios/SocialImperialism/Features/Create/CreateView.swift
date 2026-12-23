import SwiftUI

struct CreateView: View {
    @ObservedObject var billing: BillingGate
    @ObservedObject private var auth = AuthStore.shared
    @State private var prompt = ""
    @State private var content = ""
    @State private var accounts: [LinkedAccount] = []
    @State private var selectedIds: Set<String> = []
    @State private var scheduleAt = Date().addingTimeInterval(3600)
    @State private var status = ""
    @State private var loading = false
    @State private var fetching = true

    var body: some View {
        NavigationStack {
            Group {
                if billing.needsPaywall {
                    PaywallView(billing: billing)
                } else {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 16) {
                            CampaignBar()
                            if fetching { SISkeleton(rows: 3) }
                            if accounts.isEmpty && !fetching {
                                SIEmptyState(title: "No linked accounts", bodyText: "Link an account in Account Hub, then return here.")
                            } else {
                                Text("Accounts").font(.headline).foregroundStyle(SITheme.text)
                                ForEach(accounts) { acc in
                                    Button {
                                        SIHaptics.tap()
                                        if selectedIds.contains(acc.stableId) { selectedIds.remove(acc.stableId) }
                                        else { selectedIds.insert(acc.stableId) }
                                    } label: {
                                        HStack {
                                            Text("\(acc.platform ?? "?") — \(acc.name ?? acc.handle ?? acc.stableId)")
                                                .foregroundStyle(SITheme.text)
                                            Spacer()
                                            if selectedIds.contains(acc.stableId) {
                                                Image(systemName: "checkmark.circle.fill").foregroundStyle(SITheme.accent)
                                            }
                                        }
                                        .padding(12)
                                        .background(SITheme.panel)
                                        .clipShape(RoundedRectangle(cornerRadius: 12))
                                    }
                                }
                            }

                            SITextField(placeholder: "Topic or brief for AI…", text: $prompt)
                            Button("Generate with AI") { Task { await generate() } }
                                .buttonStyle(.bordered)
                                .tint(SITheme.accent2)

                            TextEditor(text: $content)
                                .frame(minHeight: 160)
                                .padding(8)
                                .scrollContentBackground(.hidden)
                                .background(SITheme.panel)
                                .overlay(RoundedRectangle(cornerRadius: 10).stroke(SITheme.accent.opacity(0.2)))
                                .foregroundStyle(SITheme.text)

                            DatePicker("Schedule", selection: $scheduleAt, displayedComponents: [.date, .hourAndMinute])
                                .tint(SITheme.accent)
                                .foregroundStyle(SITheme.text)

                            HStack(spacing: 12) {
                                Button("AI Enhance") { Task { await enhance() } }
                                    .buttonStyle(.bordered)
                                    .tint(SITheme.accent2)
                                Button("Schedule") { Task { await schedule() } }
                                    .buttonStyle(.bordered)
                                    .tint(SITheme.accent)
                            }

                            SIPrimaryButton(title: loading ? "Publishing…" : "Publish Now") {
                                Task { await publish() }
                            }
                            .disabled(loading || content.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)

                            if !status.isEmpty {
                                Text(status).font(.footnote).foregroundStyle(SITheme.muted)
                            }
                        }
                        .padding(16)
                    }
                    .refreshable { await loadAccounts() }
                }
            }
            .background(SITheme.bg)
            .navigationTitle("Create")
            .task(id: auth.projectId) { await loadAccounts() }
        }
    }

    private func selectedAccounts() -> [LinkedAccount] {
        let picked = accounts.filter { selectedIds.contains($0.stableId) }
        return picked.isEmpty ? Array(accounts.prefix(1)) : picked
    }

    private func loadAccounts() async {
        fetching = true
        defer { fetching = false }
        do {
            accounts = try await APIClient.shared.invoke("get-linked-accounts")
            if selectedIds.isEmpty, let first = accounts.first?.stableId { selectedIds = [first] }
        } catch {
            status = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }

    private func generate() async {
        loading = true
        defer { loading = false }
        do {
            let topic = prompt.isEmpty ? content : prompt
            content = try await APIClient.shared.invokeText("generate-ai", args: ["Write a social post: \(topic)"])
            status = "Draft ready"
            SIHaptics.success()
        } catch {
            status = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }

    private func enhance() async {
        guard !content.isEmpty else { return }
        loading = true
        status = "Enhancing…"
        defer { loading = false }
        do {
            content = try await APIClient.shared.invokeText("generate-ai", args: ["Enhance this social post: \(content)"])
            status = "Enhanced"
            SIHaptics.success()
        } catch {
            status = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }

    private func publish() async {
        let targets = selectedAccounts()
        guard !targets.isEmpty else { status = "No linked account"; return }
        loading = true
        status = "Publishing…"
        defer { loading = false }
        var notes: [String] = []
        for acc in targets {
            do {
                let res: PublishResult = try await APIClient.shared.invoke("publish-post", args: [[
                    "accountId": acc.stableId,
                    "platform": acc.platform ?? "LinkedIn",
                    "content": content,
                    "hasMedia": false,
                    "humanLike": false,
                ]])
                notes.append(res.success == false ? (res.error ?? "failed") : "Published \(acc.platform ?? "")")
            } catch {
                notes.append((error as? LocalizedError)?.errorDescription ?? error.localizedDescription)
            }
        }
        status = notes.joined(separator: " · ")
        SIHaptics.success()
    }

    private func schedule() async {
        let targets = selectedAccounts()
        guard !targets.isEmpty else { return }
        loading = true
        defer { loading = false }
        do {
            let when = ISO8601DateFormatter().string(from: scheduleAt)
            for acc in targets {
                _ = try await APIClient.shared.invokeRaw("schedule-post", args: [[
                    "platform": acc.platform ?? "LinkedIn",
                    "accountId": acc.stableId,
                    "content": content,
                    "scheduleTime": when,
                ]])
            }
            status = "Scheduled \(targets.count) post(s)"
            SIHaptics.success()
        } catch {
            status = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }
}
