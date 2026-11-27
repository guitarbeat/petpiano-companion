import { defineConfig } from "@playwright/test";

const port = process.env.PET_PIANO_TEST_PORT || "18765";
if (!/^\d+$/.test(port)) throw new Error("PET_PIANO_TEST_PORT must be numeric.");
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests",
  testMatch: "*.spec.mjs",
  use: {
    baseURL,
    channel: process.env.PET_PIANO_TEST_CHROME ? "chrome" : undefined,
    trace: "retain-on-failure",
  },
  webServer: {
    command: `python3 -m http.server ${port} --bind 127.0.0.1 --directory web`,
    url: baseURL,
  },
});
