# Firmware decisions

## 2026-11-28 · Establish stock-app parity first

- **Context.** The supplied binary and retail capture establish a shared stock BLE service and settings layout, with incomplete evidence for official-app discovery and the retail board's full physical behavior.
- **Decision.** Isolate the packed wire format in a host-testable module and implement a USB-powered BLE bench using the already installed PlatformIO/Arduino toolchain. Keep the original service UUID and four characteristic UUIDs. Keep OTA and optional Wi-Fi independent of that interface. Gate release on observed hardware parity.
- **Rejected alternatives.** A binary patch or first flashing a partial replacement to the piano would make the only known working device the integration bench. An entirely new BLE protocol would prevent retaining the official app.
- **Consequences.** The bench can test the retail phone app safely. It currently implements settings readback only and must never be treated as retail firmware. The production stack and bootloader/partition choices remain open until the installed board and firmware can be identified.
