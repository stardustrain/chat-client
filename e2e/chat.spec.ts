import { expect, test, type Page } from "@playwright/test";

import { listConnectionIds, startChatServer, startEds, stopChatServer, stopEds } from "./infra";

const uniqueEmail = () =>
  `e2e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}@example.com`;

async function fillSignup(
  page: Page,
  email: string,
  password = "correct-horse-battery",
  nickname = "E2E",
): Promise<void> {
  await page.goto("/signup");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByLabel("Nickname").fill(nickname);
}

async function signup(page: Page, email: string): Promise<void> {
  await fillSignup(page, email);
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page).toHaveURL(/\/$/);
}

async function userIdOf(page: Page): Promise<string> {
  await expect(page.getByTestId("user-id")).toBeVisible();
  return (await page.getByTestId("user-id").getAttribute("title")) ?? "";
}

async function interruptEds(page: Page): Promise<void> {
  stopEds();
  try {
    await expect(page.getByTestId("connection-status")).toHaveText("Connection failed");
  } finally {
    await startEds();
  }
}

test.describe("signup and session", () => {
  test("unauthenticated entry redirects to the signup form", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/signup/);
    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByLabel("Password")).toBeVisible();
    await expect(page.getByLabel("Nickname")).toBeVisible();
  });

  test("signup signs in through the HttpOnly cookie and connects", async ({ page }) => {
    const email = uniqueEmail();
    await signup(page, email);

    const userId = await userIdOf(page);
    expect(userId).not.toBe("");
    await expect(page.getByTestId("connection-status")).toHaveText("Connected");
    await expect(page.getByText("No messages yet")).toBeVisible();

    await expect
      .poll(async () => (await listConnectionIds(userId)).length, {
        timeout: 15_000,
      })
      .toBe(1);

    // The session token is never visible to client-side scripts.
    const cookieCount = await page.evaluate(() => document.cookie.match(/session=/g)?.length ?? 0);
    expect(cookieCount).toBe(0);
  });

  test("refresh re-checks /me and reconnects without re-signing-up", async ({ page }) => {
    const email = uniqueEmail();
    await signup(page, email);
    await expect(page.getByTestId("connection-status")).toHaveText("Connected");
    const userId = await userIdOf(page);

    await page.reload();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("connection-status")).toHaveText("Connected");
    await expect(page.getByTestId("user-id")).toHaveText(userId);

    await expect
      .poll(async () => (await listConnectionIds(userId)).length, {
        timeout: 15_000,
      })
      .toBe(1);
  });

  test("duplicate email shows a distinct conflict message", async ({ browser, page }) => {
    const email = uniqueEmail();
    await signup(page, email);
    expect(page.url()).toMatch(/\/$/);

    const context = await browser.newContext();
    const fresh = await context.newPage();
    await fillSignup(fresh, email);
    await fresh.getByRole("button", { name: "Sign up" }).click();

    await expect(fresh).toHaveURL(/\/signup/);
    await expect(
      fresh.getByText("This email is already registered.", { exact: false }),
    ).toBeVisible();
    await expect(fresh.getByText("Signup was rejected.", { exact: false })).not.toBeVisible();
    await context.close();
  });

  test("invalid email fails client validation without a server round trip", async ({ page }) => {
    let signupRequests = 0;
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url().includes("/signup")) {
        signupRequests++;
      }
    });

    await fillSignup(page, "not-an-email");
    await page.getByRole("button", { name: "Sign up" }).click();

    await expect(page.getByText("Enter a valid email address", { exact: false })).toBeVisible();
    await expect(page).toHaveURL(/\/signup/);
    expect(signupRequests).toBe(0);
  });

  test("server-rejected signup shows a 400 failure, distinct from 409", async ({ browser }) => {
    // 255-character local part: passes the client pattern, fails the server.
    const email = `${"a".repeat(255)}@example.com`;
    const context = await browser.newContext();
    const fresh = await context.newPage();
    await fillSignup(fresh, email);
    await fresh.getByRole("button", { name: "Sign up" }).click();

    await expect(fresh).toHaveURL(/\/signup/);
    await expect(fresh.getByText("Signup was rejected.", { exact: false })).toBeVisible();
    await expect(
      fresh.getByText("This email is already registered.", { exact: false }),
    ).not.toBeVisible();
    await context.close();
  });
});

test.describe("session errors", () => {
  test("unreachable chat server shows a session error with manual retry", async ({ page }) => {
    const email = uniqueEmail();
    await signup(page, email);
    await expect(page.getByTestId("connection-status")).toHaveText("Connected");

    stopChatServer();
    try {
      await page.reload();

      await expect(page.getByTestId("session-error")).toBeVisible();
      await expect(page.getByTestId("session-error")).toContainText("Session check failed");

      // Retry while the server is still down stays on the error screen.
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(page.getByTestId("session-error")).toBeVisible();
    } finally {
      await startChatServer();
    }
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("connection-status")).toHaveText("Connected");
  });
});

test.describe("tabs and EDS lifecycle", () => {
  test("two tabs hold independent sockets; closing one removes only its id", async ({ page }) => {
    const email = uniqueEmail();
    await signup(page, email);
    await expect(page.getByTestId("connection-status")).toHaveText("Connected");
    const userId = await userIdOf(page);

    await expect.poll(() => listConnectionIds(userId)).toHaveLength(1);
    const [firstId] = await listConnectionIds(userId);
    const context = page.context();
    const tabTwo = await context.newPage();
    await tabTwo.goto("/");
    await expect(tabTwo.getByTestId("connection-status")).toHaveText("Connected");

    await expect
      .poll(async () => (await listConnectionIds(userId)).length, {
        timeout: 15_000,
      })
      .toBe(2);

    const both = await listConnectionIds(userId);
    expect(both).toContain(firstId);
    const survivor = both.find((id) => id !== firstId);
    expect(survivor).toBeTruthy();
    await page.close();
    await expect.poll(() => listConnectionIds(userId)).toEqual([survivor]);

    await expect(tabTwo.getByTestId("connection-status")).toHaveText("Connected");
    await tabTwo.close();
    await expect.poll(() => listConnectionIds(userId)).toEqual([]);
    const me = await context.request.get("/me");
    expect(me.status()).toBe(200);
    expect(await me.json()).toMatchObject({ user_id: userId });
  });

  test("EDS outage: no automatic reconnect until the user clicks", async ({ page }) => {
    const email = uniqueEmail();
    await signup(page, email);
    await expect(page.getByTestId("connection-status")).toHaveText("Connected");

    await page.clock.install();
    await interruptEds(page);
    await page.clock.runFor(4_000);
    // The server is back up, but nothing may reconnect on its own.
    await expect(page.getByTestId("connection-status")).toHaveText("Connection failed");

    await page.getByRole("button", { name: "Reconnect" }).click();
    await expect(page.getByTestId("connection-status")).toHaveText("Connected");
  });

  test("reconnect without the session cookie returns to signup", async ({ page, context }) => {
    await signup(page, uniqueEmail());
    await expect(page.getByTestId("connection-status")).toHaveText("Connected");
    await interruptEds(page);
    await context.clearCookies();

    const attempts: string[] = [];
    page.on("websocket", (ws) => {
      if (new URL(ws.url()).pathname === "/ws") attempts.push(ws.url());
    });
    await page.getByRole("button", { name: "Reconnect" }).click();
    await expect(page).toHaveURL(/\/signup/);
    await expect(page.getByRole("button", { name: "Sign up" })).toBeVisible();
    expect(attempts).toHaveLength(0);
  });

  test("rapid reconnect clicks result in exactly one socket", async ({ page }) => {
    const email = uniqueEmail();
    await signup(page, email);
    await expect(page.getByTestId("connection-status")).toHaveText("Connected");
    const userId = await userIdOf(page);

    await interruptEds(page);

    const sockets: string[] = [];
    page.on("websocket", (ws) => {
      if (new URL(ws.url()).pathname === "/ws") sockets.push(ws.url());
    });
    const reconnect = page.getByRole("button", { name: "Reconnect" });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/me", async (route) => {
      await gate;
      await route.continue();
    });
    try {
      await reconnect.evaluate((el: HTMLButtonElement) => {
        for (let i = 0; i < 5; i++) el.click();
      });
      await expect(page.getByRole("button", { name: "Checking session…" })).toBeDisabled();
      expect(sockets).toHaveLength(0);
    } finally {
      release();
    }
    await expect(page.getByTestId("connection-status")).toHaveText("Connected");
    expect(sockets).toHaveLength(1);
    await expect
      .poll(async () => (await listConnectionIds(userId)).length, {
        timeout: 15_000,
      })
      .toBe(1);
  });
});
