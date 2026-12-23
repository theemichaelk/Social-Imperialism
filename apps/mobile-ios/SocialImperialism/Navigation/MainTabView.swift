import SwiftUI

struct MainTabView: View {
    @StateObject private var billing = BillingGate()
    @State private var checkoutURL: URL?

    var body: some View {
        TabView {
            MissionControlView()
                .tabItem { Label("Home", systemImage: "house") }

            CreateView(billing: billing)
                .tabItem { Label("Create", systemImage: "square.and.pencil") }

            CalendarNativeView()
                .tabItem { Label("Calendar", systemImage: "calendar") }

            MoreHubView(billing: billing)
                .tabItem { Label("More", systemImage: "square.grid.2x2") }
        }
        .tint(SITheme.accent)
        .onReceive(NotificationCenter.default.publisher(for: .siOpenCheckout)) { note in
            if let url = note.object as? URL {
                checkoutURL = url
            } else if let str = note.object as? String, let url = URL(string: str) {
                checkoutURL = url
            }
        }
        .sheet(item: $checkoutURL) { url in
            SafariCheckoutView(url: url)
        }
        .task { await billing.refresh() }
    }
}

extension URL: @retroactive Identifiable {
    public var id: String { absoluteString }
}
