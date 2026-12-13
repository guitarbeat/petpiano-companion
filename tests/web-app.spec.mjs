import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

import { readFile } from "node:fs/promises";
import { runCli } from "../cli/petpiano.mjs";
import { mealCount, mealSettings, settings } from "../web/settings.mjs";
import { createPianoFixture, fixturePackets } from "./piano-fixture.mjs";

async function loadPiano(page) {
  await page.addInitScript({ content: `
    window.pianoFixture = (${createPianoFixture.toString()})(${JSON.stringify(fixturePackets)});
    Object.defineProperty(navigator, "bluetooth", { value: {
      async requestDevice() { return { id: "piano-a", gatt: window.pianoFixture.gatt }; },
    } });
  ` });
  await page.goto("/");
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const readDone = page => expect(page.getByRole("status").filter({ hasText: "Read complete. Bluetooth disconnected." })).toBeVisible();

async function connectPiano(page) {
  await button(page, "Connect & read").click();
  await readDone(page);
}

test("a fresh read unlocks firmware controls after reload", async ({ page }) => {
  await loadPiano(page);
  await connectPiano(page);
  await page.reload();
  await button(page, "View sample").click();
  await expect(button(page, "Set volume")).toBeDisabled();
  await expect(button(page, "Set mode")).toBeDisabled();
  await connectPiano(page);
  await expect(page.locator("#volume-summary")).toHaveText("4 / 7");
  await expect(page.getByRole("combobox", { name: "Volume", exact: true })).toHaveValue("4");
  await expect(button(page, "Set volume")).toBeEnabled();
  await expect(button(page, "Set mode")).toBeEnabled();
  await page.getByRole("combobox", { name: "Volume", exact: true }).selectOption("5");
  await button(page, "Set volume").click();
  await expect(page.locator("#status")).toHaveText("Setting confirmed by the piano.");
  await expect(page.locator("#volume-summary")).toHaveText("5 / 7");
  expect(await page.evaluate(() => window.pianoFixture.writes)).toEqual([
    { channel: "34", bytes: [3, 64, 130, 168] },
  ]);
});

test("firmware music and all three meal sizes are editable after connecting", async ({ page }) => {
  await loadPiano(page);
  await connectPiano(page);
  await page.getByText("Music & portion settings", { exact: true }).click();
  await page.getByText("Feeding & concert schedule", { exact: true }).click();
  await expect(button(page, "Save double note")).toBeEnabled();
  await expect(button(page, "Save song selection")).toBeEnabled();
  for (const meal of [1, 2, 3]) {
    for (const field of ["state", "time", "size"]) {
      await expect(button(page, `Save meal ${meal} ${field}`)).toBeEnabled();
    }
  }
  await page.getByRole("spinbutton", { name: "Meal 3 size", exact: true }).fill("3");
  await button(page, "Save meal 3 size").click();
  await expect(page.locator("#status")).toHaveText("Setting confirmed by the piano.");
  expect(await page.evaluate(() => window.pianoFixture.writes.map(write => write.channel))).toEqual(["35"]);
});

test("ignored writes stay unconfirmed and failed refreshes lock settings", async ({ page }) => {
  await loadPiano(page);
  await connectPiano(page);
  await page.evaluate(() => { window.pianoFixture.ignoreWrites = true; });
  await page.getByLabel("Volume", { exact: true }).selectOption("5");
  await button(page, "Set volume").click();
  await expect(page.locator("#status")).toContainText("did not report the requested setting");
  await page.evaluate(() => { window.pianoFixture.fail = true; });
  await button(page, "Refresh").click();
  await expect(page.locator("#snapshot-source")).toContainText("Stale");
  await expect(button(page, "Set volume")).toBeDisabled();
});

test("clock sync is explicit and verifies the local time", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 28, 0, 1, 2));
  await loadPiano(page);
  await button(page, "View sample").click();
  await expect(button(page, "Sync piano clock")).toBeDisabled();
  await connectPiano(page);
  expect(await page.evaluate(() => window.pianoFixture.writes)).toEqual([]);
  await button(page, "Sync piano clock").click();
  await expect(page.locator("#status")).toHaveText("Clock synced.");
  await expect(page.locator("#clock")).toHaveText("12:01:02 AM");
  expect(await page.evaluate(() => window.pianoFixture.writes)).toEqual([
    { channel: "36", bytes: [0x6a, 0xf8, 0xc0, 0x42] },
  ]);
});

test("one-page app is keyboard reachable and passes axe in sample and live states", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loadPiano(page);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Overview", exact: true })).toBeFocused();
  await button(page, "View sample").click();
  await expect(page.locator("#song")).toBeVisible();
  await expect(page.locator("#activity")).toBeVisible();
  const audit = () => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect((await audit()).violations).toEqual([]);
  await connectPiano(page);
  await page.getByText("Music & portion settings", { exact: true }).click();
  await page.getByText("Feeding & concert schedule", { exact: true }).click();
  expect((await audit()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("browser and CLI write and read back the same bytes for every setting", async ({ page }) => {
  await loadPiano(page);
  await connectPiano(page);
  await page.getByText("Music & portion settings", { exact: true }).click();
  await page.getByText("Feeding & concert schedule", { exact: true }).click();

  const fixture = createPianoFixture(fixturePackets);
  const cliSnapshots = [];
  const cases = [
    ["Volume", "Set volume", "5", "5", ["volume", "5"]],
    ["Training mode", "Set mode", "4", "4", ["training", "4"]],
    ["Training mode", "Set mode", "0", "0", ["training", "normal"]],
    ["Training mode", "Set mode", "8", "8", ["training", "concert"]],
    ["Melody assist", "Save melody assist", "1", "1", ["melody-assist", "on"]],
    ["Daily portion limit", "Save daily portion limit", "11", "11", ["daily-limit", "11"]],
    ["Double note", "Save double note", "1", "1", ["double-note", "on"]],
    ["Song selection", "Save song selection", "1", "1", ["song-selection", "custom"]],
    ...Array.from({ length: mealCount }, (_, index) => {
      const n = String(index + 1);
      return [
        [`Meal ${n} state`, `Save meal ${n} state`, "1", "1", ["meal", n, "state", "on"]],
        [`Meal ${n} time`, `Save meal ${n} time`, "19:15", "19:15", ["meal", n, "time", "19:15"]],
        [`Meal ${n} size`, `Save meal ${n} size`, "3", "3", ["meal", n, "size", "3"]],
      ];
    }).flat(),
  ];

  expect(new Set(cases.filter(item => item[4][0] !== "meal").map(item => item[4][0])))
    .toEqual(new Set(Object.values(settings).map(item => item.token)));
  for (let index = 1; index <= mealCount; index++) {
    expect(new Set(cases.filter(item => item[4][0] === "meal" && item[4][1] === String(index)).map(item => item[4][2])))
      .toEqual(new Set(Object.values(mealSettings).map(item => item.token)));
  }

  for (const [label, submit, value, expected, args] of cases) {
    const input = page.getByLabel(label, { exact: true });
    if (await input.evaluate(element => element.tagName === "SELECT")) await input.selectOption(value);
    else await input.fill(value);
    await button(page, submit).click();
    await expect(page.locator("#status")).toHaveText("Setting confirmed by the piano.");
    await expect(input).toHaveValue(expected);
    let json = "";
    await runCli(["set", ...args], {
      createGatt: () => fixture.gatt,
      stdout: { write: chunk => { json += chunk; } },
      stderr: { write() {} },
    });
    cliSnapshots.push(JSON.parse(json).snapshots[0]);
  }

  expect(await page.evaluate(() => window.pianoFixture.writes)).toEqual(fixture.writes);
  const downloadPromise = page.waitForEvent("download");
  await button(page, "Export JSON").click();
  const download = await downloadPromise;
  const report = JSON.parse(await readFile(await download.path(), "utf8"));
  expect(report.schemaVersion).toBe(2);
  const withoutTimestamp = ({ capturedAt, ...snapshot }) => snapshot;
  expect(report.snapshots.slice(0, cases.length).reverse().map(withoutTimestamp))
    .toEqual(cliSnapshots.map(withoutTimestamp));
});
