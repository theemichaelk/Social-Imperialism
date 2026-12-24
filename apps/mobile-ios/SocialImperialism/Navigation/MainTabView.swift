import SwiftUI

struct MainTabView: View {
    @StateObject private var billing = BillingGate()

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
        .task { await billing.refresh() }
    }
}

extension URL: @retroactive Identifiable {
    public var id: String { absoluteString }
}
