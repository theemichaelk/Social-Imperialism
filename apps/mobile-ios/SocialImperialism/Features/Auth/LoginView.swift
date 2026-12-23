import SwiftUI

struct LoginView: View {
    @ObservedObject private var auth = AuthStore.shared
    @State private var email = ""
    @State private var password = ""
    @State private var loading = false
    @State private var error = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Social Imperialism")
                        .font(.system(size: 28, weight: .bold, design: .rounded))
                        .foregroundStyle(SITheme.accent)
                    Text("Sign in with your subscription email.")
                        .foregroundStyle(SITheme.muted)
                }

                SITextField(placeholder: "Email", text: $email)
                SITextField(placeholder: "Password", text: $password, secure: true)

                if !error.isEmpty {
                    Text(error).foregroundStyle(SITheme.warn).font(.footnote)
                }

                SIPrimaryButton(title: loading ? "Please wait…" : "Sign In") {
                    Task { await submit() }
                }
                .disabled(loading || email.isEmpty || password.isEmpty)

                Link("No account yet? Subscribe", destination: URL(string: "\(APIClient.webBase)/subscribe")!)
                    .foregroundStyle(SITheme.accent2)
                    .font(.footnote)
                Link("Set up password after checkout", destination: URL(string: "\(APIClient.webBase)/setup-account")!)
                    .foregroundStyle(SITheme.muted)
                    .font(.footnote)
                Link("Forgot password?", destination: URL(string: "\(APIClient.webBase)/forgot-password")!)
                    .foregroundStyle(SITheme.muted)
                    .font(.footnote)
            }
            .padding(24)
            .frame(maxWidth: 560)
        }
        .background(SITheme.bg.ignoresSafeArea())
    }

    private func submit() async {
        loading = true
        error = ""
        defer { loading = false }
        do {
            let session = try await APIClient.shared.login(email: email, password: password)
            auth.setSession(session)
            try? await auth.repairSession()
        } catch {
            self.error = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }
}
