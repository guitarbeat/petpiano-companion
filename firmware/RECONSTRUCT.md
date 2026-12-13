# PetPiano firmware rebuild

The current build is a USB-powered **Bluetooth compatibility bench**. Use a spare development board with no connection to the piano. The firmware stores accepted settings in RAM, has no hardware drivers and does not dispense. It uses the stock discovery name and custom service to test whether the unmodified app works with a replacement device.

## Build the bench

From this directory with PlatformIO installed:

```sh
pio run -e bench-s3
pio run -e bench-esp32
```

`bench-s3` uses generic ESP32-S3-MINI settings with 8 MB of flash. That matches the documented [Espressif ESP32-S3-USB-OTG](https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32s3/esp32-s3-usb-otg/user_guide.html) module. The board's Micro USB debug port is the one connected to the USB-to-UART chip. Uploading with `pio run -e bench-s3 -t upload` replaces the spare board's current application. `bench-esp32` checks the classic ESP32 compile target using generic dev-board settings. Neither build is a PetPiano release image. Keep these outputs off the piano's microSD card.

For the host check, run from this directory:

```sh
build_dir=$(mktemp -d)
c++ -std=c++11 -Wall -Wextra -Werror src/stock_protocol.cpp tests/stock_protocol_test.cpp -o "$build_dir/stock-protocol-test"
"$build_dir/stock-protocol-test"
```

## Prove original-app compatibility

1. Turn off the stock piano so the phone can discover only the bench device. Use the spare board's serial console to confirm it has started advertising.
2. In the original app, verify discovery, initial connection and reconnection. Record the app version and whether it requires the original Bluetooth address, bonding, advertising data or the standard Alert Notification service.
3. Compare each operation with a stock capture. Exercise volume, mode and tutor level, melody assist, daily limit, all three meal slots, custom song, clock and double-note behavior. Collect exact request payloads, attribute properties, replies and readback. Clock and settings currently read back stored words. There is no ticking RTC and no persistence yet. For malformed or manual-dispense requests, the model ignores the write. The BLE adapter may still acknowledge the transport write.
4. Test the remaining stock behaviors on the retail board before claiming parity. Map each key and audio asset, capture trainer timeouts, check motor feedback, jam handling and physical portions, and measure RTC, SD, battery and power transitions. Verify meal and daily-limit behavior across a reset and midnight.

## Prepare a retail release

Record the actual module, flash ID, stock bootloader and partition table. Save verified flash and SD backups before any install. Bring up the confirmed board revision with the dispenser disconnected, then measure motor idle behavior during power-on, reset and brownout before enabling it. The candidate microSD entry point is in the supplied stock binary. Confirm that the retail build supports it, that the app fits its inactive slot, and that independent recovery works first.

After hardware parity, add authenticated OTA on a separate service, with signed images, inactive-slot writes and rollback. Wi-Fi should be opt-in. Test bad signatures, corruption and power loss during transfer and first boot before using OTA on the piano. No device or deployed configuration was changed by creating this bench target.
