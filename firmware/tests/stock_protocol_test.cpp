#include "../src/stock_protocol.h"

#include <cassert>
#include <cstring>

using petpiano::Channel;
using petpiano::StockProtocol;

void expect(const StockProtocol &protocol, Channel channel, const uint8_t (&expected)[4]) {
    uint8_t actual[4];
    protocol.read(channel, actual);
    assert(std::memcmp(actual, expected, sizeof(actual)) == 0);
}

int main() {
    StockProtocol protocol;
    const uint8_t zero[]{0, 0, 0, 0};
    expect(protocol, Channel::Status, zero);
    const uint8_t initial_clock[]{0x6a, 0xf4, 0xbd, 0x2e};
    expect(protocol, Channel::Clock, initial_clock);

    // Retail capture with volume 5, minus the bits owned by hardware.
    const uint8_t volume5[]{0x03, 0x41, 0x42, 0xa8};
    const uint8_t volume5_readback[]{0x03, 0x00, 0x02, 0xa8};
    assert(protocol.write(Channel::Status, volume5, sizeof(volume5)));
    expect(protocol, Channel::Status, volume5_readback);

    const uint8_t dispense[]{0x80, 0x00, 0x00, 0x00};
    assert(!protocol.write(Channel::Status, dispense, sizeof(dispense)));
    assert(!protocol.write(Channel::Status, volume5, 3));
    assert(!protocol.write(Channel::Status, nullptr, 4));
    expect(protocol, Channel::Status, volume5_readback);

    const uint8_t settings[]{0x10, 0x85, 0x33, 0x27};
    const uint8_t clock[]{0x6a, 0xf4, 0xbd, 0x2f};
    const uint8_t schedule[]{0x2b, 0xbb, 0x38, 0x5c};
    const uint8_t schedule_readback[]{0x20, 0x1b, 0x38, 0x5c};
    assert(protocol.write(Channel::Settings, settings, sizeof(settings)));
    assert(protocol.write(Channel::Clock, clock, sizeof(clock)));
    assert(protocol.write(Channel::Schedule, schedule, sizeof(schedule)));
    expect(protocol, Channel::Schedule, schedule_readback);
    expect(protocol, Channel::Clock, clock);
    expect(protocol, Channel::Settings, settings);
    expect(protocol, Channel::Status, volume5_readback);
}
