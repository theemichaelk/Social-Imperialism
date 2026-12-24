import SwiftUI
import SafariServices

@MainActor
final class BillingGate: ObservableObject {
    @Published var plan: BillingPlan?
    @Published var loading = false
    @Published var message = ""

    var needsPaywall: Bool {
        guard let plan else { return false }
        return plan.status != "active"
    }

    func refresh() async {
        loading = true
        defer { loading = false }
        do {
            plan = try await APIClient.shared.invoke("get-billing-plan")
        } catch {
            message = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }
}

struct PaywallView: View {
    @ObservedObject var billing: BillingGate

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Text("Subscription")
                    .font(.title.bold())
                    .foregroundStyle(SITheme.accent)
                Text("Subscriptions are managed outside the app.")
                    .foregroundStyle(SITheme.muted)
                Text("Sign in with an active subscriber account to use creation, Prompt Vault, and engagement tools.")
                    .foregroundStyle(SITheme.muted)

                if billing.loading {
                    Text("Checking subscription…").font(.footnote).foregroundStyle(SITheme.muted)
                }
                if !billing.message.isEmpty {
                    Text(billing.message).font(.footnote).foregroundStyle(SITheme.muted)
                }

                Button("Refresh status") {
                    Task { await billing.refresh() }
                }
                .foregroundStyle(SITheme.accent)
            }
            .padding(20)
        }
    }
}

enum CheckoutPresenter {
    static func open(_ urlString: String) {
        // iOS companion apps must not open external checkout.
        _ = urlString
    }
}

struct SafariCheckoutView: UIViewControllerRepresentable {
    let url: URL
    func makeUIViewController(context: Context) -> SFSafariViewController {
        SFSafariViewController(url: url)
    }
    func updateUIViewController(_ uiViewController: SFSafariViewController, context: Context) {}
}
