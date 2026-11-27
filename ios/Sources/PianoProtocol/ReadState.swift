public struct ReadState: Equatable, Sendable {
    public enum Failure: Equatable, Sendable {
        case bluetoothOff, denied, unavailable, timedOut, interrupted
        case device(String)
    }

    public enum Phase: Equatable, Sendable {
        case ready, scanning, connecting, reading, complete
        case failed(Failure)

        public var isReading: Bool {
            self == .scanning || self == .connecting || self == .reading
        }
    }

    public private(set) var phase: Phase = .ready
    public private(set) var snapshot: PianoSnapshot?
    public var isStale: Bool {
        if case .failed = phase { return snapshot != nil }
        return false
    }

    public init() {}

    public mutating func begin() { phase = .scanning }
    public mutating func connect() { phase = .connecting }
    public mutating func read() { phase = .reading }
    public mutating func succeed(_ snapshot: PianoSnapshot) {
        self.snapshot = snapshot
        phase = .complete
    }
    public mutating func fail(_ reason: Failure) { phase = .failed(reason) }
}
