# Pet Piano web prototype

Run this from the repository root:

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory web
```

Open [localhost:8765](http://localhost:8765/) in Google Chrome on the Mac.
Disconnect the official app, power on the piano, and choose **Connect &
read**. Select `PetPiano` in Chrome’s chooser. **Refresh** reads it again
using the device selected for this tab. **View sample** opens the
November 26 retail capture without a piano.

After a live read, **Monitor** takes short reads every 30 seconds and
stops on error or when the tab is hidden. The last 25 successful reads
stay in the tab. **Export JSON** saves those reads and any recorded
volume comparisons.

**Overview** shows the latest reading. **Activity** holds live history,
export, and volume comparison. **Custom song** opens the SD card editor.

**Firmware status & schedule** shows the fields decoded using
`main.bin`, including the reward-due counter, battery estimate, and
three meal slots. The installed retail firmware has yet to be identified.
**PetPianoHass readings** shows the [pinned upstream decoder's](https://github.com/batareya16/PetPianoHass/blob/e88ea01ad0fa349f9c0c0e9b3339986fab178977/custom_components/pet_piano/coordinator.py)
interpretation of those same packets. Grams per portion is an optional
tab-local calibration for the upstream count. JSON export includes both
maps, the raw bytes, and estimates computed with the calibration at export.

**Custom song** builds or opens the SD card's `cs.pp` format. Add sample
IDs 1–18, remove any entry, then download a file containing 1–25 entries.
Choose a single volume subfolder of the SD card's `RAW` directory to
preview the sequence with the actual WAV samples in Chrome.
Back up the existing `cs.pp` before copying the new one to the card with
the piano powered off. See [song file evidence](../BEHAVIOR.md#audio-and-custom-songs).
The supplied build reaches custom playback when melody assist is enabled
and `custom_song` is 1. Check the retail unit's settings before copying
any files to its card.

The page uses the browser’s Bluetooth adapter. The HTTP server only
serves local files. Loopback gives Chrome the
secure context it needs for Web Bluetooth. See [Chrome’s Bluetooth guide](https://developer.chrome.com/docs/capabilities/bluetooth).

Volume candidates are shown separately because the supplied firmware and
PetPianoHass place the value in different characteristics. Compare live
reads against two distinct settings in the official app and disconnect it
before each read. See [firmware findings](../FIRMWARE.md).

When exactly one layout matches the comparisons, **Piano controls** unlock
in Overview. Choose a volume or Normal/Tutor level with Monitor off. Each
change reads the target characteristic just before writing, waits for an
acknowledgement, and checks the requested value in a fresh read. After an
unconfirmed change, take a fresh read before trying again. Comparisons
belong to the selected device and last for the current tab session.

The [official settings guide](https://thepetpiano.com/pages/piano-settings)
also describes Concert, melody assist, portion control, recording, and
AutoFeeder. The web app exposes Concert, melody assist, daily portion
limit, and up to three independently editable meal slots. Layout-specific
controls include the upstream schedule switch and the supplied-image
double-note and song-selection fields. The upstream map supplies sizes
for meals 1 and 2, while the supplied image exposes all three.

The song editor works with the SD card format. Entering the piano's
hardware recording mode from the browser still needs protocol evidence.
Activity shows browser-observed progress snapshots for the current tab
and exports them as JSON. The retail hardware write paths still need
verification before relying on schedules for unattended feeding.
