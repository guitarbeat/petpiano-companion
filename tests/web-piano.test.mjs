import assert from "node:assert/strict";
import test from "node:test";
import { decode, estimateGrams, sample } from "../web/piano.mjs";

const bytes = word => [word >>> 24, (word >>> 16) & 255, (word >>> 8) & 255, word & 255];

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
