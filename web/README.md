# Pet Piano web app

Run this from the repository root:

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory web
```

Open [127.0.0.1:8765](http://127.0.0.1:8765/) in Google Chrome on the Mac.
Disconnect the official app, power on the piano, and choose **Connect &
read**. Select `PetPiano` in Chrome’s chooser. **Refresh** reads it again
using the device selected for this tab. **View sample** opens the
November 26 retail capture without a piano.

After a live read, **Monitor** takes short reads every 30 seconds and
stops on error or when the tab is hidden. The last 25 successful reads
stay in the tab. **Export JSON** saves those reads.

The top links jump to the Overview, Custom song editor, and Activity
history on the same page.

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

The [macOS CLI](../cli/) shares the web app's settings logic, decoders,
JSON export format, and `cs.pp` song format. Both clients read settings
from the piano. Stop Monitor before switching clients to free Bluetooth.

**Piano controls** are available after a live read with Monitor off.
They use the `main.bin` fields verified on the project's retail piano.
Each change reads the target characteristic before writing, waits for a
response, and checks the requested value in a fresh read. After an
unconfirmed change, take a fresh read before trying again. See the
[retail test results](../PROTOCOL.md#retail-control-verification).

Controls include volume, training and Concert mode, melody assist,
daily portion limit, double note, song selection, and the enabled state,
time, and size for each of the three meal slots. Live testing verified
the meal settings over Bluetooth. Scheduled dispensing, audio playback,
and Concert mode still need live testing. The song editor works with the
SD card format. Entering hardware recording mode from the browser still
needs protocol evidence.

## Tests

From the repository root:

```sh
npm ci
npm test
npm run test:python
npx playwright install chromium
npm run test:browser
```

Use `PET_PIANO_TEST_CHROME=1 npm run test:browser` to run the same suite
with an installed Google Chrome instead. Tests start a separate loopback
server and simulate Bluetooth. They compare web and CLI writes and readback
for each setting, and cover reconnection, write feedback, keyboard access,
and axe accessibility checks. GitHub Actions runs the suites on pushes and
pull requests.
