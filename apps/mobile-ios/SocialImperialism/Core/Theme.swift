import SwiftUI
import UIKit

enum SIHaptics {
    static func tap() { UIImpactFeedbackGenerator(style: .medium).impactOccurred() }
    static func success() { UINotificationFeedbackGenerator().notificationOccurred(.success) }
    static func warning() { UINotificationFeedbackGenerator().notificationOccurred(.warning) }
}

enum SITheme {
    static let bg = Color(red: 2/255, green: 4/255, blue: 8/255)
    static let bgElevated = Color(red: 6/255, green: 11/255, blue: 22/255)
    static let panel = Color(red: 10/255, green: 18/255, blue: 40/255)
    static let accent = Color(red: 0, green: 212/255, blue: 1)
    static let accent2 = Color(red: 180/255, green: 74/255, blue: 1)
    static let text = Color(red: 238/255, green: 246/255, blue: 1)
    static let muted = Color(red: 123/255, green: 148/255, blue: 184/255)
    static let success = Color(red: 0, green: 1, blue: 157/255)
    static let warn = Color(red: 1, green: 176/255, blue: 32/255)
    static let danger = Color(red: 1, green: 92/255, blue: 122/255)
}

struct SICard<Content: View>: View {
    let content: Content
    init(@ViewBuilder content: () -> Content) { self.content = content() }

    var body: some View {
        content
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(SITheme.panel)
            .overlay(
                RoundedRectangle(cornerRadius: 16)
                    .stroke(SITheme.accent.opacity(0.25), lineWidth: 1)
            )
            .clipShape(RoundedRectangle(cornerRadius: 16))
    }
}

struct SIPrimaryButton: View {
    let title: String
    let action: () -> Void
    var disabled = false

    var body: some View {
        Button(action: {
            SIHaptics.tap()
            action()
        }) {
            Text(title)
                .fontWeight(.semibold)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(disabled ? SITheme.muted.opacity(0.3) : SITheme.accent)
                .foregroundStyle(disabled ? SITheme.muted : SITheme.bg)
                .clipShape(RoundedRectangle(cornerRadius: 12))
        }
        .disabled(disabled)
    }
}

struct SITextField: View {
    let placeholder: String
    @Binding var text: String
    var secure = false

    var body: some View {
        Group {
            if secure {
                SecureField(placeholder, text: $text)
            } else {
                TextField(placeholder, text: $text)
            }
        }
        .textInputAutocapitalization(.never)
        .autocorrectionDisabled()
        .padding(14)
        .background(SITheme.panel)
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(SITheme.accent.opacity(0.2), lineWidth: 1)
        )
        .foregroundStyle(SITheme.text)
    }
}

struct SIErrorBanner: View {
    let message: String
    var retry: (() -> Void)?

    var body: some View {
        if !message.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                Text("Something went wrong").font(.headline).foregroundStyle(SITheme.danger)
                Text(message).font(.footnote).foregroundStyle(SITheme.text)
                if let retry {
                    Button("Retry", action: retry).foregroundStyle(SITheme.accent)
                }
            }
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(SITheme.danger.opacity(0.12))
            .clipShape(RoundedRectangle(cornerRadius: 12))
        }
    }
}

struct SIEmptyState: View {
    let title: String
    let bodyText: String
    var body: some View {
        VStack(spacing: 8) {
            Text(title).font(.headline).foregroundStyle(SITheme.text)
            Text(bodyText).font(.footnote).foregroundStyle(SITheme.muted).multilineTextAlignment(.center)
        }
        .padding(24)
        .frame(maxWidth: .infinity)
    }
}

struct SIStatusPill: View {
    let label: String
    var tone: Color = SITheme.accent
    var body: some View {
        Text(label.uppercased())
            .font(.caption2.weight(.bold))
            .foregroundStyle(tone)
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(tone.opacity(0.15))
            .clipShape(Capsule())
    }
}

struct SISkeleton: View {
    @State private var pulse = false
    var rows = 3
    var body: some View {
        VStack(spacing: 10) {
            ForEach(0..<rows, id: \.self) { i in
                RoundedRectangle(cornerRadius: 14)
                    .fill(SITheme.muted.opacity(pulse ? 0.28 : 0.12))
                    .frame(height: i == 0 ? 72 : 92)
            }
        }
        .onAppear {
            withAnimation(.easeInOut(duration: 0.8).repeatForever(autoreverses: true)) { pulse = true }
        }
    }
}

struct CampaignBar: View {
    @ObservedObject private var auth = AuthStore.shared

    var body: some View {
        NavigationLink {
            CampaignsView()
        } label: {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("ACTIVE CAMPAIGN").font(.caption2.weight(.bold)).foregroundStyle(SITheme.accent2)
                    Text(currentName).font(.subheadline.weight(.semibold)).foregroundStyle(SITheme.text)
                }
                Spacer()
                Image(systemName: "chevron.right").foregroundStyle(SITheme.muted)
            }
            .padding(12)
            .background(
                LinearGradient(colors: [SITheme.panel, SITheme.bgElevated], startPoint: .topLeading, endPoint: .bottomTrailing)
            )
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(SITheme.accent2.opacity(0.45), lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: 14))
        }
    }

    private var currentName: String {
        auth.projects.first(where: { $0.id == auth.projectId })?.displayName ?? "Select campaign"
    }
}
