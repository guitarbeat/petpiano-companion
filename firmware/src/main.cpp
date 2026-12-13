#include <Arduino.h>
#include <BLEDevice.h>

#include "stock_protocol.h"

namespace {

using petpiano::Channel;

constexpr char service_uuid[] = "60462f12-9543-9999-12c8-58b459a2712d";
constexpr char characteristic_uuids[][37] = {
    "34333333-2222-2222-1111-111100000000",
    "35333333-2222-2222-1111-111100000000",
    "36333333-2222-2222-1111-111100000000",
    "37333333-2222-2222-1111-111100000000",
};

petpiano::StockProtocol protocol;

class StockCharacteristic final : public BLECharacteristicCallbacks {
public:
    explicit StockCharacteristic(Channel channel) : channel_(channel) {}

    void onRead(BLECharacteristic *characteristic) override {
        publish(characteristic);
    }

    void onWrite(BLECharacteristic *characteristic) override {
        const String payload = characteristic->getValue();
        const bool accepted = protocol.write(
            channel_, reinterpret_cast<const uint8_t *>(payload.c_str()), payload.length());
        publish(characteristic);
        Serial.printf("Stock channel %u %s (%u bytes)\n",
                      34u + static_cast<unsigned>(channel_), accepted ? "applied" : "ignored",
                      static_cast<unsigned>(payload.length()));
    }

    void publish(BLECharacteristic *characteristic) const {
        uint8_t bytes[4];
        protocol.read(channel_, bytes);
        characteristic->setValue(bytes, sizeof(bytes));
    }

private:
    Channel channel_;
};

StockCharacteristic callbacks[] = {
    StockCharacteristic(Channel::Status),
    StockCharacteristic(Channel::Settings),
    StockCharacteristic(Channel::Clock),
    StockCharacteristic(Channel::Schedule),
};

class BenchServer final : public BLEServerCallbacks {
    void onDisconnect(BLEServer *) override {
        BLEDevice::startAdvertising();
    }
};

BenchServer server_callbacks;

}  // namespace

void setup() {
    Serial.begin(115200);
    BLEDevice::init("PetPiano");
    BLEServer *server = BLEDevice::createServer();
    server->setCallbacks(&server_callbacks);
    BLEService *service = server->createService(BLEUUID(service_uuid), 12);
    for (unsigned i = 0; i < 4; ++i) {
        BLECharacteristic *characteristic = service->createCharacteristic(
            characteristic_uuids[i], BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_WRITE);
        characteristic->setCallbacks(&callbacks[i]);
        callbacks[i].publish(characteristic);
    }
    service->start();
    BLEAdvertising *advertising = BLEDevice::getAdvertising();
    advertising->addServiceUUID(service_uuid);
    advertising->setScanResponse(true);
    BLEDevice::startAdvertising();
    Serial.println("PetPiano compatibility bench ready");
}

void loop() {
    delay(1000);
}
