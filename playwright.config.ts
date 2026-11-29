import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  timeout: 180_000,
  expect: { timeout: 10_000 },
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: "http://127.0.0.1:5173",
    trace: "retain-on-failure",
  },
  webServer: {
    // Backends (globalSetup) and the dev server use the same fixed loopback
    // ports, so the dev server needs no dynamic wiring. Always start fresh:
    // a stale dev server would proxy to dead backends.
    command: "npx --no-install vp -C apps/web dev --host 127.0.0.1 --port 5173 --strictPort",
    url: "http://127.0.0.1:5173/",
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
