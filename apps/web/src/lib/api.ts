export interface Me {
  userId: string;
}

export interface SignupInput {
  email: string;
  password: string;
  nickname: string;
}

export type SignupField = "email" | "password" | "nickname";

export type FieldErrors = Partial<Record<SignupField, string>>;

export class UnauthorizedError extends Error {
  constructor() {
    super("The session is missing or invalid.");
    this.name = "UnauthorizedError";
  }
}

export class SessionError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "SessionError";
    this.status = status;
  }
}

export class ConflictError extends Error {
  constructor() {
    super("This email is already registered.");
    this.name = "ConflictError";
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

const REACHABLE = "We couldn't reach the chat server. Check that it is running, then try again.";

async function readErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: unknown };
    if (typeof data.error === "string" && data.error.length > 0) {
      return data.error;
    }
  } catch {
    // fall through
  }
  return `HTTP ${res.status}`;
}

export async function fetchMe(): Promise<Me> {
  let res: Response;
  try {
    res = await fetch("/me", { headers: { accept: "application/json" } });
  } catch {
    throw new SessionError(0, REACHABLE);
  }

  if (res.status === 200) {
    const data = (await res.json()) as { user_id: string };
    return { userId: data.user_id };
  }
  if (res.status === 401) {
    throw new UnauthorizedError();
  }

  const detail = await readErrorMessage(res);
  throw new SessionError(
    res.status,
    `The session check failed on the server (${detail}). Try again, or contact support if it keeps happening.`,
  );
}

export async function signupUser(input: SignupInput): Promise<Me> {
  let res: Response;
  try {
    res = await fetch("/signup", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(input),
    });
  } catch {
    throw new SessionError(0, REACHABLE);
  }

  if (res.status === 201) {
    const data = (await res.json()) as { user_id: string };
    return { userId: data.user_id };
  }
  if (res.status === 409) {
    throw new ConflictError();
  }
  if (res.status === 400) {
    throw new ValidationError("Signup was rejected. Check the fields and try again.");
  }

  const detail = await readErrorMessage(res);
  throw new SessionError(
    res.status,
    `Signup failed on the server (${detail}). Try again, or contact support if it keeps happening.`,
  );
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PASSWORD_BYTES = 72;

export function validateSignup(input: SignupInput): FieldErrors {
  const errors: FieldErrors = {};

  const email = input.email.trim();
  if (email.length === 0) {
    errors.email = "Email is required.";
  } else if (!EMAIL_PATTERN.test(email)) {
    errors.email = "Enter a valid email address, like name@example.com.";
  }

  const password = input.password;
  if (password.length === 0) {
    errors.password = "Password is required.";
  } else if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
    errors.password = "Password must be 72 characters or fewer.";
  }

  if (input.nickname.trim().length === 0) {
    errors.nickname = "Nickname is required.";
  }

  return errors;
}
