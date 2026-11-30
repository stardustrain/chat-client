import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { chromium } from "@playwright/test";

// Drives the real Fast Refresh check against the full e2e stack:
// provisions the disposable backends (e2e/global-setup), starts the dev
// server, makes a real, visible edit to a source file to trigger HMR,
// asserts the update applied (no vacuous pass) and that component state
// survived (Fast Refresh) instead of being wiped (full reload).

const repoRoot = process.cwd();
const target = process.argv[2] ?? "button";
const appDir = path.join(repoRoot, "apps", "web", "src");
const buttonPath = path.join(appDir, "components", "ui", "button.tsx");
const scrollerPath = path.join(appDir, "components", "ui", "message-scroller.tsx");
const rootLayoutPath = path.join(appDir, "components", "root-layout.tsx");
const chatViewPath = path.join(appDir, "components", "chat-view.tsx");
const signupPath = path.join(appDir, "components", "signup-view.tsx");

interface EditSpec {
  file: string;
  from: string;
  to: string;
  needsSignup: boolean;
  assertApplied: (page: import("@playwright/test").Page) => Promise<boolean>;
  stateValue: (page: import("@playwright/test").Page) => Promise<string>;
}

const edits: Record<string, EditSpec> = {
  button: {
    file: buttonPath,
    from: 'data-slot="button"',
    to: 'data-slot="button-rr"',
    needsSignup: false,
    assertApplied: async (page) =>
      (await page
        .getByRole("button", { name: /sign up/i })
        .first()
        .getAttribute("data-slot")) === "button-rr",
    stateValue: (page) => page.getByLabel("Email").inputValue(),
  },
  "message-scroller": {
    file: scrollerPath,
    from: 'data-slot="message-scroller"',
    to: 'data-slot="message-scroller-rr"',
    needsSignup: true,
    assertApplied: async (page) =>
      (await page.locator('[data-slot="message-scroller-rr"]').count()) > 0,
    stateValue: async (page) => (await page.getByTestId("connection-status").textContent()) ?? "",
  },
  "root-layout": {
    file: rootLayoutPath,
    from: 'className="min-h-dvh bg-background text-foreground"',
    to: 'className="min-h-dvh bg-background text-foreground rr-root"',
    needsSignup: false,
    assertApplied: async (page) => (await page.locator(".rr-root").count()) > 0,
    stateValue: (page) => page.getByLabel("Email").inputValue(),
  },
  "chat-view": {
    file: chatViewPath,
    from: '<p className="text-sm font-medium">No messages yet</p>',
    to: '<p className="text-sm font-medium">No messages yet (rr)</p>',
    needsSignup: true,
    assertApplied: async (page) => (await page.getByText("No messages yet (rr)").count()) > 0,
    stateValue: async (page) => (await page.getByTestId("connection-status").textContent()) ?? "",
  },
  signup: {
    file: signupPath,
    from: 'placeholder="name@example.com"',
    to: 'placeholder="rr-probe@example.com"',
    needsSignup: false,
    assertApplied: async (page) =>
      ((await page.getByLabel("Email").getAttribute("placeholder")) ?? "") ===
      "rr-probe@example.com",
    stateValue: (page) => page.getByLabel("Email").inputValue(),
  },
};

const spec = edits[target];
if (!spec) {
  console.error(`unknown target: ${target}`);
  process.exit(2);
}
if (!fs.existsSync(spec.file)) {
  console.error(`target file missing (pre-fix layout?): ${spec.file}`);
  process.exit(2);
}
if (!fs.readFileSync(spec.file, "utf8").includes(spec.from)) {
  console.error(`edit anchor not found in ${spec.file}`);
  process.exit(2);
}

const { default: globalSetup } = await import("./global-setup");
const teardown = await globalSetup();

const devServer = spawn(
  "npx",
  [
    "--no-install",
    "vp",
    "-C",
    "apps/web",
    "dev",
    "--host",
    "127.0.0.1",
    "--port",
    "5199",
    "--strictPort",
  ],
  { cwd: repoRoot, stdio: "ignore" },
);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function waitFor(url: string, ms = 60_000): Promise<void> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      await res.body?.cancel();
      return;
    } catch {
      await sleep(300);
    }
  }
  throw new Error(`timed out waiting for ${url}`);
}

await waitFor("http://127.0.0.1:5199/");

const results: string[] = [];
const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const startPath = spec.needsSignup ? "/" : "/signup";
  await page.goto(`http://127.0.0.1:5199${startPath}`);

  if (spec.needsSignup) {
    const email = `rr-${Date.now().toString(36)}@example.com`;
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("correct-horse-battery");
    await page.getByLabel("Nickname").fill("RR");
    await page.getByRole("button", { name: "Sign up" }).click();
    await page.waitForFunction(
      () =>
        document.querySelector('[data-testid="connection-status"]')?.textContent === "Connected",
      undefined,
      { timeout: 20_000 },
    );
  } else {
    await page.getByLabel("Email").waitFor();
    await page.getByLabel("Email").fill("refresh-probe@example.com");
  }

  await page.evaluate(() => {
    (window as unknown as Record<string, string>).__rr_marker = "alive";
  });

  const original = fs.readFileSync(spec.file, "utf8");
  const edited = original.replace(spec.from, spec.to);
  fs.writeFileSync(spec.file, edited);
  try {
    await sleep(3_000);
    const applied = await spec.assertApplied(page);
    const marker = await page.evaluate(
      () => (window as unknown as Record<string, string | undefined>).__rr_marker,
    );
    const stateAfter = await spec.stateValue(page);

    results.push(`target=${target} (${path.relative(repoRoot, spec.file)})`);
    results.push(`HMR update applied: ${applied ? "YES" : "NO"}`);
    results.push(`window marker: ${marker === "alive" ? "RETAINED" : "WIPED (full reload)"}`);
    results.push(`state after HMR: ${JSON.stringify(stateAfter)}`);
    const retained =
      marker === "alive" &&
      (spec.needsSignup ? stateAfter === "Connected" : stateAfter === "refresh-probe@example.com");
    results.push(
      applied && retained
        ? "RESULT: HMR applied, Fast Refresh state RETAINED"
        : `RESULT: FAIL (applied=${applied}, retained=${retained})`,
    );
  } finally {
    fs.writeFileSync(spec.file, original);
  }
  await context.close();
} finally {
  await browser.close();
  devServer.kill("SIGTERM");
  await teardown();
  await sleep(500);
}

console.log(results.join("\n"));
