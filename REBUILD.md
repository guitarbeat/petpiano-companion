# REBUILD.md

Living rebuild manual for the petpiano-companion repo. Updated in the same breath
as every change.

## Folder map

- `README.md` - project overview and status.
- `FIRMWARE.md` - first-pass binary analysis and toolchain.
- `BEHAVIOR.md` - firmware task and state-machine walkthrough.
- `PROTOCOL.md` - BLE protocol findings and unknowns.
- `hardware/BOM.md` - parts lists from the open hardware package.
- `hardware/manifest.md` - original binary packages, hashes, provenance.
- `hardware/originals/` - the original binary packages (Gerbers, 3D
  models, BOM PDFs), tracked in git.
- `captures/` - raw BLE session logs.
- `web/` - local browser app and the shared protocol and settings catalog.
- `cli/` and `petpiano.py` - macOS Bluetooth bridge, CLI, and Python wrapper.
- `ios/` - Swift protocol prototype, tested with `swift test --package-path ios --disable-xctest`.
- `firmware/` - stock BLE compatibility bench and [firmware rebuild manual](firmware/RECONSTRUCT.md).
- `.github/workflows/tests.yml` - Linux tests and macOS bridge build.
- `LICENSE` - MIT.

## External dependencies and accounts

- GitHub account `guitarbeat` (Aaron Lorenzo Woods). Repo is public:
  `github.com/guitarbeat/petpiano-companion`.
- GitHub access uses the authenticated `gh` CLI and Git.
- nRF Connect for Mobile (free, Nordic Semiconductor) for BLE exploration
  from iOS.
- The Pet Piano hardware itself, plus the official Pet Piano app for
  ground-truth comparisons.

## Setup sequence

1. Clone `https://github.com/guitarbeat/petpiano-companion.git`.
2. Read `README.md`, `FIRMWARE.md`, and `PROTOCOL.md`. Verify the
   local firmware hash with the command in `FIRMWARE.md`.
3. To keep exploring: close the official app, connect to `PetPiano`
   in nRF Connect, follow the capture steps in `PROTOCOL.md`, and add new
   logs under `captures/`.
4. To run the app, use the loopback command in README.md. On macOS,
   `npm run cli:build` recreates the native bridge in `.petpiano-build/`.
   The browser uses Web Bluetooth and the bridge uses CoreBluetooth.
5. Before publishing, run `npm ci`, `npm run cli:build` on macOS,
   `npx playwright install chromium`, and `npm run check`. After
   pushing, verify the GitHub Actions results for the pushed commit.

## Decision log

- 2026-11-27: Keep the browser and native Bluetooth transports behind
  the shared JavaScript settings and protocol code. Python uses the
  CLI's versioned JSON so the wire layout has one implementation.
- 2026-11-26: Treat the hash-pinned `main.bin` as the source of truth
  for firmware behavior. Preserve PetPianoHass and the retail read for
  comparison. The installed retail build is a separate question.
- 2026-11-26: Map the supplied image in Ghidra 12.2 with the checked-in
  script. Keep the Ghidra project and REA evidence outside Git. Record
  the retail read alongside the static map and keep their provenance.
- 2026-11-26: Prioritize understanding the supplied stock ESP32 firmware.
  Use the retail BLE capture and PetPianoHass as independent evidence for
  checking firmware findings. A companion app is a possible follow-on.
- 2026-11-26: Adopt the name `petpiano-companion` as the project expands
  from protocol notes into a personal iPhone client. Prefer the pinned
  PetPianoHass implementation over conflicting historical notes. Validate
  the field map against the retail unit before implementing settings writes.
- 2026-11-06: Binary packages are now IN the repo
  (`hardware/originals/`, commit e6db273), pushed with plain git. The
  earlier "binaries cannot be pushed" note was wrong in scope: only the
  GitHub `push_files` tool is text-only. Plain `git push` handles the
  9 MB 3D model zip and the rest without issue.
- 2026-11-06: Push route is plain `git push` using the already
  authenticated `gh` CLI (account guitarbeat). The Muse GitHub App
  integration cannot write to this repo: `create_repository` and
  `push_files` both fail with 403 "Resource not accessible by
  integration". The repo itself was also created with `gh repo create`
  for the same reason. If the App installation is ever widened to cover
  this repo, the `push_files` flow can be used instead.
- 2026-11-06: Repo created public as `guitarbeat/petpiano-ble`. Public
  was Aaron's choice; the point is to be the first public protocol map
  for this device.
- 2026-11-06: Binary packages (Gerbers, 3D models, BOM PDFs) are NOT in
  the repo. The GitHub push tooling used here accepts UTF-8 text only.
  Their contents are preserved as text (BOM tables, listings, SHA-256
  hashes) and the originals are kept in `hardware/originals/` locally.
  If the zips need to be in the repo, upload them through the GitHub web
  UI as a follow-up.
  - Superseded same day: they were pushed with plain git (commit
    e6db273). Only `push_files` is text-only, not git.
- 2026-11-06: MIT license. Standard pick for a findings repo; change it
  if Aaron wants a different license.
- 2026-11-05: Investigation route chosen is talking to the stock
  firmware over BLE, not reflashing. Reflashing stays the fallback
  because it risks bricking and losing stock features.
- 2026-11-05: No public protocol map, firmware repo, or Home Assistant
  integration for the Pet Piano was found. The DIY open hardware package
  from Smart Solutions for Home is hardware only, no firmware source.

## Pointers to data and credentials (never the secrets)

- BLE identity: name `PetPiano`, MAC `D0:EF:76:ED:A6:16`.
- Custom service `60462F12-9543-9999-12C8-58B459A2712D`, characteristics
  `34333333-...`, `35333333-...`, `36333333-...`, `37333333-...`
  (full UUIDs in `PROTOCOL.md`).
- Original hardware files: `hardware/originals/` (tracked). The enclosure
  drawing and compiled image are cataloged in `hardware/manifest.md`.
- No credentials are stored in this repo.

## Smoke test

After a rebuild or a push, check on github.com that `README.md`,
`PROTOCOL.md`, and `hardware/BOM.md` render, and that the latest commit
is on the `main` branch.

## Known gaps

- The project's retail unit confirmed the settings listed in PROTOCOL.md.
  The installed firmware version, scheduled dispensing, on-piano playback,
  and live Concert mode remain open.
- No key-press notification capture yet.
- Official-app volume changes were cross-checked against characteristic
  34. Other official-app actions have yet to be mapped directly.
