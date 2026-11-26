# Stock firmware analysis

The starting artifact is `Frmware/main.bin` from the local build package.
It is an ESP32 application image. The version installed on the retail piano
is still unknown. See the [hardware manifest](hardware/manifest.md) for
the artifact hash and build metadata.

```sh
shasum -a 256 /Users/aaron/Desktop/PetPiano/Frmware/main.bin
esptool image-info /Users/aaron/Desktop/PetPiano/Frmware/main.bin
```

Espressif's esptool 5.3.1 reported a valid checksum, six segments, and an
entry point of `0x40081844`. Use the segment load addresses from that
output when importing the image for Xtensa disassembly.

## Reproducible anchors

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

The UUID matches corroborate service discovery. Trace references from the
UUID data to the GATT definitions and handler, then trace the clock,
settings, and schedule fields into their device-state variables. Compare
the recovered shifts and masks with the pinned [PetPianoHass map](PROTOCOL.md).
For each recovered field, record its handler address, access direction,
and one prediction that can be checked against a retail BLE read.

## Tools

- [REA](https://github.com/morluto/rea) supplies the Codex workflow and
  native analysis tools. Version 6.10.1 was installed through the official
  Codex marketplace. The active session needs to reload to expose the plugin.
- [esptool](https://github.com/espressif/esptool) provides the image headers
  and segment boundaries used in this pass.
- [Ghidra's Xtensa language](https://github.com/NationalSecurityAgency/ghidra/blob/master/Ghidra/Processors/Xtensa/data/languages/xtensa.ldefs)
  supports little-endian Xtensa. The planned import uses the application
  segments at their recorded load addresses. A decompiler import has yet
  to be verified.
- [Tenable's ESP32 image parser](https://github.com/tenable/esp32_image_parser)
  is a candidate if a full flash dump becomes relevant. Its documented
  CLI expects a partitioned dump, while the current artifact is a single
  application image.
