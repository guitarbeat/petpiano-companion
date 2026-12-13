#pragma once

#include <cstddef>
#include <cstdint>

namespace petpiano {

enum class Channel : uint8_t { Status, Settings, Clock, Schedule };

// In-memory model for the compatibility bench. Telemetry starts at zero.
class StockProtocol {
public:
    void read(Channel channel, uint8_t (&bytes)[4]) const;
    bool write(Channel channel, const uint8_t *bytes, std::size_t size);

private:
    uint32_t words_[4] = {0, 0, 0x6af4bd2e, 0x001b385c};
};

}  // namespace petpiano
