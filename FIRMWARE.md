# Stock firmware analysis

The starting artifact is `Frmware/main.bin` from the local build package.
It is an ESP32 application image. The version installed on the retail piano
is still unknown. See the [hardware manifest](hardware/manifest.md) for
the artifact hash and build metadata.

The supplied binary is the source of truth for this investigation.
[Behavior notes](BEHAVIOR.md) trace training, motor feedback, schedules,
and audio. PetPianoHass and live retail reads provide comparison evidence.

```sh
shasum -a 256 /Users/aaron/Desktop/PetPiano/Frmware/main.bin
esptool image-info /Users/aaron/Desktop/PetPiano/Frmware/main.bin
```

Espressif's esptool 5.3.1 reported a valid checksum, six segments, and an
entry point of `0x40081844`. Use the segment load addresses from that
output when importing the image for Xtensa disassembly.

## Reproduction

REA 6.10.1 independently inventoried the image as an ESP application
(evidence `ev_add711c5e7a9b4145021cb8f209d8612395a43959eaddb23ceea6cd5affb6f10`).
This run used the installed REA CLI for inventory and Ghidra 12.2 for
disassembly. From the repo root, run:

```sh
analysis_dir=$(mktemp -d /tmp/petpiano-analysis.XXXXXX)
image=/Users/aaron/Desktop/PetPiano/Frmware/main.bin
headless="$(brew --prefix ghidra)/libexec/support/analyzeHeadless"
export JAVA_HOME="$(brew --prefix openjdk@25)/libexec/openjdk.jdk/Contents/Home"
"$headless" "$analysis_dir" PetPiano -import "$image" \
  -loader BinaryLoader -loader-baseAddr 0x10000000 \
  -processor Xtensa:LE:32:default -noanalysis -scriptPath "$PWD/tools" \
  -postScript MapPetPiano.java map "$image" 40081844 400dcd94 \
  > "$analysis_dir/import.log" 2>&1
"$headless" "$analysis_dir" PetPiano -process main.bin -noanalysis \
  -scriptPath "$PWD/tools" -postScript MapPetPiano.java trace \
  400dbd88 400dbd18 400db86c 400da2c0 400ef9dc \
  > "$analysis_dir/trace.log" 2>&1
```

The script maps each segment payload at its declared load address. The
entry point disassembled as `entry a1,0x40`. The five mapped UUID
addresses are the file offsets below plus `0x3f400000` for this image.

## Binary anchors

The service and characteristic UUIDs from the retail capture occur in
the image in reverse byte order relative to their displayed UUIDs.

| Evidence | File byte offset |
| --- | --- |
| Custom service UUID | `0x5b9d` |
| Characteristic 34 UUID | `0x5b89` |
| Characteristic 35 UUID | `0x5b75` |
| Characteristic 36 UUID | `0x5b61` |
| Characteristic 37 UUID | `0x5b4d` |
| `gatt_svc_access` string | `0x5af0` |
| `/sdcard/config.pp` string | `0x4860` |
| `/sdcard/cs.pp` string | `0x4ca4` |

## GATT dispatch and payloads

The primary service definition at `0x3f405b18` points to a table at
`0x3ffbde78`. Its four 24-byte entries pair each UUID with shared callback
`0x400dcd94` and flags `0x000a` (read and write with response). Their
handle-storage addresses, `0x3ffc5346`, `0x3ffc5344`, `0x3ffc5342`,
and `0x3ffc5340`, match the callback's comparisons. Reads pack state
from `0x3ffc2b00` into four big-endian bytes. For example, the byte
rearrangement at `0x400dce29–0x400dce35` precedes the four-byte append at
`0x400dce42`.

| UUID prefix | Read append / write dispatch | Layout in supplied image (inclusive bit ranges) |
| --- | --- | --- |
| 34 | `0x400dce42` / `0x400dd089` | Mode 0–1, melody assist 2, volume 3–5, max portions 6–13, reward-due counter 14–21, step 22–23, tutor level 24–26, meal flags 27–29, motor jam 30. Bit 31 has a manual-dispenser descriptor. |
| 35 | `0x400dceae` / `0x400dd0b9` | Birthday day 0–4, month 5–8, year field 9–14, custom song 15–16, three meal sizes 17–21, 22–26, 27–31. |
| 36 | `0x400dcf19` / `0x400dd0ea` | Seconds 0–5, minutes 6–11, hour 12–15, PM 16, day 17–21, month 22–25, six-bit RTC year 26–31. |
| 37 | `0x400dd01a` / `0x400dd121` | Three seven-bit slots beginning at 0, 7, and 14. Each packs a two-bit quarter-hour code, a four-bit hour, and a PM bit. Battery percentage 21–27, active-low power input state encoded as 1 when GPIO 4 is low at bit 28, double-note 29. |

The 24-byte field records referenced by `0x400dbd88` name the settings
and schedule fields. Instructions `0x400dbd1d` and `0x400dbd2a` extract
the inclusive end and start bit numbers from record bytes 22 and 21.
The helper compares incoming and cached words to dispatch changed fields
to `0x400db86c`. For example, volume's branch stores the new value at
state offset `0x0d` (`0x400db9a6`) and calls the settings-save path
(`0x400db9ce`). The schedule handler converts quarter-hour codes to
minutes, updates the slot state, and calls the schedule refresh and
settings-save paths. The clock helper at `0x400da2c0` extracts date and
time into RTC state.
Schedule shifts are visible at `0x400dcf56`, `0x400dcf96`, and
`0x400dcfe0`. The inbound byte loop at `0x400dd04d` assembles the word
in big-endian order. Each write arm also compares a 16-bit buffer field
at offset `0x10` to 1 before selecting an ATT status. For example, see
`0x400dd066–0x400dd06c`. That check alone does not settle effective
accepted write lengths or whether an error implies no state change.

## Upstream and retail checks

| PetPianoHass sample | Comparison |
| --- | --- |
| Status `00833fd0` | Both extract 12 from bits 14–21. PetPianoHass reads bit 23 as wall power. The supplied image's descriptor assigns bits 22–23 to step, and `0x400dcdf0` shifts the corresponding read state by 22. |
| RTC `6965c3ab` | Both extract May 18 at 12:14:43 PM. The supplied image also packs a six-bit field at 26–31. |
| Schedule `00163998` | Both extract slot 1 as 6:00 AM. PetPianoHass extracts an hour code of 14 and minute 15 for disabled slot 2. The supplied image's layout gives slot 2 as 12:45 PM and has no enable bit inside that seven-bit slot. |

On November 26, 2026, the Mac connected to the retail piano using
CoreBluetooth. All four characteristics reported properties `0x0a`
and returned four bytes without error.

| UUID prefix | Retail bytes | PetPianoHass interpretation |
| --- | --- | --- |
| 34 | `03 40 82 a0` | 2 portions today, battery power, tutor level 3 |
| 35 | `10 85 33 27` | Volume 4 of 7 |
| 36 | `6a f4 bd 2e` | November 26, 11:52:46 AM |
| 37 | `00 1b 38 5c` | Slot 2 is disabled and has an hour code of 14. |

The read confirms transport, properties, and payload length. Volume,
power, and portions are decoder predictions awaiting independent
confirmation. To repeat, disconnect the official app, open the custom
service in nRF Connect, and read 34–37. Compare volume and portions with
the official app and wall power with the physical connection. The retail
firmware version is unknown. The [retail comparison](PROTOCOL.md) records
the PetPianoHass interpretation separately.

## Tools

- [REA](https://github.com/morluto/rea) supplies the Codex workflow and
  native analysis tools. Version 6.10.1 was installed through the official
  Codex marketplace. The active session needs to reload to expose the plugin.
- [esptool](https://github.com/espressif/esptool) provides the image headers
  and segment boundaries used in this pass.
- [Ghidra's Xtensa language](https://github.com/NationalSecurityAgency/ghidra/blob/master/Ghidra/Processors/Xtensa/data/languages/xtensa.ldefs)
  supports little-endian Xtensa. The headless import and callback
  decompilation were verified.
- [Tenable's ESP32 image parser](https://github.com/tenable/esp32_image_parser)
  is a candidate if a full flash dump becomes relevant. Its documented
  CLI expects a partitioned dump, while the current artifact is a single
  application image.
