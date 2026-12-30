import XCTest
@testable import Natch

final class RootExperienceTests: XCTestCase {
    private func user(role: User.UserRole, isProvider: Bool) -> User {
        User(
            id: "user-1",
            email: "test@natch.sn",
            role: role,
            emailVerified: true,
            phoneVerified: false,
            firstName: "Test",
            lastName: "Natch",
            avatarUrl: nil,
            phone: nil,
            isProvider: isProvider
        )
    }

    func testSplashWhileCheckingSession() {
        XCTAssertEqual(
            RootExperience.resolve(isCheckingSession: true, user: user(role: .admin, isProvider: false)),
            .splash
        )
        XCTAssertEqual(
            RootExperience.resolve(isCheckingSession: true, user: nil),
            .splash
        )
    }

    func testAuthWhenLoggedOut() {
        XCTAssertEqual(
            RootExperience.resolve(isCheckingSession: false, user: nil),
            .auth
        )
    }

    func testAdminLandsOnAdminExperience() {
        XCTAssertEqual(
            RootExperience.resolve(isCheckingSession: false, user: user(role: .admin, isProvider: false)),
            .admin
        )
    }

    func testAdminTakesPrecedenceOverProviderProfile() {
        XCTAssertEqual(
            RootExperience.resolve(isCheckingSession: false, user: user(role: .admin, isProvider: true)),
            .admin
        )
    }

    func testProviderLandsOnProviderExperience() {
        XCTAssertEqual(
            RootExperience.resolve(isCheckingSession: false, user: user(role: .provider, isProvider: true)),
            .provider
        )
        // Per SECURITY.md, provider status is derived from the provider profile
        // (`isProvider`), not from the users.role column.
        XCTAssertEqual(
            RootExperience.resolve(isCheckingSession: false, user: user(role: .customer, isProvider: true)),
            .provider
        )
    }

    func testCustomerLandsOnCustomerExperience() {
        XCTAssertEqual(
            RootExperience.resolve(isCheckingSession: false, user: user(role: .customer, isProvider: false)),
            .customer
        )
        XCTAssertEqual(
            RootExperience.resolve(isCheckingSession: false, user: user(role: .provider, isProvider: false)),
            .customer
        )
    }
}
