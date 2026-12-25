import XCTest
import SnapshotTesting
import SwiftUI

// Import the DesignSystemTestView
@testable import Natch

class DesignSystemStandaloneTests: XCTestCase {
    func testTypographySnapshot() {
        let view = DesignSystemTestView()
        assertSnapshot(matching: view, as: .image)
    }
}
