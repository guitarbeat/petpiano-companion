import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { NativeGatt } from "../cli/native-gatt.mjs";
import { decode, exportReadings, readPiano, sample, serviceUUID, uuidFor, writeLayout } from "../web/piano.mjs";

const cli = fileURLToPath(new URL("../cli/petpiano.mjs", import.meta.url));
const run = (...args) => promisify(execFile)(process.execPath, [cli, ...args]);
const device = "3b4d3427-f8ec-4568-ba2e-2b4b77016623";

function mockBridge(onRequest) {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stdin = new PassThrough();
  const reply = response => child.stdout.write(JSON.stringify(response) + "\n");
  const input = createInterface({ input: child.stdin });
  input.on("line", line => {
    const command = JSON.parse(line);
    onRequest(command, reply);
    if (command.op === "disconnect") {
      child.stdout.end();
      child.emit("close", 0);
    }
  });
  return { child, reply };
}

test("the native transport reads, writes, and verifies on one connection", async () => {
  const packets = structuredClone(sample);
  const commands = [];
  const { child, reply } = mockBridge((command, respond) => {
    commands.push(command);
    const channel = command.uuid?.slice(0, 2);
    if (command.op === "read") respond({ bytes: packets[channel] });
    if (command.op === "write") {
      packets[channel] = command.bytes;
      respond({ ok: true });
    }
  });
  const gatt = new NativeGatt(device, (_, args) => {
    assert.deepEqual(args, [serviceUUID, ...["34", "35", "36", "37"].map(uuidFor), device]);
    queueMicrotask(() => reply({ device, writable: [uuidFor("34")] }));
    return child;
  });
  const snapshot = await readPiano(gatt, () => {}, 1000, {
    layout: writeLayout, setting: "training", value: 5,
  });
  assert.equal(snapshot.values.level, 5);
  assert.equal(snapshot.settingVerified, true);
  assert.deepEqual(commands.slice(0, 2), [
    { op: "read", uuid: uuidFor("34") },
    { op: "write", uuid: uuidFor("34"), bytes: [5, 64, 130, 160] },
  ]);
  assert.equal(commands.at(-1).op, "disconnect");
});

test("the native transport rejects another device and out-of-range packet bytes", async () => {
  const wrongDevice = mockBridge(() => {});
  const gatt = new NativeGatt(device, () => {
    queueMicrotask(() => wrongDevice.reply({ device: "another-piano", writable: [] }));
    return wrongDevice.child;
  });
  await assert.rejects(gatt.connect(), /unexpected device information/);
  assert.equal(gatt.connected, false);

  const malformed = mockBridge((command, respond) => {
    if (command.op === "read") respond({ bytes: [3, 64, 130, 416] });
  });
  const malformedGatt = new NativeGatt(device, () => {
    queueMicrotask(() => malformed.reply({ device, writable: [uuidFor("34")] }));
    return malformed.child;
  });
  await assert.rejects(readPiano(malformedGatt, () => {}, 1000), /invalid piano reading/);
  assert.equal(malformedGatt.connected, false);
});

test("CLI sample uses the shared export and validates settings before connecting", async () => {
  const { stdout } = await run("sample", "--grams-per-portion", "2");
  assert.equal(stdout.trim(), exportReadings([{ packets: sample, values: decode(sample) }], 2));
  await assert.rejects(run("set", "training", "9"), /Choose normal|Choose 1/);
  await assert.rejects(run("set", "meal", "2", "time", "12:05"), /15 minutes|:15/);
});

test("CLI writes and reads the web editor's song format", async t => {
  const directory = await mkdtemp(join(tmpdir(), "petpiano-test-"));
  t.after(() => rm(directory, { recursive: true }));
  const file = join(directory, "cs.pp");
  await run("song", "write", file, "1", "18", "1");
  assert.equal(await readFile(file, "utf8"), "1\n18\n1\n");
  assert.deepEqual(JSON.parse((await run("song", "read", file)).stdout), [1, 18, 1]);
  await assert.rejects(run("song", "write", file, "2"), /EEXIST/);
});

test("CLI exports replace a complete JSON file and clean up after a failed replacement", async t => {
  const directory = await mkdtemp(join(tmpdir(), "petpiano-test-"));
  t.after(() => rm(directory, { recursive: true }));
  const file = join(directory, "readings.json");
  await run("sample", "--output", file);
  await run("sample", "--output", file, "--grams-per-portion", "2");
  assert.equal(JSON.parse(await readFile(file, "utf8")).gramsPerPortion, 2);
  await assert.rejects(run("sample", "--output", directory), /rename/);
  assert.deepEqual(await readdir(directory), ["readings.json"]);
});
