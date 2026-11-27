# Swift protocol prototype

`PianoProtocol` is a read-only Swift library for iOS 17+ and macOS 13+.
It decodes the piano clock, Tutor level, and both volume fields from four
packets, and keeps the last successful snapshot when a read fails.

The package currently contains the protocol model and read state. The
browser app and macOS CLI provide the Bluetooth connection and device controls.
The Swift decoder uses the supplied firmware map and PetPianoHass comparison
documented in [PROTOCOL.md](../PROTOCOL.md).

Run the package tests with Swift 6 or later from the repository root:

```sh
swift test --package-path ios --disable-xctest
```
