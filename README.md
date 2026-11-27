# Pet Piano Companion

A local web and command-line companion for the Pet Piano, with an independent investigation
of its stock firmware, hardware, and Bluetooth LE interface.

The Pet Piano is a miniature piano and treat dispenser for cats and dogs,
made by Aaron Benitez (Aaron's Animals). The official companion app is called
Pet Piano in the App Store.

This is an independent project by a Pet Piano owner. It is not affiliated
with Pet Piano, Aaron's Animals, or Smart Solutions for Home.

## Quick start

Use Python 3.10 or later. Start the web app with Python alone:

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory web
```

If Node.js is installed, `npm start` runs the same command. Open the
[local app](http://127.0.0.1:8765/) in Chrome on your Mac. Select
**View sample** to explore, or disconnect the official iPhone app before
choosing **Connect & read**. Press Ctrl+C in the server terminal to quit.

The CLI and Python wrapper also require Node.js 22.12 or later and the
macOS Command Line Tools. Build the Bluetooth bridge with
`npm run cli:build`, then run `npm run piano -- read`. See the
[CLI setup and Python examples](cli/).

## Status

The first retail-unit capture identifies one custom BLE service and four
characteristics. [PetPianoHass](https://github.com/batareya16/PetPianoHass)
independently mapped their payloads. [PROTOCOL.md](PROTOCOL.md) records the
upstream field map and the retail-unit tests.
[FIRMWARE.md](FIRMWARE.md) records what the supplied ESP32 image confirms.
All four characteristics resolve to one firmware callback. A retail read
confirmed the four-byte responses. The web app uses the supplied
`main.bin` layout for controls after live testing on the project's retail
unit. It also shows the PetPianoHass interpretation in diagnostics.

The supported write layout is the one checked on the project's retail
piano. See the [hardware verification notes](PROTOCOL.md#retail-control-verification)
for the controls exercised on that unit. Scheduled dispensing, on-piano
audio playback, and Concert mode remain outside live verification.

For development, run `npm ci`, `npx playwright install chromium`, then
`npm run check`. The check covers Node, Python, browser accessibility,
and browser-to-CLI compatibility with simulated Bluetooth. CI also
compiles the native bridge on macOS.

## Hardware

The piano runs on an ESP32 (Ai-Thinker ESP32-WROOM-32E-N16, 16 MB flash).
The board also has an I2S audio amp (MAX98357A), a 16-bit I/O expander
reading the 18 keys (MCP23017), a DC motor driver for the dispenser
(DRV8838), a real-time clock (DS3231), a Hall sensor, a microSD slot for
sounds, and a 6-pin programming header (JP1). Full parts lists are in
`hardware/BOM.md`.

The hardware itself started as an open DIY project by Sebastian at Smart
Solutions for Home, who built the original piano for Aaron's Animals and
published a step-by-step build guide with free 3D models. The commercial
product came later. The open hardware files are summarized in
`hardware/manifest.md`.

## Repo layout

- [Local web app](web/) - Chrome interface for reading and changing piano settings.
- [macOS CLI](cli/) - terminal commands for the same settings, reads, and song files.
- [Swift protocol prototype](ios/) - a read-only packet decoder and read state for a future iOS client.

- `FIRMWARE.md` - image layout, evidence offsets, and analysis workflow.
- `BEHAVIOR.md` - training, dispensing, schedules, and song playback traced from the binary.
- `PROTOCOL.md` - everything known about the BLE protocol, and what is
  still unknown.
- `hardware/BOM.md` - parts lists from the open hardware package.
- `hardware/manifest.md` - original hardware packages and local firmware
  evidence, with SHA-256 hashes and provenance.
- `captures/` - raw logs from BLE exploration sessions.
- `REBUILD.md` - how this repo is put together and how to rebuild it.

## A note on the binary files

The original Gerber, BOM PDF, and 3D model packages live in
`hardware/originals/`. Their contents are also preserved as text (BOM
tables, file listings, hashes) in `hardware/`. The originals are the free
DIY package from Smart Solutions for Home. See `hardware/manifest.md`
for details.

## License

MIT. See `LICENSE`.
