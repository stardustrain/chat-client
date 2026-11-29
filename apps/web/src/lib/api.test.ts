import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  ConflictError,
  SessionError,
  UnauthorizedError,
  ValidationError,
  fetchMe,
  signupUser,
  validateSignup,
} from "./api";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("fetchMe", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("resolves the user id on 200", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(200, { user_id: "u-1" })));
    await expect(fetchMe()).resolves.toEqual({ userId: "u-1" });
  });

  it("throws UnauthorizedError on 401 without a session", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse(401, { error: "missing session" })),
    );
    await expect(fetchMe()).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("throws UnauthorizedError on 401 for an invalid session", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse(401, { error: "invalid session" })),
    );
    await expect(fetchMe()).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("throws SessionError on 500", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse(500, { error: "session lookup failed" })),
    );
    const promise = fetchMe();
    await expect(promise).rejects.toBeInstanceOf(SessionError);
    await expect(promise).rejects.toThrow(/session lookup failed/);
  });

  it("throws SessionError when the server is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("failed to fetch")));
    await expect(fetchMe()).rejects.toBeInstanceOf(SessionError);
  });
});

describe("signupUser", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const input = {
    email: "a@b.com",
    password: "secret",
    nickname: "nick",
  };

  it("resolves the user id on 201", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(201, { user_id: "u-2" }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(signupUser(input)).resolves.toEqual({ userId: "u-2" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/signup");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual(input);
  });

  it("throws ConflictError on 409", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse(409, { error: "signup failed" })),
    );
    await expect(signupUser(input)).rejects.toBeInstanceOf(ConflictError);
  });

  it("throws ValidationError on 400", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse(400, { error: "signup failed" })),
    );
    await expect(signupUser(input)).rejects.toBeInstanceOf(ValidationError);
  });

  it("throws ValidationError on 400 missing field", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse(400, { error: "missing field" })),
    );
    await expect(signupUser(input)).rejects.toBeInstanceOf(ValidationError);
  });

  it("throws SessionError on 500", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse(500, { error: "signup failed" })),
    );
    await expect(signupUser(input)).rejects.toBeInstanceOf(SessionError);
  });

  it("throws SessionError when the server is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("failed to fetch")));
    await expect(signupUser(input)).rejects.toBeInstanceOf(SessionError);
  });
});

describe("validateSignup", () => {
  it("accepts a valid signup", () => {
    expect(validateSignup({ email: "a@b.com", password: "secret", nickname: "n" })).toEqual({});
  });

  it("trims email and nickname before validating", () => {
    expect(validateSignup({ email: " a@b.com ", password: "x", nickname: " n " })).toEqual({});
  });

  it("flags empty fields", () => {
    const errors = validateSignup({ email: "", password: "", nickname: "" });
    expect(errors.email).toBe("Email is required.");
    expect(errors.password).toBe("Password is required.");
    expect(errors.nickname).toBe("Nickname is required.");
  });

  it("flags invalid email addresses", () => {
    for (const email of ["not-an-email", "a b@c.com", "a@b", "@b.com", "a@.com"]) {
      expect(validateSignup({ email, password: "x", nickname: "n" }).email).toBe(
        "Enter a valid email address, like name@example.com.",
      );
    }
  });

  it("flags passwords longer than 72 bytes", () => {
    const ascii = "a".repeat(73);
    expect(validateSignup({ email: "a@b.com", password: ascii, nickname: "n" }).password).toBe(
      "Password must be 72 characters or fewer.",
    );
  });

  it("counts multi-byte password bytes, not characters", () => {
    const emoji = "😀".repeat(19);
    expect(new TextEncoder().encode(emoji).length).toBe(76);
    expect(validateSignup({ email: "a@b.com", password: emoji, nickname: "n" }).password).toBe(
      "Password must be 72 characters or fewer.",
    );
  });
});
