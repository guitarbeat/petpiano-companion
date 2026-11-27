import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function loadPiano(page) {
  await page.addInitScript(() => {
    const words = {
      34: [3, 64, 130, 160],
      35: [16, 133, 51, 55],
      36: [106, 244, 189, 46],
      37: [0, 27, 56, 92],
    };
    window.pianoFixture = { writes: [], fail: false, ignoreWrites: false };
    Object.defineProperty(navigator, "bluetooth", { value: {
      async requestDevice() {
        return { id: "piano-a", gatt: {
          async connect() {
            if (window.pianoFixture.fail) throw new DOMException("Offline", "NetworkError");
            this.connected = true;
            return this;
          },
          disconnect() { this.connected = false; },
          async getPrimaryService() { return this; },
          async getCharacteristic(uuid) {
            const channel = uuid.slice(0, 2);
            return {
              properties: { write: true },
              async readValue() { return new DataView(Uint8Array.from(words[channel]).buffer); },
              async writeValueWithResponse(value) {
                window.pianoFixture.writes.push({ channel, bytes: [...value] });
                if (!window.pianoFixture.ignoreWrites) words[channel] = [...value];
              },
            };
          },
        } };
      },
    } });
  });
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
