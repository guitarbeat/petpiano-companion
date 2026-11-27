# Pet Piano CLI

From the repository root on macOS, build the CoreBluetooth bridge with
the Apple Command Line Tools (`swiftc`). The CLI uses Node.js 22.12 or later.

```sh
npm run cli:build
npm run piano -- --help
npm run piano -- read
```

Allow Bluetooth access if macOS prompts. Disconnect the official app and
stop Monitor in the web app before using live commands. The piano serves one
Bluetooth client at a time. A CLI command reports the connected macOS device
UUID on stderr. Pass it with `--device UUID` if several Pet Pianos are nearby.

```sh
npm run --silent piano -- set training 4
npm run --silent piano -- set melody-assist on
npm run --silent piano -- set meal 1 time 19:15
npm run --silent piano -- monitor --count 5 --output readings.json
```

`read` and `sample` emit the same JSON schema as the web app's export.
Add `--grams-per-portion` to include the same optional upstream estimate.
Monitor emits each snapshot to stdout or writes the most recent 25 reads
to the specified output file. Each update replaces the file with a
complete JSON document. Press Ctrl+C to stop. A setting write uses one
Bluetooth connection to read, change, and verify the field. If a write is
unconfirmed, the CLI exits with an error. Read the piano again before retrying.

Use the files from either client in the other client's song editor.

```sh
npm run piano -- song write cs.pp 1 4 7 4 1
npm run piano -- song read cs.pp
npm run piano -- song preview cs.pp /path/to/RAW/volume-folder
```

Song creation requires a new file. Preview plays the original WAVs with
macOS `afplay`. Transfer to the piano still uses the SD card. The web and
CLI clients share their protocol and file logic. Each client keeps its own
monitoring history, and a fresh read shows changes made by either client.

## Python scripts

Run from the repository root, or add it to the script's Python import path.
The wrapper uses Python 3.10+ and calls the same Node CLI. Build the Bluetooth
bridge once for live commands.

```python
from petpiano import Piano

piano = Piano()
print(piano.read()["values"]["level"])
piano.set_training(4)
piano.set("meal", 1, "time", "19:15")
```

`Piano().sample()` works without hardware. `PianoError` reports CLI failures,
unsupported JSON response versions, and unconfirmed writes. Read and setting
commands return a snapshot from the CLI's `schemaVersion: 1` export.

## Changing a setting

Update [the settings catalog](../web/settings.mjs) for control names, options,
and input limits. The web form and CLI help and parser use that catalog.
Wire encoding and readback checks live in [piano.mjs](../web/piano.mjs).
Extend the browser parity test when adding a setting. It runs both clients
against the same fixture and compares writes and readback.
