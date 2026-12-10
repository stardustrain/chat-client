import { defineConfig } from "@playwright/test";
import { testPorts } from "./e2e/ports";

const ports = await testPorts();
const baseURL = `http://127.0.0.1:${ports.web}`;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  outputDir: `test-results/run-${ports.web}`,
  timeout: 180_000,
  expect: { timeout: 10_000 },
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: { baseURL: `http://localhost:${ports.web}`, trace: "retain-on-failure" },
  webServer: {
    command: `npx --no-install vp -C apps/web dev --host 127.0.0.1 --port ${ports.web} --strictPort`,
    url: baseURL,
    env: {
      CHAT_SERVER_URL: `http://127.0.0.1:${ports.chat}`,
      EDS_URL: `ws://127.0.0.1:${ports.eds}`,
    },
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
