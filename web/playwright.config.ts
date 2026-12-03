import { defineConfig } from "@playwright/test";

const port = process.env.BALANCEGUARD_WEB_PORT ?? "13003";
if (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65_535) {
  throw new Error("Expected a valid localhost port for Next.js.");
}
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 12_000 },
  use: {
    baseURL,
    browserName: "chromium",
    channel: process.env.BALANCEGUARD_E2E_CHANNEL,
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1",
    env: { PORT: port },
    url: baseURL,
    timeout: 30_000,
  },
});
