import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  authenticateUser,
  DUMMY_PASSWORD_HASH,
  LOGIN_GENERIC_ERROR,
  MAX_EMAIL_LENGTH,
  MAX_PASSWORD_LENGTH,
  type LoginUserRow,
} from "../src/lib/login";
import type { RateLimitReservation } from "../src/lib/login-rate-limit";

describe("Login Authentication Orchestration", () => {
  const adminUser: LoginUserRow = {
    id: 42,
    passwordHash: "salt123:storedhash456",
    role: "ADMIN",
  };

  const normalUser: LoginUserRow = {
    id: 10,
    passwordHash: "salt123:storedhash456",
    role: "USER",
  };

  it("rejects oversized or invalid form inputs before touching rate limiter or DB", async () => {
    let rateLimitCalled = false;
    const deps = {
      reserveAttempt: async (): Promise<RateLimitReservation> => {
        rateLimitCalled = true;
        return { allowed: true, attempts: 1 };
      },
    };

    // Oversized email
    const longEmail = "a".repeat(MAX_EMAIL_LENGTH + 1) + "@example.com";
    const res1 = await authenticateUser({
      clientIp: "127.0.0.1",
      deps,
      emailRaw: longEmail,
      passwordRaw: "validpassword",
    });
    assert.equal(res1.success, false);
    assert.equal(res1.error, LOGIN_GENERIC_ERROR);
    assert.equal(rateLimitCalled, false);

    // Oversized password
    const longPassword = "p".repeat(MAX_PASSWORD_LENGTH + 1);
    const res2 = await authenticateUser({
      clientIp: "127.0.0.1",
      deps,
      emailRaw: "admin@example.com",
      passwordRaw: longPassword,
    });
    assert.equal(res2.success, false);
    assert.equal(rateLimitCalled, false);

    // Non-string inputs
    const res3 = await authenticateUser({
      clientIp: "127.0.0.1",
      deps,
      emailRaw: null,
      passwordRaw: undefined,
    });
    assert.equal(res3.success, false);
    assert.equal(rateLimitCalled, false);
  });

  it("never executes password verification or creates a session if rate limit is exhausted", async () => {
    let passwordVerifyCalled = false;
    let sessionCreated = false;

    const deps = {
      reserveAttempt: async (): Promise<RateLimitReservation> => ({
        allowed: false,
        attempts: 6,
        reason: "account_limit" as const,
      }),
      findUserByEmail: async () => adminUser,
      verifyPassword: async () => {
        passwordVerifyCalled = true;
        return true;
      },
      createSession: async () => {
        sessionCreated = true;
      },
    };

    const res = await authenticateUser({
      clientIp: "127.0.0.1",
      deps,
      emailRaw: "admin@example.com",
      passwordRaw: "secret123",
    });

    assert.equal(res.success, false);
    assert.equal(res.error, LOGIN_GENERIC_ERROR);
    assert.equal(passwordVerifyCalled, false, "Scrypt must not be called when quota is exceeded");
    assert.equal(sessionCreated, false);
  });

  it("mitigates timing discrepancies with dummy hash for unknown users without creating a session", async () => {
    let verifiedHash: string | null = null;
    let sessionCreated = false;

    const deps = {
      reserveAttempt: async (): Promise<RateLimitReservation> => ({ allowed: true, attempts: 1 }),
      findUserByEmail: async () => null, // User does not exist
      verifyPassword: async (_pwd: string, hash: string) => {
        verifiedHash = hash;
        return false;
      },
      createSession: async () => {
        sessionCreated = true;
      },
    };

    const res = await authenticateUser({
      clientIp: "127.0.0.1",
      deps,
      emailRaw: "nonexistent@example.com",
      passwordRaw: "guessedPassword",
    });

    assert.equal(res.success, false);
    assert.equal(res.error, LOGIN_GENERIC_ERROR);
    assert.equal(verifiedHash, DUMMY_PASSWORD_HASH, "Must verify against constant dummy hash");
    assert.equal(sessionCreated, false);
  });

  it("rejects non-admin roles even with valid passwords and creates no session", async () => {
    let sessionCreated = false;

    const deps = {
      reserveAttempt: async (): Promise<RateLimitReservation> => ({ allowed: true, attempts: 1 }),
      findUserByEmail: async () => normalUser,
      verifyPassword: async () => true, // Password matches, but role is USER
      createSession: async () => {
        sessionCreated = true;
      },
    };

    const res = await authenticateUser({
      clientIp: "127.0.0.1",
      deps,
      emailRaw: "user@example.com",
      passwordRaw: "userPassword",
    });

    assert.equal(res.success, false);
    assert.equal(res.error, LOGIN_GENERIC_ERROR);
    assert.equal(sessionCreated, false, "Sessions must only be created for ADMIN role");
  });

  it("creates a session and returns success for valid ADMIN credentials", async () => {
    let createdForUserId: number | null = null;

    const deps = {
      reserveAttempt: async (): Promise<RateLimitReservation> => ({ allowed: true, attempts: 1 }),
      findUserByEmail: async () => adminUser,
      verifyPassword: async () => true,
      createSession: async (userId: number) => {
        createdForUserId = userId;
      },
    };

    const res = await authenticateUser({
      clientIp: "127.0.0.1",
      deps,
      emailRaw: "admin@example.com",
      passwordRaw: "correctAdminPassword",
    });

    assert.equal(res.success, true);
    assert.equal(res.userId, 42);
    assert.equal(createdForUserId, 42);
  });

  it("fails closed on database or pipeline exceptions without leaking raw errors or creating session", async (t) => {
    const sensitiveSentinel = "SENSITIVE_LEAK_USER_SECRET_POSTGRES_INTERNAL_ERROR_40489";
    const loggedMessages: string[] = [];

    const originalConsoleError = console.error;
    t.after(() => {
      console.error = originalConsoleError;
    });

    console.error = (...args: unknown[]) => {
      loggedMessages.push(args.map(String).join(" "));
    };

    let sessionCreated = false;
    const deps = {
      reserveAttempt: async () => {
        throw new Error(sensitiveSentinel);
      },
      findUserByEmail: async () => adminUser,
      verifyPassword: async () => true,
      createSession: async () => {
        sessionCreated = true;
      },
    };

    const res = await authenticateUser({
      clientIp: "127.0.0.1",
      deps,
      emailRaw: "admin@example.com",
      passwordRaw: "anyPassword",
    });

    assert.equal(res.success, false);
    assert.equal(res.error, LOGIN_GENERIC_ERROR);
    assert.equal(sessionCreated, false);

    const fullLog = loggedMessages.join("\n");
    assert.equal(fullLog.includes(sensitiveSentinel), false, "Sentinel error must not appear in console logs");
    assert.equal(fullLog.includes("admin@example.com"), false, "User email must not appear in console logs");
  });
});
