import assert from "node:assert/strict";
import test from "node:test";
import { decode, estimateGrams, readPiano, sample, settingChange } from "../web/piano.mjs";

const bytes = word => [word >>> 24, (word >>> 16) & 255, (word >>> 8) & 255, word & 255];

test("setting commands target only the selected packed field", () => {
  const volume = settingChange(sample, "upstream", "volume", 6);
  assert.equal(volume.channel, "35");
  assert.deepEqual([...volume.bytes], [0x10, 0x85, 0x33, 0x37]);
  assert.equal(settingChange(sample, "firmware", "volume", 6).channel, "34");
  assert.equal(settingChange(sample, "firmware", "volume", 4).bytes, null);
  const training = settingChange({ ...sample, 34: [3, 64, 130, 161] }, "firmware", "training", 5);
  assert.equal(training.channel, "34");
  assert.deepEqual([...training.bytes], [5, 64, 130, 160]);
  assert.equal(training.matches({ 34: [5, 64, 130, 161] }), false);
  assert.throws(() => settingChange({ 34: [0x83, 64, 130, 160] }, "firmware", "training", 5), /dispense flag/);
  assert.throws(() => settingChange(sample, "both", "volume", 6), /Resolve/);
});

test("schedule writes preserve neighboring slots and flags in both layouts", () => {
  for (const [layout, stride] of [["firmware", 7], ["upstream", 8]]) {
    const original = 0xfef0e0df;
    const change = settingChange({ 37: bytes(original) }, layout, "mealTime", { index: 1, input: "00:45" });
    assert.equal(change.channel, "37");
    assert.deepEqual([...change.bytes], bytes((original & ~(127 << stride)) | (51 << stride)));
    assert.equal(change.matches({ 37: change.bytes }), true);
    assert.throws(() => settingChange(sample, layout, "mealTime", { index: 1, input: "12:05" }), /15/);
  }
  assert.equal(settingChange(sample, "firmware", "mealEnabled", { index: 1, input: 1 }).channel, "34");
  assert.equal(settingChange(sample, "upstream", "mealEnabled", { index: 1, input: 1 }).channel, "37");
});

test("music, limit, Concert mode, and layout-specific writes", () => {
  for (const [layout, settingsChannel] of [["firmware", "34"], ["upstream", "35"]]) {
    assert.equal(settingChange(sample, layout, "melody", 1).channel, settingsChannel);
    const limit = settingChange(sample, layout, "limit", 20);
    assert.equal(limit.channel, settingsChannel);
    assert.equal((limit.bytes[2] << 2 | limit.bytes[3] >>> 6) & 255, 20);
    assert.deepEqual([...settingChange(sample, layout, "training", 8).bytes], [0, 64, 130, 161]);
    assert.throws(() => settingChange(sample, layout, "limit", 256), /Invalid/);
  }
  assert.equal(settingChange(sample, "firmware", "songMode", 1).channel, "35");
  assert.equal(settingChange(sample, "firmware", "doubleNote", 1).channel, "37");
  assert.equal(settingChange(sample, "upstream", "schedule", 1).channel, "35");
  assert.equal(settingChange(sample, "firmware", "mealSize", { index: 2, input: 31 }).channel, "35");
  assert.throws(() => settingChange(sample, "upstream", "mealSize", { index: 2, input: 1 }), /unavailable/);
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
  const result = await readPiano(gatt, () => {}, 1000, { layout: "upstream", setting: "volume", value: 6 });
  assert.equal(result.settingVerified, false);
  assert.equal(result.values.upstreamVolume, 4);
  assert.deepEqual(calls, ["read 35", "write 35 16,133,51,55", "read 34", "read 35", "read 36", "read 37"]);
  assert.equal(gatt.connected, false);
});

test("retail capture preserves the two interpretations", () => {
  const { upstream, firmware } = decode(sample);
  assert.deepEqual(upstream.clock, { month: 11, day: 26, hour: 11, minute: 52, second: 46, pm: false });
  assert.equal(upstream.mode, "Tutor");
  assert.equal(upstream.level, 3);
  assert.equal(upstream.volume, 4);
  assert.equal(upstream.portionsToday, 2);
  assert.equal(upstream.battery, 3);
  assert.equal(upstream.wallPower, false);
  assert.equal(firmware.rewardDue, 2);
  assert.equal(estimateGrams(upstream.portionsToday, 5), 10);
});

test("upstream mode precedence, flags, and battery endpoints", () => {
  assert.equal(decode({ ...sample, 34: bytes(0) }).upstream.mode, "Normal");
  assert.equal(decode({ ...sample, 34: bytes(0) }).upstream.battery, 0);
  assert.equal(decode({ ...sample, 34: bytes(1) }).upstream.mode, "Concert");
  assert.equal(decode({ ...sample, 34: bytes((3 << 24) | 1) }).upstream.mode, "Tutor");
  const { upstream } = decode({
    ...sample,
    34: bytes((1 << 30) | (1 << 23) | (63 << 8)),
    35: bytes((1 << 31) | (31 << 22) | (5 << 17) | (200 << 6) | (7 << 3) | 4),
  });
  assert.equal(upstream.battery, 100);
  assert.equal(upstream.wallPower, true);
  assert.equal(upstream.jammed, true);
  assert.equal(upstream.scheduleEnabled, true);
  assert.equal(upstream.volume, 7);
  assert.equal(upstream.maxPortions, 200);
  assert.equal(upstream.melodyAssist, true);
  assert.deepEqual(upstream.meals.map(meal => meal.portions), [5, 31, null]);
});

test("upstream decodes three byte-wide meal slots and preserves unusual hour codes", () => {
  const { upstream } = decode({
    ...sample,
    36: bytes(0),
    37: [0, 0x0a, 0xfa, 0xd9],
  });
  assert.equal(upstream.clock, null);
  const slots = upstream.meals.map(({ enabled, hour, minute, pm }) => ({ enabled, hour, minute, pm }));
  assert.deepEqual(slots, [
    { enabled: true, hour: 6, minute: 15, pm: true },
    { enabled: true, hour: 14, minute: 30, pm: true },
    { enabled: false, hour: 2, minute: 30, pm: false },
  ]);
});

test("gram estimates require a finite calibration and allow a zero count", () => {
  for (const calibration of [null, undefined, NaN, Infinity, 0, 501]) {
    assert.equal(estimateGrams(2, calibration), null);
  }
  assert.equal(estimateGrams(0, 5), 0);
  assert.equal(estimateGrams(3, 1.23), 3.7);
});
