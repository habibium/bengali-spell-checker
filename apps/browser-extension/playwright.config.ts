import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:4180" },
  webServer: {
    command: "node e2e/server.mjs",
    url: "http://127.0.0.1:4180/plain.html",
    reuseExistingServer: !process.env.CI,
    timeout: 15_000,
  },
});
