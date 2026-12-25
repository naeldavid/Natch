import XCTest
import SnapshotTesting
import SwiftUI

@testable import Natch

class DesignSystemSnapshotTests: XCTestCase {
    func testTypographySnapshot() {
        let view = DesignSystemTestView()
        assertSnapshot(matching: view, as: .image)
    }
}
