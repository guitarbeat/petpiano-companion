#include "stock_protocol.h"

namespace petpiano {

void StockProtocol::read(Channel channel, uint8_t (&bytes)[4]) const {
    const uint32_t word = words_[static_cast<unsigned>(channel)];
    bytes[0] = static_cast<uint8_t>(word >> 24);
    bytes[1] = static_cast<uint8_t>(word >> 16);
    bytes[2] = static_cast<uint8_t>(word >> 8);
    bytes[3] = static_cast<uint8_t>(word);
}

bool StockProtocol::write(Channel channel, const uint8_t *bytes, std::size_t size) {
    if (bytes == nullptr || size != 4) {
        return false;
    }

    const uint32_t incoming = (uint32_t{bytes[0]} << 24) |
                              (uint32_t{bytes[1]} << 16) |
                              (uint32_t{bytes[2]} << 8) | bytes[3];
    uint32_t mask;
    switch (channel) {
        case Channel::Status:
            // Dispense requests are deliberately disabled on the bench.
            if (incoming & (uint32_t{1} << 31)) {
                return false;
            }
            mask = 0x3f003fff;  // Mode, melody, volume, limit, tutor level, meal flags.
            break;
        case Channel::Settings:
        case Channel::Clock:
            mask = 0xffffffff;
            break;
        case Channel::Schedule:
            mask = 0x201fffff;  // Three meal times and double-note.
            break;
        default:
            return false;
    }
    uint32_t &word = words_[static_cast<unsigned>(channel)];
    word = (word & ~mask) | (incoming & mask);
    return true;
}

}  // namespace petpiano
