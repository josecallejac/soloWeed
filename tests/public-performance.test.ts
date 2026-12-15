import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createServer, type Server } from "node:http";
import { readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  buildProbes,
  percentile,
  probeTarget,
  runPublicPerformanceCheck,
  validateBaseUrl,
  validateProbePath,
  validateProbeTarget,
  validateRelativePath,
  validateSamples,
  validateTimeoutMs,
} from "../scripts/ops/check-public-performance.mjs";
import {
  assertSafeBrowserPerfEnvironment,
  parseBrowserPerformanceConfig,
  validateBrowserTarget,
} from "../scripts/ops/check-browser-performance.mjs";

describe("validateBaseUrl", () => {
  it("accepts valid root origins without paths, queries, or credentials", () => {
    assert.equal(validateBaseUrl("http://localhost:3000"), "http://localhost:3000");
    assert.equal(validateBaseUrl("http://127.0.0.1:8080/"), "http://127.0.0.1:8080");
    assert.equal(validateBaseUrl("https://soloweed.store"), "https://soloweed.store");
  });

  it("rejects non-root URLs with paths, queries, or hashes", () => {
    assert.throws(() => validateBaseUrl("http://localhost:3000/subpath"), /sin ruta/i);
    assert.throws(() => validateBaseUrl("http://localhost:3000/?query=1"), /sin query/i);
    assert.throws(() => validateBaseUrl("http://localhost:3000/#fragment"), /sin query ni fragmento/i);
  });

  it("rejects URLs with embedded credentials or non-http(s) schemes", () => {
    assert.throws(() => validateBaseUrl("http://admin:secret@localhost:3000"), /no se permiten credenciales/i);
    assert.throws(() => validateBaseUrl("ftp://localhost:3000"), /solo se admite protocolo http/i);
    assert.throws(() => validateBaseUrl("javascript:alert(1)"), /solo se admite protocolo http/i);
  });

  it("rejects control characters, newlines, spaces and backslashes", () => {
    assert.throws(() => validateBaseUrl("http://localhost:3000\n"), /contiene caracteres de control/i);
    assert.throws(() => validateBaseUrl("http://localhost:3000\\evil"), /contiene caracteres de control/i);
    assert.throws(() => validateBaseUrl(""), /se requiere string no vacío/i);
  });
});

describe("validateProbePath", () => {
  it("accepts allowed read-only root and catalog routes", () => {
    assert.equal(validateProbePath("/"), "/");
    assert.equal(validateProbePath("/sitemap.xml"), "/sitemap.xml");
    assert.equal(validateProbePath("/api/health"), "/api/health");
    assert.equal(validateProbePath("/productos/raw/classic"), "/productos/raw/classic");
    assert.equal(validateProbePath("/categorias/papelillos"), "/categorias/papelillos");
    assert.equal(validateProbePath("/marcas/calvo-glass"), "/marcas/calvo-glass");
    assert.equal(validateProbePath("/productos/raw/classic?page=1"), "/productos/raw/classic?page=1");
  });

  it("strictly rejects non-allowlisted routes (/ir, /interno, /precios, arbitrary /api)", () => {
    assert.throws(() => validateProbePath("/ir/1"), /rutas públicas de solo lectura/i);
    assert.throws(() => validateProbePath("/interno"), /rutas públicas de solo lectura/i);
    assert.throws(() => validateProbePath("/precios/friendlygrow-preview"), /rutas públicas de solo lectura/i);
    assert.throws(() => validateProbePath("/api/alertas/push"), /rutas públicas de solo lectura/i);
    assert.throws(() => validateProbePath("/admin"), /rutas públicas de solo lectura/i);
  });

  it("rejects path traversal attempts including %2e and raw /../", () => {
    assert.throws(() => validateProbePath("/productos/../secret"), /path traversal/i);
    assert.throws(() => validateProbePath("/productos/%2e%2e/ir/1"), /secuencias codificadas/i);
    assert.throws(() => validateProbePath("/productos/%2E%2E/api/alertas/push"), /secuencias codificadas/i);
  });

  it("rejects protocol-relative, backslashes, control characters and empty inputs", () => {
    assert.throws(() => validateProbePath("//evil.com/"), /escape de origen/i);
    assert.throws(() => validateProbePath("/productos\\test"), /barra invertida/i);
    assert.throws(() => validateProbePath("/productos/test\n"), /caracteres de control/i);
    assert.throws(() => validateProbePath(""), /string vacío/i);
  });
});

describe("validateProbeTarget", () => {
  it("accepts valid probe target objects", () => {
    const target = validateProbeTarget({
      name: "home",
      path: "/",
      maxBytes: 300000,
      maxMs: 800,
    });
    assert.deepEqual(target, {
      name: "home",
      path: "/",
      maxBytes: 300000,
      maxMs: 800,
    });
  });

  it("rejects target with invalid name, path, maxBytes or maxMs", () => {
    assert.throws(() => validateProbeTarget(null as unknown as object), /se requiere un objeto target/i);
    assert.throws(() => validateProbeTarget({ name: "", path: "/", maxBytes: 100, maxMs: 100 }), /name.*no vacío/i);
    assert.throws(() => validateProbeTarget({ name: "bad", path: "/ir/1", maxBytes: 100, maxMs: 100 }), /rutas públicas/i);
    assert.throws(() => validateProbeTarget({ name: "bad", path: "/", maxBytes: 0, maxMs: 100 }), /maxBytes.*positivo/i);
    assert.throws(() => validateProbeTarget({ name: "bad", path: "/", maxBytes: -5, maxMs: 100 }), /maxBytes.*positivo/i);
    assert.throws(() => validateProbeTarget({ name: "bad", path: "/", maxBytes: 100, maxMs: 0 }), /maxMs.*positivo/i);
    assert.throws(() => validateProbeTarget({ name: "bad", path: "/", maxBytes: 100, maxMs: Infinity }), /maxMs.*positivo/i);
  });
});

describe("validateRelativePath", () => {
  it("accepts valid relative paths matching the expected prefix", () => {
    assert.equal(validateRelativePath("/productos/raw/classic", "/productos/"), "/productos/raw/classic");
    assert.equal(validateRelativePath("/categorias/papelillos", "/categorias/"), "/categorias/papelillos");
    assert.equal(validateRelativePath("/marcas/bong-lab", "/marcas/"), "/marcas/bong-lab");
  });

  it("rejects path traversal attempts including encoded %2e sequences", () => {
    assert.throws(() => validateRelativePath("/productos/../secret", "/productos/"), /path traversal/i);
    assert.throws(() => validateRelativePath("/productos/%2e%2e/ir/1", "/productos/"), /secuencias codificadas/i);
    assert.throws(() => validateRelativePath("/productos/%2E%2E/api/alertas/push", "/productos/"), /secuencias codificadas/i);
    assert.throws(() => validateRelativePath("/productos/a/../../b", "/productos/"), /path traversal/i);
  });

  it("rejects protocol-relative, absolute URLs, backslashes and credentials", () => {
    assert.throws(() => validateRelativePath("//evil.com/productos/test", "/productos/"), /escape de origen/i);
    assert.throws(() => validateRelativePath("https://evil.com/productos/test", "/productos/"), /escape de origen/i);
    assert.throws(() => validateRelativePath("/productos/@evil.com", "/productos/"), /escape de origen/i);
    assert.throws(() => validateRelativePath("/productos\\test", "/productos/"), /barra invertida/i);
  });

  it("rejects control characters, newlines and spaces", () => {
    assert.throws(() => validateRelativePath("/productos/test\n", "/productos/"), /caracteres de control/i);
    assert.throws(() => validateRelativePath("/productos/test\u0000", "/productos/"), /caracteres de control/i);
    assert.throws(() => validateRelativePath("/productos/test path", "/productos/"), /contiene espacios/i);
  });

  it("rejects mismatched prefix or empty inputs", () => {
    assert.throws(() => validateRelativePath("/categorias/bongs", "/productos/"), /debe iniciar con/i);
    assert.throws(() => validateRelativePath("", "/productos/"), /string vacío/i);
    assert.throws(() => validateRelativePath(null as unknown as string, "/productos/"), /se esperaba string/i);
  });
});

describe("validateSamples & validateTimeoutMs", () => {
  it("validates and defaults sample count within 1..10", () => {
    assert.equal(validateSamples(undefined), 3);
    assert.equal(validateSamples("5"), 5);
    assert.equal(validateSamples(1), 1);
    assert.equal(validateSamples(10), 10);
    assert.throws(() => validateSamples(0), /entre 1 y 10/i);
    assert.throws(() => validateSamples(11), /entre 1 y 10/i);
    assert.throws(() => validateSamples("abc"), /entre 1 y 10/i);
  });

  it("validates and defaults timeout within 1000..30000 ms", () => {
    assert.equal(validateTimeoutMs(undefined), 15000);
    assert.equal(validateTimeoutMs("5000"), 5000);
    assert.equal(validateTimeoutMs(1000), 1000);
    assert.equal(validateTimeoutMs(30000), 30000);
    assert.throws(() => validateTimeoutMs(999), /entre 1000 y 30000/i);
    assert.throws(() => validateTimeoutMs(30001), /entre 1000 y 30000/i);
  });
});

describe("assertSafeBrowserPerfEnvironment", () => {
  it("accepts valid explicit loopback URLs without paths or credentials", () => {
    assert.equal(
      assertSafeBrowserPerfEnvironment({ PERF_URL: "http://127.0.0.1:3000" } as unknown as NodeJS.ProcessEnv),
      "http://127.0.0.1:3000",
    );
    assert.equal(
      assertSafeBrowserPerfEnvironment({ PERF_URL: "http://localhost:8080/" } as unknown as NodeJS.ProcessEnv),
      "http://localhost:8080",
    );
  });

  it("rejects missing PERF_URL or non-loopback domains", () => {
    assert.throws(() => assertSafeBrowserPerfEnvironment({} as unknown as NodeJS.ProcessEnv), /PERF_URL explícito requerido/i);
    assert.throws(
      () => assertSafeBrowserPerfEnvironment({ PERF_URL: "https://soloweed.store" } as unknown as NodeJS.ProcessEnv),
      /solo se admite loopback/i,
    );
    assert.throws(
      () => assertSafeBrowserPerfEnvironment({ PERF_URL: "http://example.com:3000" } as unknown as NodeJS.ProcessEnv),
      /solo se admite loopback/i,
    );
  });

  it("rejects paths, queries, and credentials on PERF_URL", () => {
    assert.throws(
      () => assertSafeBrowserPerfEnvironment({ PERF_URL: "http://127.0.0.1:3000/sub" } as unknown as NodeJS.ProcessEnv),
      /sin path/i,
    );
    assert.throws(
      () => assertSafeBrowserPerfEnvironment({ PERF_URL: "http://127.0.0.1:3000?q=1" } as unknown as NodeJS.ProcessEnv),
      /sin query/i,
    );
    assert.throws(
      () => assertSafeBrowserPerfEnvironment({ PERF_URL: "http://user:pass@127.0.0.1:3000" } as unknown as NodeJS.ProcessEnv),
      /no se admiten credenciales/i,
    );
  });
});

describe("parseBrowserPerformanceConfig & validateBrowserTarget", () => {
  it("parses valid configuration with default targets", () => {
    const config = parseBrowserPerformanceConfig({
      baseUrl: "http://127.0.0.1:3000",
      samples: 2,
    });
    assert.equal(config.baseUrl, "http://127.0.0.1:3000");
    assert.equal(config.samples, 2);
    assert.equal(config.targets.length, 1);
    assert.equal(config.targets[0].name, "home");
  });

  it("validates and accepts custom targets within allowed routes", () => {
    const config = parseBrowserPerformanceConfig({
      baseUrl: "http://localhost:3000",
      targets: [
        { name: "home", path: "/" },
        { name: "product", path: "/productos/raw/classic" },
      ],
    });
    assert.equal(config.targets.length, 2);
    assert.equal(config.targets[1].path, "/productos/raw/classic");
  });

  it("rejects empty targets array without fallback", () => {
    assert.throws(
      () => parseBrowserPerformanceConfig({ baseUrl: "http://127.0.0.1:3000", targets: [] }),
      /se requiere un array no vacío/i,
    );
  });

  it("rejects targets targeting forbidden endpoints (/ir, /interno, /precios, /api)", () => {
    assert.throws(
      () =>
        parseBrowserPerformanceConfig({
          baseUrl: "http://127.0.0.1:3000",
          targets: [{ name: "outbound", path: "/ir/123" }],
        }),
      /rutas públicas de solo lectura/i,
    );
  });

  it("rejects invalid browser target objects", () => {
    assert.throws(() => validateBrowserTarget(null as unknown as object), /se esperaba un objeto/i);
    assert.throws(() => validateBrowserTarget({ name: "", path: "/" }), /name.*no vacío/i);
    assert.throws(() => validateBrowserTarget({ name: "bad", path: "/ir" }), /rutas públicas/i);
  });
});

describe("percentile", () => {
  it("calculates p50 and p95 accurately", () => {
    const values = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    assert.equal(percentile(values, 50), 60);
    assert.equal(percentile(values, 95), 100);
  });

  it("handles empty arrays", () => {
    assert.equal(percentile([], 50), 0);
  });
});

describe("buildProbes", () => {
  it("returns base 3 probes when no custom paths are provided", () => {
    const probes = buildProbes({} as unknown as NodeJS.ProcessEnv);
    assert.equal(probes.length, 3);
    assert.deepEqual(probes.map((p) => p.name), ["home", "sitemap", "health"]);
  });

  it("adds optional product, category, and brand probes when configured with valid paths", () => {
    const probes = buildProbes({
      PERF_PRODUCT_PATH: "/productos/raw/classic",
      PERF_CATEGORY_PATH: "/categorias/bongs",
      PERF_BRAND_PATH: "/marcas/calvo-glass",
    } as unknown as NodeJS.ProcessEnv);
    assert.equal(probes.length, 6);
    assert.equal(probes[3].name, "product");
    assert.equal(probes[3].path, "/productos/raw/classic");
    assert.equal(probes[4].name, "category");
    assert.equal(probes[5].name, "brand");
  });
});

describe("Public Performance HTTP Probe with Mock Server", () => {
  let server1: Server;
  let server2: Server;
  let baseUrl1: string;
  let baseUrl2: string;
  let server2RequestCount = 0;
  let requestCounts: Record<string, number> = {};

  before((_, done) => {
    requestCounts = {};
    server2RequestCount = 0;

    // Server 2 (secondary destination to test redirect blocking)
    server2 = createServer((_, res) => {
      server2RequestCount += 1;
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("Secondary Server Response");
    });

    server2.listen(0, "127.0.0.1", () => {
      const addr2 = server2.address();
      if (addr2 && typeof addr2 === "object") {
        baseUrl2 = `http://127.0.0.1:${addr2.port}`;
      }

      // Server 1 (primary probe server)
      server1 = createServer((req, res) => {
        const url = req.url || "/";
        requestCounts[url] = (requestCounts[url] || 0) + 1;

        if (url === "/") {
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          res.end("<html><body>SoloWeed Home Mock</body></html>");
        } else if (url === "/sitemap.xml") {
          res.writeHead(200, { "Content-Type": "application/xml" });
          res.end("<urlset><url><loc>https://soloweed.store/</loc></url></urlset>");
        } else if (url === "/api/health") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ status: "healthy", database: "ok" }));
        } else if (url === "/productos/raw/classic") {
          res.writeHead(200, { "Content-Type": "text/html" });
          res.end("<html><body>Product Details Mock</body></html>");
        } else if (url === "/productos/redirect-test") {
          // Attempt redirect to server 2
          res.writeHead(302, { Location: `${baseUrl2}/redirected` });
          res.end();
        } else if (url === "/productos/flaky") {
          if (requestCounts[url] === 2) {
            res.writeHead(500, { "Content-Type": "text/plain" });
            res.end("Internal Server Error");
          } else {
            res.writeHead(200, { "Content-Type": "text/plain" });
            res.end("OK");
          }
        } else if (url === "/productos/oversized") {
          res.writeHead(200, { "Content-Type": "text/plain" });
          res.end("X".repeat(5000));
        } else {
          res.writeHead(404, { "Content-Type": "text/plain" });
          res.end("Not Found");
        }
      });

      server1.listen(0, "127.0.0.1", () => {
        const addr1 = server1.address();
        if (addr1 && typeof addr1 === "object") {
          baseUrl1 = `http://127.0.0.1:${addr1.port}`;
        }
        done();
      });
    });
  });

  after((_, done) => {
    server1.close(() => {
      server2.close(done);
    });
  });

  it("passes probeTarget when all samples are within status, size, and time limits", async () => {
    const result = await probeTarget(baseUrl1, { name: "home", path: "/", maxBytes: 10000, maxMs: 2000 }, { samples: 3 });
    assert.equal(result.passed, true);
    assert.equal(result.samples.length, 3);
    assert.equal(result.samples.every((s) => s.status === 200), true);
  });

  it("prohibits redirects (redirect: error) and confirms secondary destination never receives requests", async () => {
    const result = await probeTarget(
      baseUrl1,
      { name: "redirect-probe", path: "/productos/redirect-test", maxBytes: 10000, maxMs: 2000 },
      { samples: 2 },
    );
    assert.equal(result.passed, false);
    assert.ok(result.samples.every((s) => !s.passed));
    assert.equal(server2RequestCount, 0);
  });

  it("fails probeTarget if any sample returns a non-2xx status", async () => {
    const result = await probeTarget(baseUrl1, { name: "flaky", path: "/productos/flaky", maxBytes: 10000, maxMs: 2000 }, { samples: 3 });
    assert.equal(result.passed, false);
    assert.ok(result.samples.some((s) => s.status === 500));
  });

  it("fails probeTarget if response byte size exceeds maxBytes limit", async () => {
    const result = await probeTarget(baseUrl1, { name: "oversized", path: "/productos/oversized", maxBytes: 1000, maxMs: 2000 }, { samples: 2 });
    assert.equal(result.passed, false);
    assert.ok(result.samples.some((s) => s.bytes > 1000));
  });

  it("fails immediately before any network request if any probe is invalid (pre-flight validation)", async () => {
    const initialHomeCount = requestCounts["/"] || 0;
    await assert.rejects(
      async () => {
        await runPublicPerformanceCheck({
          baseUrl: baseUrl1,
          samples: 1,
          probes: [
            { name: "good-first", path: "/", maxBytes: 10000, maxMs: 2000 },
            { name: "bad-second", path: "/productos/%2e%2e/ir/1", maxBytes: 10000, maxMs: 2000 },
          ],
        });
      },
      /secuencias codificadas de traversal/i,
    );
    // Request count must NOT have increased for the first probe: 0 requests were sent!
    assert.equal(requestCounts["/"] || 0, initialHomeCount);
  });

  it("rejects probeTarget call immediately before fetch if target is invalid", async () => {
    await assert.rejects(
      async () => {
        await probeTarget(baseUrl1, { name: "bad", path: "/ir/1", maxBytes: 1000, maxMs: 1000 });
      },
      /rutas públicas de solo lectura/i,
    );
  });

  it("runs full check and writes valid JSON report with percentiles", async () => {
    const tempJsonPath = join(tmpdir(), `perf-test-${Date.now()}.json`);
    try {
      const checkResult = await runPublicPerformanceCheck({
        baseUrl: baseUrl1,
        samples: 2,
        timeoutMs: 3000,
        jsonFile: tempJsonPath,
        probes: [
          { name: "home", path: "/", maxBytes: 10000, maxMs: 2000 },
          { name: "product", path: "/productos/raw/classic", maxBytes: 10000, maxMs: 2000 },
        ],
      });

      assert.equal(checkResult.passed, true);
      assert.equal(checkResult.results.length, 2);

      const savedJson = JSON.parse(readFileSync(tempJsonPath, "utf8"));
      assert.equal(savedJson.baseUrl, baseUrl1);
      assert.equal(savedJson.allPassed, true);
      assert.equal(savedJson.results.length, 2);
      assert.equal(savedJson.results[0].name, "home");
      assert.ok(savedJson.results[0].p50Ms >= 0);
      assert.ok(savedJson.results[0].p95Ms >= 0);
    } finally {
      try {
        unlinkSync(tempJsonPath);
      } catch {
        // cleanup ignore
      }
    }
  });

  it("fails when JSON output file cannot be written", async () => {
    const invalidPath = join(tmpdir(), "non_existent_folder_abc123", "sub", "report.json");
    await assert.rejects(
      async () => {
        await runPublicPerformanceCheck({
          baseUrl: baseUrl1,
          samples: 1,
          timeoutMs: 2000,
          jsonFile: invalidPath,
          probes: [{ name: "home", path: "/", maxBytes: 10000, maxMs: 2000 }],
        });
      },
      /no se pudo escribir el archivo JSON/i,
    );
  });
});
