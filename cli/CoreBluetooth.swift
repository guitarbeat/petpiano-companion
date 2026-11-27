import CoreBluetooth
import Foundation

// JSON lines on stdin/stdout. The shared JavaScript client owns the protocol
// layout, setting validation, read-modify-write sequence, and readback.
final class Bridge: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    let serviceID: CBUUID
    let ids: [CBUUID]
    let requestedDevice: UUID?
    var central: CBCentralManager!
    var piano: CBPeripheral?
    var characteristics: [CBUUID: CBCharacteristic] = [:]
    var ready = false
    var closing = false

    init(serviceID: CBUUID, ids: [CBUUID], requestedDevice: UUID?) {
        self.serviceID = serviceID
        self.ids = ids
        self.requestedDevice = requestedDevice
    }

    func reply(_ values: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: values) else { exit(1) }
        FileHandle.standardOutput.write(data + Data([10]))
    }

    func fail(_ message: String) {
        reply(["error": message])
        close()
    }

    func close() {
        guard !closing else { return }
        closing = true
        central.stopScan()
        if let piano, piano.state != .disconnected {
            central.cancelPeripheralConnection(piano)
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { exit(0) }
        } else {
            exit(0)
        }
    }

    func receive(_ line: String) {
        guard !closing else { return }
        guard let request = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any],
              let op = request["op"] as? String else { fail("Invalid Bluetooth request."); return }
        if op == "disconnect" { close(); return }
        guard ready, let piano, let uuid = request["uuid"] as? String,
              let characteristic = characteristics[CBUUID(string: uuid)] else {
            fail("Bluetooth characteristic is unavailable.")
            return
        }
        switch op {
        case "read":
            piano.readValue(for: characteristic)
        case "write":
            guard characteristic.properties.contains(.write),
                  let bytes = request["bytes"] as? [UInt8], bytes.count == 4 else {
                reply(["error": "Expected four bytes and a characteristic supporting writes with response."])
                return
            }
            piano.writeValue(Data(bytes), for: characteristic, type: .withResponse)
        default:
            fail("Unknown Bluetooth request.")
        }
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        switch central.state {
        case .poweredOn:
            if piano == nil { central.scanForPeripherals(withServices: nil) }
        case .unknown, .resetting: break
        default:
            fail("Bluetooth is unavailable. Check that it is on and that macOS granted Bluetooth access.")
        }
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
                        advertisementData: [String: Any], rssi: NSNumber) {
        let name = advertisementData[CBAdvertisementDataLocalNameKey] as? String
        let services = advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] ?? []
        guard !closing, piano == nil,
              requestedDevice == nil || peripheral.identifier == requestedDevice,
              name == "PetPiano" || peripheral.name == "PetPiano" || services.contains(serviceID)
        else { return }
        piano = peripheral
        central.stopScan()
        central.connect(peripheral)
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        peripheral.delegate = self
        peripheral.discoverServices([serviceID])
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        fail(error?.localizedDescription ?? "Could not connect to PetPiano.")
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        if closing { exit(0) }
        fail(error?.localizedDescription ?? "PetPiano disconnected.")
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard error == nil, let service = peripheral.services?.first(where: { $0.uuid == serviceID }) else {
            fail(error?.localizedDescription ?? "PetPiano service is missing.")
            return
        }
        peripheral.discoverCharacteristics(ids, for: service)
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard error == nil, let found = service.characteristics, found.count == ids.count else {
            fail(error?.localizedDescription ?? "Expected all four PetPiano characteristics.")
            return
        }
        for characteristic in found { characteristics[characteristic.uuid] = characteristic }
        ready = true
        reply(["device": peripheral.identifier.uuidString, "writable": found.filter {
            $0.properties.contains(.write)
        }.map { $0.uuid.uuidString.lowercased() }])
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard error == nil, let bytes = characteristic.value else {
            reply(["error": error?.localizedDescription ?? "Bluetooth read returned no value."])
            return
        }
        reply(["bytes": Array(bytes)])
    }

    func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
        if let error { reply(["error": error.localizedDescription]) }
        else { reply(["ok": true]) }
    }
}

let arguments = CommandLine.arguments
guard arguments.count == 6 || (arguments.count == 7 && UUID(uuidString: arguments[6]) != nil) else {
    FileHandle.standardError.write(Data("Use the Pet Piano CLI to start the Bluetooth bridge.\n".utf8))
    exit(2)
}
let bridge = Bridge(serviceID: CBUUID(string: arguments[1]),
                    ids: arguments[2...5].map { CBUUID(string: $0) },
                    requestedDevice: arguments.count == 7 ? UUID(uuidString: arguments[6]) : nil)
bridge.central = CBCentralManager(delegate: bridge, queue: .main)
DispatchQueue.global(qos: .userInitiated).async {
    while let line = readLine() {
        DispatchQueue.main.async { bridge.receive(line) }
    }
    DispatchQueue.main.async { bridge.close() }
}
RunLoop.main.run()
