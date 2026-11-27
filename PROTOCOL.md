# Pet Piano BLE protocol

Service discovery was captured on a retail unit on November 5, 2026.
The [binary-derived map](FIRMWARE.md#gatt-dispatch-and-payloads) is
authoritative for the supplied `main.bin`. This page preserves the
retail discovery and the independent PetPianoHass interpretation.

## Device

| Field | Value |
| --- | --- |
| Advertised name | `PetPiano` |
| BLE MAC | `D0:EF:76:ED:A6:16` |
| Vendor | Espressif Inc. (OUI) |
| Signal at capture | -58 dBm (strongest nearby) |
| Transport | Bluetooth LE only |
| Official app | Pet Piano (iOS, by Aaron Benitez) |

The piano accepts one BLE connection at a time. While the official app is
connected, the piano stops advertising and will not show up in a scanner.
Disconnect the official app before scanning with nRF Connect.

The official FAQ confirms the transport: the piano currently operates off
of Bluetooth, with WiFi planned later for remote access and updates.

## Services

Two services were discovered on November 5, 2026 (nRF Connect log in
`captures/nrf-connect-2026-11-05.log`).

### 1. Alert Notification Service (standard, 0x1811)

Standard BLE service with these characteristics:

- Supported New Alert Category
- New Alert
- Supported Unread Alert Category
- Unread Alert Status
- Alert Notification Control Point

Probably boilerplate from the BLE stack. Not yet known to carry any
piano-specific function.

### 2. Custom service `60462F12-9543-9999-12C8-58B459A2712D`

This is the control channel. Four characteristics, no descriptors:

| Short name | Full UUID |
| --- | --- |
| 34 | `34333333-2222-2222-1111-111100000000` |
| 35 | `35333333-2222-2222-1111-111100000000` |
| 36 | `36333333-2222-2222-1111-111100000000` |
| 37 | `37333333-2222-2222-1111-111100000000` |

## PetPianoHass comparison

The [supplied-image analysis and retail read](FIRMWARE.md)
corroborate the service UUIDs and four-byte reads. The supplied image places
some settings and schedule fields differently, and its relationship to the
exact installed retail firmware version is unresolved. The web app uses
the supplied image's layout for controls based on the tests below.

Source: PetPianoHass at commit `e88ea01ad0fa349f9c0c0e9b3339986fab178977`,
by [Batareya16](https://github.com/batareya16). See the pinned
[field definitions](https://github.com/batareya16/PetPianoHass/blob/e88ea01ad0fa349f9c0c0e9b3339986fab178977/custom_components/pet_piano/const.py)
and [decoder](https://github.com/batareya16/PetPianoHass/blob/e88ea01ad0fa349f9c0c0e9b3339986fab178977/custom_components/pet_piano/coordinator.py).
The UUIDs match our retail capture. PetPianoHass decodes each value as a
four-byte unsigned big-endian word, with bit 0 at the least significant
end. Its field meanings below remain hypotheses for the retail unit
until checked against its installed firmware or independent observations.

| Characteristic | Candidate read fields (inclusive bit ranges) |
| --- | --- |
| 34 · status | Battery 8–13 (scaled from 0–63), portions dispensed today 14–21, wall power 23, tutor level 24–26, motor jam 30 |
| 35 · settings | Melody assist 2, volume 3–5 (0–7), daily portion limit 6–13, meal sizes 17–21 and 22–26, schedule enabled 31 |
| 36 · clock | Second 0–5, minute 6–11, hour 12–15, PM 16, day 17–21, month 22–25 |
| 37 · schedule | Three consecutive bytes, indexed from the least significant byte. Inside each byte: quarter-hour 0–1, hour 2–5, PM 6, slot flag 7. |

Quarter-hour codes 0, 1, 2, and 3 represent :00, :15, :30, and :45.
The running upstream decoder reports Tutor when level is above
zero, otherwise Concert when bits 0–1 of characteristic 34 equal 1,
otherwise Normal. Treat the schedule slot flag as configured, as the
decoder describes it. Upstream's proposed birthday fields overlap
settings used by its decoder, so leave birthday decoding unresolved.
Bits 26–28 of the clock have no assigned meaning in that decoder.

Upstream uses short connect/read/disconnect sessions and keeps the last
successful sample on failures. In an iPhone client, show when that sample
was captured and mark it stale on failure. For settings writes, use a fresh
read as the basis for preserving unrelated bits and read back the result.
An ambiguous disconnect during manual dispensing needs physical
confirmation before another dispense attempt.

## Retail control verification

On November 27, 2026, direct Bluetooth reads after changing volume in the
official app showed the volume bits in characteristic 34 tracking the
setting. Characteristic 35 stayed at the same value.

| Official app volume | 34 (hex) | 35 (hex) |
| --- | --- | --- |
| 5 | `03 41 42 a8` | `10 85 33 27` |
| 4 | `03 41 42 a0` | `10 85 33 27` |

The Chrome web app then confirmed volume, Normal and Tutor level 3,
melody assist, the daily portion limit, double note, song selection, and
each meal slot's enabled state, time, and size using write and readback
on the same piano. All changed settings were restored. Scheduled
dispensing and audio playback were outside those tests, as was live
Concert mode.

## Read-only validation

Compare the captured volume, power source, portions today, and clock
against the official app or the device's known state. Compare the raw
schedule before and after changing one slot through the official app.
Confirm the characteristic properties and any pairing requirements during
these reads. Live key events and custom-song transfer remain open.

## How to capture

1. Disconnect and close the official Pet Piano app.
2. Open nRF Connect, scan, connect to `PetPiano`.
3. Expand service `60462F12-9543-9999-12C8-58B459A2712D`.
4. For each of the four characteristics, note its properties and read
   its value.
5. Enable notifications where offered, press a piano key, and save the
   log. Export the log and add it under `captures/`.

## Hardware map (from the PCB BOM)

Useful if the fallback plan is ever needed: reflash the ESP32 with custom
firmware instead of talking to the stock firmware.

| Part | Role |
| --- | --- |
| U1 Ai-Thinker ESP32-WROOM-32E-N16 | Main MCU, 16 MB flash |
| U4 MAX98357A | I2S audio amplifier (speaker) |
| U8 MCP23017 | 16-bit I/O expander, reads the 18 keys |
| U2 DRV8838 | DC motor driver (treat dispenser) |
| U3 DS3231 | Real-time clock (scheduled feedings) |
| U7 SL353LT | Hall sensor (dispenser rotation) |
| J5 | Coin cell holder (RTC backup) |
| JP2 | microSD card slot (sounds and songs) |
| JP1 | 6-pin header, likely the programming header |
| S1-S18 | Panasonic ESE11SV1 key switches |

Reflashing risks bricking the unit and losing the stock tutor mode and
songs. Back up the stock firmware with esptool (`read_flash`) before
flashing anything.
