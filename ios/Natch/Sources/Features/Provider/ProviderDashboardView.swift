import SwiftUI

@MainActor
final class ProviderDashboardViewModel: ObservableObject {
    @Published var dashboard: ProviderDashboard?
    @Published var isLoading = false
    @Published var error: APIError?

    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    func load() async {
        isLoading = dashboard == nil
        error = nil
        defer { isLoading = false }
        do {
            dashboard = try await container.providers.dashboard()
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func accept(_ bookingId: String) async {
        do {
            _ = try await container.bookings.accept(bookingId)
            await load()
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func reject(_ bookingId: String) async {
        do {
            _ = try await container.bookings.reject(bookingId, reason: nil)
            await load()
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }
}

struct ProviderDashboardView: View {
    @EnvironmentObject private var router: AppRouter
    @StateObject private var viewModel = ProviderDashboardViewModel()

    var body: some View {
        Group {
            if viewModel.isLoading, viewModel.dashboard == nil {
                LoadingState()
            } else if let error = viewModel.error, viewModel.dashboard == nil {
                ErrorState(error: error) { Task { await viewModel.load() } }
            } else if let dashboard = viewModel.dashboard {
                content(dashboard)
            }
        }
        .navigationTitle("Tableau de bord")
        .background(Color.background.ignoresSafeArea())
        .task { await viewModel.load() }
        .refreshable { await viewModel.load() }
    }

    @ViewBuilder
    private func content(_ dashboard: ProviderDashboard) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Spacing.lg) {
                profileHeader(dashboard.profile)
                counters(dashboard.counters)
                balanceCard(dashboard.balance)

                if !dashboard.pendingRequests.isEmpty {
                    section("Demandes en attente (\(dashboard.pendingRequests.count))") {
                        ForEach(dashboard.pendingRequests) { booking in
                            PendingRequestRow(booking: booking) {
                                Task { await viewModel.accept(booking.id) }
                            } onReject: {
                                Task { await viewModel.reject(booking.id) }
                            }
                        }
                    }
                }

                if !dashboard.todayBookings.isEmpty {
                    section("Aujourd'hui") {
                        ForEach(dashboard.todayBookings) { booking in
                            DashboardBookingRow(booking: booking)
                                .onTapGesture {
                                    router.pushProvider(.bookingDetail(booking.id), on: .dashboard)
                                }
                        }
                    }
                }

                if !dashboard.upcomingBookings.isEmpty {
                    section("À venir") {
                        ForEach(dashboard.upcomingBookings) { booking in
                            DashboardBookingRow(booking: booking)
                                .onTapGesture {
                                    router.pushProvider(.bookingDetail(booking.id), on: .dashboard)
                                }
                        }
                    }
                }

                if !dashboard.recentReviews.isEmpty {
                    section("Derniers avis") {
                        ForEach(dashboard.recentReviews) { review in
                            DashboardReviewRow(review: review)
                        }
                    }
                }
            }
            .padding(Spacing.screenPadding)
            .padding(.bottom, Spacing.xxl)
        }
    }

    private func profileHeader(_ profile: ProviderDashboardProfile) -> some View {
        HStack(spacing: Spacing.md) {
            VStack(alignment: .leading, spacing: 4) {
                Text(profile.businessName)
                    .nTitle2
                    .foregroundColor(.textPrimary)
                AnyStatusBadge(profile.verificationStatus)
                if let reason = profile.rejectionReason, profile.verificationStatus == .suspended {
                    Text(reason)
                        .nCaption1
                        .foregroundColor(.error)
                }
            }
            Spacer()
            VStack(spacing: 2) {
                HStack(spacing: 2) {
                    Image.nSymbol("star.fill", size: 13).foregroundColor(.accent)
                    Text(String(format: "%.1f", profile.averageRating))
                        .nSubheadline.fontWeight(.bold).foregroundColor(.textPrimary)
                }
                Text("\(profile.totalReviews) avis")
                    .nCaption2.foregroundColor(.textTertiary)
            }
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
    }

    private func counters(_ counters: ProviderDashboardCounters) -> some View {
        HStack(spacing: Spacing.md) {
            DashboardCounter(value: counters.pendingRequests, label: "En attente", icon: "hourglass", tone: .warning)
            DashboardCounter(value: counters.activeBookings, label: "Actives", icon: "calendar.badge.clock", tone: .brand)
            DashboardCounter(value: counters.completedBookings, label: "Terminées", icon: "checkmark.circle", tone: .success)
        }
    }

    private func balanceCard(_ balance: ProviderBalance) -> some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Text("Solde")
                .nHeadline
                .foregroundColor(.textPrimary)
            Text(balance.availableXof.formattedXOF())
                .font(.nTitle1)
                .foregroundColor(.brand)
            HStack(spacing: Spacing.lg) {
                BalanceStat(label: "Gains totaux", value: balance.totalEarningsXof)
                BalanceStat(label: "Versé", value: balance.paidOutXof)
                BalanceStat(label: "En attente", value: balance.pendingPayoutXof)
            }
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
    }

    private func section<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            NatchSectionHeader(title: title)
            content()
        }
    }
}

struct DashboardCounter: View {
    let value: Int
    let label: String
    let icon: String
    let tone: BadgeTone

    var body: some View {
        VStack(spacing: Spacing.xs) {
            Image.nSymbol(icon, size: 20).foregroundColor(tone.foreground)
            Text("\(value)")
                .nTitle2.fontWeight(.bold).foregroundColor(.textPrimary)
            Text(label)
                .nCaption2.foregroundColor(.textSecondary)
        }
        .frame(maxWidth: .infinity)
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
        .nElevation1()
    }
}

struct BalanceStat: View {
    let label: String
    let value: Int

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value.formattedXOF())
                .nFootnote.fontWeight(.semibold).foregroundColor(.textPrimary)
            Text(label)
                .nCaption2.foregroundColor(.textTertiary)
        }
    }
}

struct PendingRequestRow: View {
    let booking: DashboardBooking
    let onAccept: () -> Void
    let onReject: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            HStack {
                Text(booking.bookingNumber)
                    .nCaption1
                    .font(.system(.caption, design: .monospaced))
                    .foregroundColor(.textTertiary)
                Spacer()
                Text(booking.totalAmountXof.formattedXOF())
                    .nHeadline.foregroundColor(.textPrimary)
            }
            Label(booking.scheduledStartAt.nDateTimeString, systemImage: "calendar")
                .nFootnote
                .foregroundColor(.textSecondary)
            HStack(spacing: Spacing.sm) {
                NatchButton("Accepter", systemImage: "checkmark", action: onAccept)
                NatchButton("Refuser", style: .secondary, action: onReject)
            }
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
    }
}

struct DashboardBookingRow: View {
    let booking: DashboardBooking

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(booking.bookingNumber)
                    .nSubheadline.fontWeight(.medium).foregroundColor(.textPrimary)
                Text(booking.scheduledStartAt.nDateTimeString)
                    .nCaption1.foregroundColor(.textSecondary)
            }
            Spacer()
            VStack(alignment: .trailing, spacing: 4) {
                Text(booking.totalAmountXof.formattedXOF())
                    .nFootnote.fontWeight(.semibold).foregroundColor(.textPrimary)
                AnyStatusBadge(booking.status)
            }
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
    }
}

struct DashboardReviewRow: View {
    let review: DashboardReview

    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.xs) {
            HStack {
                RatingStars(rating: Double(review.rating), size: 12)
                Spacer()
                Text(review.createdAt.nShortDateString)
                    .nCaption2.foregroundColor(.textTertiary)
            }
            if let title = review.titleFr, !title.isEmpty {
                Text(title).nFootnote.fontWeight(.medium).foregroundColor(.textPrimary)
            }
            if let comment = review.commentFr, !comment.isEmpty {
                Text(comment).nCaption1.foregroundColor(.textSecondary).lineLimit(2)
            }
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
    }
}