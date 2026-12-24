import SwiftUI

struct SettingsView: View {
    @ObservedObject private var auth = AuthStore.shared
    @ObservedObject var billing: BillingGate
    @State private var confirmDelete = false
    @State private var deleting = false
    @State private var deleteError = ""

    var body: some View {
        NavigationStack {
            List {
                Section {
                    if let plan = billing.plan {
                        LabeledContent("Plan", value: plan.planName ?? plan.plan ?? "—")
                        LabeledContent("Status", value: plan.status ?? "—")
                    }
                    Button("Refresh billing") { Task { await billing.refresh() } }
                    Text("Subscriptions are managed outside the app.")
                        .font(.footnote)
                        .foregroundStyle(SITheme.muted)
                } header: {
                    Text("Billing").foregroundStyle(SITheme.accent)
                }
                .listRowBackground(SITheme.panel)

                Section {
                    if let pid = auth.projectId {
                        LabeledContent("Project", value: pid)
                    }
                    Button("Sign out", role: .destructive) {
                        Task { await auth.signOut() }
                    }
                    Button(deleting ? "Deleting…" : "Delete Account", role: .destructive) {
                        confirmDelete = true
                    }
                    .disabled(deleting)
                    if !deleteError.isEmpty {
                        Text(deleteError)
                            .font(.footnote)
                            .foregroundStyle(SITheme.warn)
                    }
                } header: {
                    Text("Account").foregroundStyle(SITheme.accent)
                }
                .listRowBackground(SITheme.panel)
            }
            .scrollContentBackground(.hidden)
            .background(SITheme.bg)
            .navigationTitle("Settings")
            .confirmationDialog(
                "Delete Account",
                isPresented: $confirmDelete,
                titleVisibility: .visible
            ) {
                Button("Delete Account", role: .destructive) {
                    Task { await runDelete() }
                }
                Button("Cancel", role: .cancel) {}
            } message: {
                Text("This permanently deletes your Social Imperialism account, sessions, and workspace data. This cannot be undone.")
            }
            .task { await billing.refresh() }
        }
    }

    private func runDelete() async {
        deleting = true
        deleteError = ""
        defer { deleting = false }
        do {
            try await auth.deleteAccount()
        } catch {
            deleteError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }
}
