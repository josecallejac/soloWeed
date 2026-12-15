import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ACCOUNT_MAX_ATTEMPTS,
  cleanupExpiredRateLimits,
  hashRateLimitKey,
  IP_MAX_ATTEMPTS,
  reserveLoginAttempt,
  reserveScopeAttempt,
  type RateLimitDb,
} from "../src/lib/login-rate-limit";
import { normalizeIp, resolveClientIp, UNKNOWN_CLIENT_IP } from "../src/lib/login-client-ip";

describe("Login Client IP Resolver and IPv6 Canonicalization", () => {
  it("defaults to unknown when AUTH_TRUSTED_IP_HEADER is unset or none", () => {
    const headers = {
      get: (name: string) => {
        if (name === "x-forwarded-for") return "203.0.113.195";
        if (name === "x-real-ip") return "198.51.100.1";
        return null;
      },
    };

    assert.equal(resolveClientIp(headers, undefined), UNKNOWN_CLIENT_IP);
    assert.equal(resolveClientIp(headers, "none"), UNKNOWN_CLIENT_IP);
    assert.equal(resolveClientIp(headers, "invalid-header"), UNKNOWN_CLIENT_IP);
  });

  it("always ignores X-Forwarded-For even if configured as trusted", () => {
    const headers = {
      get: (name: string) => (name === "x-forwarded-for" ? "203.0.113.195" : null),
    };
    assert.equal(resolveClientIp(headers, "x-forwarded-for"), UNKNOWN_CLIENT_IP);
  });

  it("extracts and validates a single literal IP from configured header", () => {
    const headersRealIp = {
      get: (name: string) => (name === "x-real-ip" ? "198.51.100.42" : null),
    };
    assert.equal(resolveClientIp(headersRealIp, "x-real-ip"), "198.51.100.42");

    const headersCf = {
      get: (name: string) => (name === "cf-connecting-ip" ? "2001:db8::1" : null),
    };
    assert.equal(resolveClientIp(headersCf, "cf-connecting-ip"), "2001:db8::1");
  });

  it("rejects IP lists, ports or injected strings and falls back to unknown", () => {
    const badHeaders = [
      "198.51.100.42, 203.0.113.195",
      "198.51.100.42:8080",
      "not-an-ip",
      "198.51.100.42; DROP TABLE User",
      "",
    ];

    for (const val of badHeaders) {
      const headers = { get: () => val };
      assert.equal(resolveClientIp(headers, "x-real-ip"), UNKNOWN_CLIENT_IP);
    }
  });

  it("canonicalizes expanded vs compressed IPv6 addresses into the exact same bucket", () => {
    const expanded = "2001:0db8:0000:0000:0000:0000:0000:0001";
    const compressed = "2001:db8::1";

    const norm1 = normalizeIp(expanded);
    const norm2 = normalizeIp(compressed);

    assert.equal(norm1, "2001:db8::1");
    assert.equal(norm2, "2001:db8::1");
    assert.equal(hashRateLimitKey("ip", norm1), hashRateLimitKey("ip", norm2));
  });

  it("canonicalizes all IPv4-mapped IPv6 representations into the exact same IPv4 bucket", () => {
    const variations = [
      "192.0.2.1",
      "::ffff:192.0.2.1",
      "::ffff:c000:0201",
      "::ffff:c000:201",
      "::FFFF:192.0.2.1",
    ];

    const expected = "192.0.2.1";
    const expectedKey = hashRateLimitKey("ip", expected);

    for (const candidate of variations) {
      const normalized = normalizeIp(candidate);
      assert.equal(normalized, expected, `Candidate ${candidate} must normalize to ${expected}`);
      assert.equal(hashRateLimitKey("ip", normalized), expectedKey);
    }
  });
});

describe("Auth Rate Limit Keys", () => {
  it("generates deterministic SHA-256 keys without exposing raw identifiers", () => {
    const key1 = hashRateLimitKey("account", "Admin@Example.COM");
    const key2 = hashRateLimitKey("account", "admin@example.com ");
    assert.equal(key1, key2);
    assert.equal(key1.length, 64);
    assert.match(key1, /^[0-9a-f]{64}$/);
    assert.ok(!key1.includes("admin"));

    const ipKey = hashRateLimitKey("ip", "192.168.1.1");
    assert.notEqual(key1, ipKey);
  });
});

describe("Auth Rate Limit Reservation (Unit with mocks)", () => {
  it("allows requests within quota and rejects when exceeded", async () => {
    let currentAttempts = 0;
    const mockDb: RateLimitDb = {
      async $queryRaw<T>() {
        currentAttempts++;
        return [{ attempts: currentAttempts, expiresAt: new Date(Date.now() + 900_000) }] as unknown as T;
      },
    };

    // First 5 attempts for account should be allowed
    for (let i = 1; i <= ACCOUNT_MAX_ATTEMPTS; i++) {
      const res = await reserveScopeAttempt({
        db: mockDb,
        identifier: "test@example.com",
        maxAttempts: ACCOUNT_MAX_ATTEMPTS,
        scope: "account",
      });
      assert.equal(res.allowed, true);
      assert.equal(res.attempts, i);
    }

    // 6th attempt exceeds quota
    const blockedRes = await reserveScopeAttempt({
      db: mockDb,
      identifier: "test@example.com",
      maxAttempts: ACCOUNT_MAX_ATTEMPTS,
      scope: "account",
    });
    assert.equal(blockedRes.allowed, false);
    assert.equal(blockedRes.attempts, 6);
    assert.equal(blockedRes.reason, "account_limit");
  });

  it("fails closed and emits static sanitized logs without leaking error details", async (t) => {
    const sensitiveError = new Error("SENSITIVE_DB_CREDENTIAL_host=db.internal:5432_user=admin_pwd=secret123");
    const loggedMessages: string[] = [];

    const originalConsoleError = console.error;
    t.after(() => {
      console.error = originalConsoleError;
    });

    console.error = (...args: unknown[]) => {
      loggedMessages.push(args.map(String).join(" "));
    };

    const failingDb: RateLimitDb = {
      async $queryRaw() {
        throw sensitiveError;
      },
    };

    const res = await reserveScopeAttempt({
      db: failingDb,
      identifier: "admin@example.com",
      maxAttempts: 5,
      scope: "account",
    });

    assert.equal(res.allowed, false);
    assert.equal(res.reason, "db_error");

    const fullLog = loggedMessages.join("\n");
    assert.equal(fullLog.includes("SENSITIVE_DB_CREDENTIAL"), false, "Must not leak error details or connection strings");
    assert.equal(fullLog.includes("admin@example.com"), false, "Must not leak email in logs");
    assert.equal(fullLog.includes("secret123"), false, "Must not leak secrets in logs");
  });

  it("stops and blocks at IP level before touching account counter", async () => {
    const queriedScopes: string[] = [];

    const mockDb: RateLimitDb = {
      async $queryRaw<T>(_query: unknown, ...values: unknown[]) {
        const scope = String(values[1]);
        queriedScopes.push(scope);
        if (scope === "ip") {
          return [{ attempts: IP_MAX_ATTEMPTS + 1, expiresAt: new Date(Date.now() + 900_000) }] as unknown as T;
        }
        return [{ attempts: 1, expiresAt: new Date(Date.now() + 900_000) }] as unknown as T;
      },
    };

    const res = await reserveLoginAttempt({
      clientIp: "198.51.100.99",
      db: mockDb,
      email: "victim@example.com",
    });

    assert.equal(res.allowed, false);
    assert.equal(res.reason, "ip_limit");
    assert.deepEqual(queriedScopes, ["ip"]);
  });

  it("cleanupExpiredRateLimits only returns count of deleted rows and handles db errors safely", async () => {
    const mockDb: RateLimitDb = {
      async $queryRaw<T>() {
        return [{ key: "expired_key_1" }, { key: "expired_key_2" }] as unknown as T;
      },
    };

    const count = await cleanupExpiredRateLimits(mockDb, 10);
    assert.equal(count, 2);

    const failingDb: RateLimitDb = {
      async $queryRaw() {
        throw new Error("DB down during cleanup");
      },
    };

    const safeCount = await cleanupExpiredRateLimits(failingDb, 10);
    assert.equal(safeCount, 0);
  });
});
