import Foundation

public enum PianoCharacteristic: UInt8, CaseIterable, Sendable {
    case status = 0x34
    case settings = 0x35
    case clock = 0x36
    case schedule = 0x37

    public static let serviceUUID = "60462F12-9543-9999-12C8-58B459A2712D"

    public var label: String { String(rawValue, radix: 16) }
    public var uuid: String { label + "333333-2222-2222-1111-111100000000" }
}

public struct PianoClock: Equatable, Sendable {
    public let month: Int
    public let day: Int
    public let hour: Int
    public let minute: Int
    public let second: Int
    public let isPM: Bool
}

public enum PacketError: LocalizedError, Equatable {
    case missing(PianoCharacteristic)
    case length(PianoCharacteristic, Int)
    case invalidClock

    public var errorDescription: String? {
        switch self {
        case .missing(let characteristic):
            return "Characteristic \(characteristic.label) is missing."
        case .length(let characteristic, let count):
            return "Characteristic \(characteristic.label) returned \(count) bytes. Expected 4."
        case .invalidClock:
            return "The piano returned an invalid clock date or time."
        }
    }
}

public struct PianoSnapshot: Equatable, Sendable {
    public let capturedAt: Date
    public let clock: PianoClock
    public let trainingLevel: Int
    public let firmwareVolume: Int
    public let upstreamVolume: Int
    public let packets: [PianoCharacteristic: Data]

    public init(packets: [PianoCharacteristic: Data], capturedAt: Date) throws {
        var words: [PianoCharacteristic: UInt32] = [:]
        for characteristic in PianoCharacteristic.allCases {
            guard let bytes = packets[characteristic] else { throw PacketError.missing(characteristic) }
            guard bytes.count == 4 else { throw PacketError.length(characteristic, bytes.count) }
            words[characteristic] = bytes.reduce(0) { ($0 << 8) | UInt32($1) }
        }
        let status = words[.status, default: 0]
        let settings = words[.settings, default: 0]
        let time = words[.clock, default: 0]
        let month = Self.field(time, shift: 22, mask: 0xf)
        let day = Self.field(time, shift: 17, mask: 0x1f)
        let hour = Self.field(time, shift: 12, mask: 0xf)
        let minute = Self.field(time, shift: 6, mask: 0x3f)
        let second = Self.field(time, shift: 0, mask: 0x3f)
        // Only month/day are shared by the two maps. February 29 is possible.
        let monthLengths = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
        guard (1...12).contains(month), (1...monthLengths[month - 1]).contains(day),
              (1...12).contains(hour), minute < 60, second < 60 else {
            throw PacketError.invalidClock
        }
        self.capturedAt = capturedAt
        self.packets = packets
        self.clock = PianoClock(month: month, day: day, hour: hour, minute: minute,
                                second: second, isPM: Self.field(time, shift: 16, mask: 1) == 1)
        self.trainingLevel = Self.field(status, shift: 24, mask: 7)
        self.firmwareVolume = Self.field(status, shift: 3, mask: 7)
        self.upstreamVolume = Self.field(settings, shift: 3, mask: 7)
    }

    private static func field(_ word: UInt32, shift: Int, mask: UInt32) -> Int {
        Int((word >> shift) & mask)
    }
}
