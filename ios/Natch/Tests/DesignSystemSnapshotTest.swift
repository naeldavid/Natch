import XCTest
import SnapshotTesting
import SwiftUI

@testable import Natch

class DesignSystemSnapshotTest: XCTestCase {
    func testTypographySnapshot() {
        let view = DesignSystemTestView()
        assertSnapshot(matching: view, as: .image)
    }
}
