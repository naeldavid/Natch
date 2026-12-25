// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "Natch",
    platforms: [
        .iOS(.v18)
    ],
    products: [
        .library(
            name: "Natch",
            targets: ["Natch"]
        ),
    ],
    dependencies: [
        .package(url: "https://github.com/supabase/supabase-swift.git", from: "2.0.0"),
        .package(url: "https://github.com/stripe/stripe-ios.git", from: "23.0.0"),
        .package(url: "https://github.com/pointfreeco/swift-snapshot-testing.git", from: "1.13.0"),
    ],
    targets: [
        .target(
            name: "Natch",
            dependencies: [
                .product(name: "Supabase", package: "supabase-swift"),
                .product(name: "Stripe", package: "stripe-ios"),
            ],
            path: "Sources"
        ),
        .testTarget(
            name: "NatchTests",
            dependencies: ["Natch"],
            path: "Tests"
        )
    ]
)