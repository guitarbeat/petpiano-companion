// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "PianoProtocol",
    platforms: [.iOS(.v17), .macOS(.v13)],
    products: [.library(name: "PianoProtocol", targets: ["PianoProtocol"])],
    targets: [
        .target(name: "PianoProtocol"),
        .testTarget(name: "PianoProtocolTests", dependencies: ["PianoProtocol"])
    ]
)
