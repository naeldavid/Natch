import XCTest
import SnapshotTesting
import Natch

class DesignSystemTests: XCTestCase {
    func testDesignSystemTypography() {
        let view = DesignSystemTestView()
        assertSnapshot(matching: view, as: .image)
    }
}
