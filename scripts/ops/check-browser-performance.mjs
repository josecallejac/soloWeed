import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { chromium, devices } from "@playwright/test";
import { assertSafeE2eEnvironment, verifyE2eDatabase } from "../lib/e2e-database.ts";
import { percentile, validateProbePath, validateRelativePath, validateSamples } from "./check-public-performance.mjs";

/**
 * @param {Record<string, string | undefined>} [env]
 * @returns {string}
 */
export function assertSafeBrowserPerfEnvironment(env = process.env) {
  const perfUrl = env.PERF_URL;
  if (typeof perfUrl !== "string" || perfUrl.trim().length === 0) {
    throw new Error("PERF_URL explícito requerido (ej. http://127.0.0.1:3000). Prohibido fallback a producción.");
  }
  const raw = perfUrl.trim();
  if (/[\u0000-\u001F\u007F]/.test(raw) || /\s/.test(raw) || raw.includes("\\")) {
    throw new Error("PERF_URL rechazada: formato inválido o contiene caracteres no permitidos.");
  }
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("PERF_URL rechazada: formato de URL malformado.");
  }
  if (!["127.0.0.1", "localhost"].includes(parsed.hostname)) {
    throw new Error("PERF_URL rechazada: solo se admite loopback QA (127.0.0.1 o localhost).");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("PERF_URL rechazada: solo se admite protocolo http: o https:.");
  }
  if (parsed.username !== "" || parsed.password !== "") {
    throw new Error("PERF_URL rechazada: no se admiten credenciales en la URL.");
  }
  if (parsed.search !== "" || parsed.hash !== "") {
    throw new Error("PERF_URL rechazada: debe ser un origen raíz sin query ni fragmento.");
  }
  if (parsed.pathname !== "" && parsed.pathname !== "/") {
    throw new Error("PERF_URL rechazada: debe ser un origen raíz sin path.");
  }
  return parsed.origin;
}

export function validateBrowserTarget(target) {
  if (!target || typeof target !== "object") {
    throw new Error("Browser target inválido: se esperaba un objeto");
  }
  if (typeof target.name !== "string" || target.name.trim().length === 0) {
    throw new Error("Browser target inválido: 'name' debe ser un string no vacío");
  }
  // Enforce probe path rules (reject raw controls, traversal, backslashes, outside allowlist)
  const validPath = validateProbePath(target.path);

  // Prohibit administrative, write, or mutation endpoints
  const forbiddenPrefixes = ["/ir", "/interno", "/precios", "/api"];
  for (const prefix of forbiddenPrefixes) {
    if (validPath === prefix || validPath.startsWith(`${prefix}/`)) {
      throw new Error(`Ruta prohibida para medición de rendimiento en navegador: ${validPath}`);
    }
  }

  return {
    name: target.name.trim(),
    path: validPath,
  };
}

export function buildBrowserTargets(env = process.env) {
  const targets = [{ name: "home", path: "/" }];

  if (env.PERF_PRODUCT_PATH) {
    targets.push({
      name: "product",
      path: validateRelativePath(env.PERF_PRODUCT_PATH, "/productos/"),
    });
  }

  if (env.PERF_CATEGORY_PATH) {
    targets.push({
      name: "category",
      path: validateRelativePath(env.PERF_CATEGORY_PATH, "/categorias/"),
    });
  }

  if (env.PERF_BRAND_PATH) {
    targets.push({
      name: "brand",
      path: validateRelativePath(env.PERF_BRAND_PATH, "/marcas/"),
    });
  }

  return targets.map(validateBrowserTarget);
}

export function parseBrowserPerformanceConfig(options = {}) {
  const env = options.env || process.env;

  const rawBaseUrl = options.baseUrl !== undefined ? options.baseUrl : env.PERF_URL;
  const baseUrl = assertSafeBrowserPerfEnvironment({ ...env, PERF_URL: rawBaseUrl });

  let targets;
  if (options.targets !== undefined) {
    if (!Array.isArray(options.targets) || options.targets.length === 0) {
      throw new Error("Targets inválidos: se requiere un array no vacío de objetivos a medir en navegador");
    }
    targets = options.targets.map(validateBrowserTarget);
  } else {
    targets = buildBrowserTargets(env);
  }

  const samples = validateSamples(options.samples !== undefined ? options.samples : env.PERF_SAMPLES);
  const jsonFile = options.jsonFile !== undefined ? options.jsonFile : env.BROWSER_PERF_JSON_FILE || env.PERF_JSON_FILE;

  return { baseUrl, targets, samples, jsonFile };
}

export async function runBrowserPerformanceCheck(options = {}) {
  // 1. Pure configuration validation FIRST (no DB calls, no browser launch if invalid)
  const config = parseBrowserPerformanceConfig(options);
  const { baseUrl, targets, samples, jsonFile } = config;

  const env = options.env || process.env;

  // 2. Enforce QA environment and database boundary before starting browser
  assertSafeE2eEnvironment(env);
  await verifyE2eDatabase(env);

  const allowedOrigin = new URL(baseUrl).origin;
  const forbiddenPrefixes = ["/ir", "/interno", "/precios", "/api"];

  console.log(`Iniciando chequeo de rendimiento móvil en navegador: ${baseUrl}`);
  console.log(`Dispositivo emulado: Google Pixel 7 (mobile Chromium) | ${samples} muestras por ruta`);

  const browser = await chromium.launch({ headless: true });
  const results = [];

  try {
    for (const target of targets) {
      const fullUrl = `${baseUrl}${target.path}`;
      const sampleRuns = [];

      for (let i = 0; i < samples; i += 1) {
        const context = await browser.newContext({
          ...devices["Pixel 7"],
          serviceWorkers: "block",
          javaScriptEnabled: true,
        });

        // Strict boundary: abort network requests outside the exact allowed origin or targeting forbidden routes
        await context.route("**/*", (route) => {
          try {
            const reqUrl = new URL(route.request().url());
            if (reqUrl.origin !== allowedOrigin) {
              route.abort("blockedbyclient");
              return;
            }
            const pathname = reqUrl.pathname;
            if (forbiddenPrefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
              route.abort("blockedbyclient");
              return;
            }
            route.continue();
          } catch {
            route.abort("blockedbyclient");
          }
        });

        const page = await context.newPage();

        // Register PerformanceObserver for LCP before navigation starts
        await page.addInitScript(() => {
          window.__lcpValue = null;
          if (
            "PerformanceObserver" in window &&
            PerformanceObserver.supportedEntryTypes &&
            PerformanceObserver.supportedEntryTypes.includes("largest-contentful-paint")
          ) {
            try {
              const observer = new PerformanceObserver((entryList) => {
                const entries = entryList.getEntries();
                if (entries.length > 0) {
                  const lastEntry = entries[entries.length - 1];
                  window.__lcpValue = Math.round(lastEntry.startTime);
                }
              });
              observer.observe({ type: "largest-contentful-paint", buffered: true });
            } catch {
              // observer unsupported
            }
          }
        });

        try {
          const navStart = performance.now();
          const response = await page.goto(fullUrl, { waitUntil: "load", timeout: 30000 });
          if (!response || response.status() !== 200) {
            throw new Error(`Navegación falló: estado HTTP ${response ? response.status() : "nulo"} (se requiere 200)`);
          }

          const contentType = response.headers()["content-type"] || "";
          if (!contentType.includes("text/html")) {
            throw new Error(`Navegación falló: content-type ${contentType} no es HTML`);
          }

          const finalUrl = page.url();
          const finalParsed = new URL(finalUrl);
          if (finalParsed.origin !== allowedOrigin) {
            throw new Error(`Redirección prohibida fuera del origen autorizado: ${finalUrl}`);
          }
          if (forbiddenPrefixes.some((p) => finalParsed.pathname === p || finalParsed.pathname.startsWith(`${p}/`))) {
            throw new Error(`Redirección prohibida a ruta restringida: ${finalUrl}`);
          }

          // Await fonts.ready
          await page.evaluate(() => (document.fonts ? document.fonts.ready : Promise.resolve()));

          // Fixed 1500ms observation window for layout and paints to settle
          await page.waitForTimeout(1500);
          const totalDurationMs = Math.round(performance.now() - navStart);

          const metrics = await page.evaluate(() => {
            const nav = performance.getEntriesByType("navigation")[0];
            const paintEntries = performance.getEntriesByType("paint");
            const fcp = paintEntries.find((p) => p.name === "first-contentful-paint");

            return {
              ttfbMs: nav ? Math.round(nav.responseStart - nav.requestStart) : null,
              domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd - nav.startTime) : null,
              loadEventMs: nav ? Math.round(nav.loadEventEnd - nav.startTime) : null,
              fcpMs: fcp ? Math.round(fcp.startTime) : null,
              lcpMs: typeof window.__lcpValue === "number" ? window.__lcpValue : null,
              transferBytes: nav ? nav.transferSize : null,
            };
          });

          sampleRuns.push({
            sampleIndex: i + 1,
            totalDurationMs,
            ...metrics,
          });
        } finally {
          await context.close();
        }
      }

      const getMedian = (getter) => {
        const values = sampleRuns.map(getter).filter((v) => typeof v === "number");
        return values.length > 0 ? percentile(values, 50) : null;
      };

      const summary = {
        name: target.name,
        path: target.path,
        samplesCount: sampleRuns.length,
        p50: {
          ttfbMs: getMedian((s) => s.ttfbMs),
          fcpMs: getMedian((s) => s.fcpMs),
          lcpMs: getMedian((s) => s.lcpMs),
          domContentLoadedMs: getMedian((s) => s.domContentLoadedMs),
          loadEventMs: getMedian((s) => s.loadEventMs),
          transferBytes: getMedian((s) => s.transferBytes),
        },
        samples: sampleRuns,
      };

      results.push(summary);
      console.log(
        `[${target.name}] ${target.path} -> TTFB p50: ${summary.p50.ttfbMs}ms | FCP p50: ${summary.p50.fcpMs}ms | LCP p50: ${summary.p50.lcpMs ?? "N/A"}ms | Load p50: ${summary.p50.loadEventMs}ms`,
      );
    }
  } finally {
    await browser.close();
  }

  const finalReport = {
    timestamp: new Date().toISOString(),
    environment: {
      type: "synthetic_laboratory",
      baseUrl,
      device: "Google Pixel 7 (Chromium mobile)",
      viewport: devices["Pixel 7"].viewport,
      userAgent: devices["Pixel 7"].userAgent,
      network: "isolated loopback (strict same-origin, external traffic blocked)",
      clientCache: "freshContextPerSample",
      serverCache: "unreset",
      observationWindowMs: 1500,
      cpuThrottle: "none",
      networkThrottle: "none",
    },
    limitations: {
      inp: null,
      inpReason:
        "INP no aplica porque este harness sintético de laboratorio no realiza interacciones de usuario continuas; no equivale a que INP sea universalmente imposible en laboratorio.",
      cls: null,
      clsReason: "CLS omitido en laboratorio sintético al carecer de una sesión de navegación de usuario completa.",
      webVitalsDisclaimer:
        "Métricas de laboratorio sintético recolectadas vía Navigation & Paint Timing API bajo emulación Pixel 7; no constituyen percentiles de campo reales ni datos CrUX.",
    },
    results,
  };

  if (jsonFile) {
    try {
      writeFileSync(jsonFile, JSON.stringify(finalReport, null, 2), "utf8");
      console.log(`Línea base móvil guardada en: ${jsonFile}`);
    } catch (err) {
      console.error(`Error guardando reporte JSON en ${jsonFile}:`, err);
      throw new Error(`Fallo crítico: no se pudo escribir el archivo JSON ${jsonFile}: ${err.message}`);
    }
  }

  return finalReport;
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  (async () => {
    try {
      await runBrowserPerformanceCheck();
    } catch (error) {
      console.error("Error en browser performance check:", error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    }
  })();
}
