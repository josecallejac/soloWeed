import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateLoopbackHttpUpstream } from "./e2e/helpers/https-qa";

describe("HTTPS QA Loopback Upstream Validation Guard", () => {
  it("accepts valid loopback HTTP URLs on localhost or 127.0.0.1", () => {
    const validCases = [
      "http://localhost:3000",
      "http://localhost:3000/",
      "http://127.0.0.1:3000",
      "http://127.0.0.1:3000/",
      "http://localhost:8080",
      "http://127.0.0.1:54321/",
    ];

    for (const urlStr of validCases) {
      const parsed = validateLoopbackHttpUpstream(urlStr);
      assert.equal(parsed.protocol, "http:");
      assert.ok(parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
      assert.equal(parsed.pathname, "/");
      assert.equal(parsed.search, "");
      assert.equal(parsed.hash, "");
      assert.equal(parsed.username, "");
      assert.equal(parsed.password, "");
    }
  });

  it("rejects non-HTTP protocols", () => {
    const invalidProtocols = [
      "https://localhost:3000",
      "https://127.0.0.1:3000",
      "ws://localhost:3000",
      "ftp://localhost:3000",
      "file:///localhost:3000",
    ];

    for (const urlStr of invalidProtocols) {
      assert.throws(
        () => validateLoopbackHttpUpstream(urlStr),
        /Upstream protocol must be "http:"/,
      );
    }
  });

  it("rejects non-loopback external hosts and broadcast addresses", () => {
    const externalHosts = [
      "http://example.com:3000",
      "http://192.168.1.100:3000",
      "http://10.0.0.1:3000",
      "http://0.0.0.0:3000",
      "http://169.254.169.254:3000",
      "http://attacker.local:3000",
    ];

    for (const urlStr of externalHosts) {
      assert.throws(
        () => validateLoopbackHttpUpstream(urlStr),
        /Upstream hostname must be "localhost" or "127.0.0.1"/,
      );
    }
  });

  it("rejects URLs with credentials", () => {
    assert.throws(
      () => validateLoopbackHttpUpstream("http://user:pass@localhost:3000"),
      /Upstream URL must not contain credentials/,
    );
    assert.throws(
      () => validateLoopbackHttpUpstream("http://admin@127.0.0.1:3000"),
      /Upstream URL must not contain credentials/,
    );
  });

  it("rejects URLs with non-root paths", () => {
    assert.throws(
      () => validateLoopbackHttpUpstream("http://localhost:3000/api"),
      /Upstream URL pathname must be root "\/"/,
    );
    assert.throws(
      () => validateLoopbackHttpUpstream("http://127.0.0.1:3000/interno/login"),
      /Upstream URL pathname must be root "\/"/,
    );
  });

  it("rejects URLs with queries or hashes", () => {
    assert.throws(
      () => validateLoopbackHttpUpstream("http://localhost:3000/?foo=bar"),
      /Upstream URL must not contain search query or hash fragment/,
    );
    assert.throws(
      () => validateLoopbackHttpUpstream("http://127.0.0.1:3000/#target"),
      /Upstream URL must not contain search query or hash fragment/,
    );
  });

  it("rejects malformed or empty inputs", () => {
    assert.throws(
      () => validateLoopbackHttpUpstream(""),
      /Upstream URL must be a non-empty string/,
    );
    assert.throws(
      () => validateLoopbackHttpUpstream("not-a-valid-url"),
      /Invalid upstream URL/,
    );
  });
});
