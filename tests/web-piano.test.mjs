import assert from "node:assert/strict";
import test from "node:test";
import { decode, readPiano, sample, settingChange } from "../web/piano.mjs";
import { createPianoFixture } from "./piano-fixture.mjs";

const bytes = word => [word >>> 24, (word >>> 16) & 255, (word >>> 8) & 255, word & 255];

test("setting commands target only the selected packed field", () => {
  const volume = settingChange(sample, "volume", 6);
  assert.equal(volume.channel, "34");
  assert.deepEqual([...volume.bytes], [3, 64, 130, 176]);
  assert.equal(settingChange(sample, "volume", 4).bytes, null);
  const training = settingChange({ ...sample, 34: [3, 64, 130, 161] }, "training", 5);
  assert.equal(training.channel, "34");
  assert.deepEqual([...training.bytes], [5, 64, 130, 160]);
  assert.equal(training.matches({ 34: [5, 64, 130, 161] }), false);
  assert.throws(() => settingChange({ 34: [0x83, 64, 130, 160] }, "training", 5), /dispense flag/);
});

test("schedule writes preserve neighboring slots and flags", () => {
  const original = 0xfef0e0df;
  const change = settingChange({ 37: bytes(original) }, "mealTime", { index: 1, input: "00:45" });
  assert.equal(change.channel, "37");
  assert.deepEqual([...change.bytes], bytes((original & ~(127 << 7)) | (51 << 7)));
  assert.equal(change.matches({ 37: change.bytes }), true);
  assert.throws(() => settingChange(sample, "mealTime", { index: 1, input: "12:05" }), /15/);
  assert.equal(settingChange(sample, "mealEnabled", { index: 1, input: 1 }).channel, "34");
});

test("music, limit and Concert mode write their observed fields", () => {
  assert.equal(settingChange(sample, "melody", 1).channel, "34");
  const limit = settingChange(sample, "limit", 20);
  assert.equal(limit.channel, "34");
  assert.equal((limit.bytes[2] << 2 | limit.bytes[3] >>> 6) & 255, 20);
  assert.deepEqual([...settingChange(sample, "training", 8).bytes], [0, 64, 130, 161]);
  assert.throws(() => settingChange(sample, "limit", 256), /Invalid/);
  assert.equal(settingChange(sample, "songMode", 1).channel, "35");
  assert.equal(settingChange(sample, "doubleNote", 1).channel, "37");
  assert.equal(settingChange(sample, "mealSize", { index: 2, input: 31 }).channel, "35");
});

test("settings are read back from the piano and an ignored write is not verified", async () => {
  const calls = [];
  const gatt = {
    async connect() { this.connected = true; return this; },
    disconnect() { this.connected = false; },
    async getPrimaryService() { return this; },
    async getCharacteristic(uuid) {
      const channel = uuid.slice(0, 2);
      return {
        properties: { write: true },
        async readValue() {
          calls.push(`read ${channel}`);
          return new DataView(Uint8Array.from(sample[channel]).buffer);
        },
        async writeValueWithResponse(payload) {
          calls.push(`write ${channel} ${Array.from(payload).join(",")}`);
        },
      };
    },
  };
  const result = await readPiano(gatt, () => {}, 1000, { setting: "volume", value: 6 });
  assert.equal(result.settingVerified, false);
  assert.equal(result.values.firmwareVolume, 4);
  assert.deepEqual(calls, ["read 34", "write 34 3,64,130,176", "read 34", "read 35", "read 36", "read 37"]);
  assert.equal(gatt.connected, false);
});

test("decodes the recorded retail packets", () => {
  const { clock, level, firmwareVolume, firmware } = decode(sample);
  assert.deepEqual(clock, { month: 11, day: 26, hour: 11, minute: 52, second: 46, pm: false });
  assert.equal(level, 3);
  assert.equal(firmwareVolume, 4);
  assert.equal(firmware.rewardDue, 2);
  assert.equal(firmware.meals.length, 3);
  assert.equal(decode({ ...sample, 36: bytes(0) }).clock, null);
});

test("clock sync sets local midnight and verifies the clock packet", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 10, 28, 0, 1, 2) });
  const fixture = createPianoFixture(sample);
  const change = { setting: "clock" };
  const result = await readPiano(fixture.gatt, () => {}, 1000, change);
  assert.deepEqual(fixture.writes, [{ channel: "36", bytes: [0x6a, 0xf8, 0xc0, 0x42] }]);
  assert.equal(result.settingVerified, true);

  const ignored = createPianoFixture(sample);
  ignored.ignoreWrites = true;
  assert.equal((await readPiano(ignored.gatt, () => {}, 1000, change)).settingVerified, false);
});
