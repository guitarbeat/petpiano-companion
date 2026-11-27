#!/usr/bin/env node
import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs, promisify } from "node:util";
import {
  decode, estimateGrams, exportReadings, historyLimit, monitorIntervalMs, readPiano,
  sample,
} from "../web/piano.mjs";
import { cliSettingHelp, parseCliSetting } from "../web/settings.mjs";
import { previewSequence, readSong, sampleBank, writeSong } from "../web/song-format.mjs";
import { NativeGatt } from "./native-gatt.mjs";

const help = `Usage: npm run piano -- <command>

  read [--grams-per-portion <g>] [--output <file>]
  sample [--grams-per-portion <g>] [--output <file>]
  monitor [--count <n>] [--grams-per-portion <g>] [--output <file>]
${cliSettingHelp}
  song read <file>
  song write <new-file> <sample-id>...
  song preview <file> <RAW-volume-folder>

Live commands accept --device <macOS Bluetooth UUID>. Without it, the CLI
uses the first matching PetPiano, then pins that device for the session.
Reads, samples and settings emit JSON. Monitor reads every 30 seconds;
--output exports the latest 25 readings in the same format as the web app.
`;

function integer(value, label) {
  if (!/^\d+$/.test(value ?? "") || !Number.isSafeInteger(Number(value))) {
    throw new Error(`Enter an integer for ${label}.`);
  }
  return Number(value);
}

async function saveReadings(file, json) {
  const output = resolve(file);
  const directory = await mkdtemp(join(dirname(output), ".petpiano-export-"));
  try {
    const temporary = join(directory, "readings.json");
    await writeFile(temporary, json, { mode: 0o600 });
    await rename(temporary, output);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function song([action, file, ...args], stdout) {
  if (action === "write" && file && args.length) {
    const notes = args.map(value => integer(value, "sample ID"));
    await writeFile(file, writeSong(notes), { flag: "wx" });
  } else if (action === "read" && file && args.length === 0) {
    stdout.write(JSON.stringify(readSong(await readFile(file, "utf8"))) + "\n");
  } else if (action === "preview" && file && args.length === 1) {
    if (process.platform !== "darwin") throw new Error("Audio preview uses afplay on macOS.");
    const notes = readSong(await readFile(file, "utf8"));
    const folder = args[0];
    const files = (await readdir(folder, { withFileTypes: true })).filter(entry => entry.isFile());
    const bank = sampleBank(files, entry => entry.name);
    for (const entry of previewSequence(notes, bank)) {
      await promisify(execFile)("/usr/bin/afplay", [resolve(folder, entry.name)]);
    }
  } else {
    throw new Error("Use --help for the song commands.");
  }
}

export async function runCli(args, {
  createGatt = createNativeGatt, stdout = process.stdout, stderr = process.stderr,
} = {}) {
  const { positionals: [command, ...positionals], values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" }, device: { type: "string" },
      count: { type: "string" }, "grams-per-portion": { type: "string" }, output: { type: "string" },
    },
  });
  if (!command || values.help) {
    stdout.write(help);
    return;
  }

  const allowedOptions = {
    read: ["device", "grams-per-portion", "output"], sample: ["grams-per-portion", "output"],
    monitor: ["device", "count", "grams-per-portion", "output"], set: ["device"], song: [],
  };
  if (!Object.hasOwn(allowedOptions, command)) throw new Error("Unknown command. Use --help.");
  for (const option of Object.keys(values)) {
    if (!allowedOptions[command].includes(option)) throw new Error(`--${option} is unavailable for ${command}.`);
  }
  if (command === "song") return song(positionals, stdout);
  if (command !== "set" && positionals.length) throw new Error("Unexpected argument. Use --help.");
  const change = command === "set" ? parseCliSetting(positionals) : undefined;
  const calibration = values["grams-per-portion"] === undefined ? null : Number(values["grams-per-portion"]);
  if (values["grams-per-portion"] !== undefined && estimateGrams(1, calibration) === null) {
    throw new Error("Calibration must be 0.1–500 g per portion.");
  }

  const history = [];
  const save = async snapshot => {
    history.unshift(snapshot);
    if (history.length > historyLimit) history.pop();
    if (values.output) await saveReadings(values.output, exportReadings(history, calibration) + "\n");
    else stdout.write(exportReadings([snapshot], calibration) + "\n");
  };
  if (command === "sample") return save({ packets: sample, values: decode(sample) });
  if (values.device && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(values.device)) {
    throw new Error("--device must be a macOS Bluetooth UUID.");
  }

  const count = values.count === undefined ? Infinity : integer(values.count, "monitor count");
  if (count === 0) throw new Error("Monitor count must be at least 1.");
  const gatt = createGatt(values.device);
  const read = async (pendingChange) => {
    try {
      return await readPiano(gatt, phase => stderr.write(phase + "\n"), 22_000, pendingChange);
    } finally {
      gatt.disconnect();
    }
  };
  if (change) {
    let snapshot;
    try {
      snapshot = await read(change);
    } catch (error) {
      throw new Error(`Change unconfirmed. ${error.message} Read the piano again before retrying.`);
    }
    stderr.write(`PetPiano device: ${gatt.device}\n`);
    await save(snapshot);
    if (!snapshot.settingVerified) throw new Error("The piano did not report the requested setting.");
  } else if (command === "read") {
    const snapshot = await read();
    stderr.write(`PetPiano device: ${gatt.device}\n`);
    await save(snapshot);
  } else {
    const stop = new AbortController();
    const interrupt = () => stop.abort();
    process.on("SIGINT", interrupt);
    try {
      for (let index = 0; index < count && !stop.signal.aborted; index++) {
        const snapshot = await read();
        if (!index) stderr.write(`PetPiano device: ${gatt.device}\n`);
        await save(snapshot);
        if (index + 1 < count && !stop.signal.aborted) {
          await delay(monitorIntervalMs, undefined, { signal: stop.signal });
        }
      }
    } catch (error) {
      if (!stop.signal.aborted || error.name !== "AbortError") throw error;
    } finally {
      process.off("SIGINT", interrupt);
    }
  }
}

function createNativeGatt(device) {
  if (process.platform !== "darwin") throw new Error("Live Bluetooth uses CoreBluetooth on macOS.");
  return new NativeGatt(device);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
