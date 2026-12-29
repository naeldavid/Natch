import XCTest
@testable import Natch

/// Currency + date formatting — the app's single authoritative XOF formatter
/// and French date helpers.
final class FormattingTests: XCTestCase {
    func testFormatsXOFWithFrenchGrouping() {
        XCTAssertEqual((0).formattedXOF(), "0 FCFA")
        XCTAssertEqual((500).formattedXOF(), "500 FCFA")
        XCTAssertEqual((5000).formattedXOF(), "5 000 FCFA")
        XCTAssertEqual((25000).formattedXOF(), "25 000 FCFA")
        XCTAssertEqual((1_200_000).formattedXOF(), "1 200 000 FCFA")
    }

    func testFormatsDoubleXOFByRounding() {
        XCTAssertEqual((25000.4).formattedXOF(), "25 000 FCFA")
        XCTAssertEqual((25000.6).formattedXOF(), "25 001 FCFA")
    }

    func testGroupingSeparatorIsSpaceNotPeriod() {
        // French convention: 50 000 FCFA, never 50.000 FCFA.
        let formatted = (50000).formattedXOF()
        XCTAssertFalse(formatted.contains("."))
        XCTAssertTrue(formatted.contains(" "))
    }

    func testFormattedXOFOrDash() {
        let value: Int? = nil
        XCTAssertEqual(value.formattedXOFOrDash(), "—")
        let present: Int? = 1000
        XCTAssertEqual(present.formattedXOFOrDash(), "1 000 FCFA")
    }

    func testRelativeDayStrings() {
        XCTAssertEqual(Date().nRelativeDayString, "Aujourd'hui")

        var components = DateComponents()
        components.day = 1
        let tomorrow = Calendar.current.date(byAdding: components, to: Date())!
        XCTAssertEqual(tomorrow.nRelativeDayString, "Demain")

        components.day = -1
        let yesterday = Calendar.current.date(byAdding: components, to: Date())!
        XCTAssertEqual(yesterday.nRelativeDayString, "Hier")
    }

    func testTimeStringFormat() {
        var components = DateComponents()
        components.year = 2026
        components.month = 6
        components.day = 15
        components.hour = 14
        components.minute = 5
        let date = Calendar.current.date(from: components)!
        XCTAssertEqual(date.nTimeString, "14:05")
    }

    func testStringHelpers() {
        XCTAssertEqual("  hello ".nTrimmed, "hello")
        XCTAssertTrue("".nIsBlank)
        XCTAssertTrue("   ".nIsBlank)
        XCTAssertFalse("a".nIsBlank)
    }

    func testSenegalPhoneFormatting() {
        XCTAssertEqual("701234567".nFormattedSenegalPhone, "+221 70 123 45 67")
        XCTAssertEqual("+221701234567".nFormattedSenegalPhone, "+221 70 123 45 67")
        // Too short → unchanged.
        XCTAssertEqual("123".nFormattedSenegalPhone, "123")
    }
}