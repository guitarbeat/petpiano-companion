import Foundation
import Testing
import PianoProtocol

struct PianoProtocolTests {
    private let packets: [PianoCharacteristic: Data] = [
        .status: Data([0x03, 0x41, 0x42, 0xa8]),
        .settings: Data([0x10, 0x85, 0x33, 0x27]),
        .clock: Data([0x6a, 0xf4, 0xbd, 0x2e]),
        .schedule: Data([0x00, 0x1b, 0x38, 0x5c])
    ]

    @Test func testSnapshotDistinguishesTheTwoVolumeFields() throws {
        let snapshot = try PianoSnapshot(packets: packets, capturedAt: Date(timeIntervalSince1970: 0))
        #expect(snapshot.firmwareVolume == 5)
        #expect(snapshot.upstreamVolume == 4)
        #expect(snapshot.trainingLevel == 3)
        #expect(snapshot.clock.month == 11)
        #expect(snapshot.clock.day == 26)
    }

    @Test func testFailedReadKeepsThePreviousSnapshot() throws {
        let snapshot = try PianoSnapshot(packets: packets, capturedAt: Date(timeIntervalSince1970: 0))
        var state = ReadState()
        state.succeed(snapshot)
        state.begin()
        state.fail(.timedOut)
        #expect(state.snapshot == snapshot)
        #expect(state.isStale)
    }
}
