import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/**
 * Validates that baseUrl is an absolute http(s) origin without credentials, path, query, or hash.
 */
export function validateBaseUrl(urlStr) {
  if (typeof urlStr !== "string" || urlStr.trim().length === 0) {
    throw new Error("Base URL inválida: se requiere string no vacío");
  }
  if (/[\u0000-\u001F\u007F]/.test(urlStr) || /\s/.test(urlStr.trim()) || urlStr.includes("\\")) {
    throw new Error("Base URL inválida: contiene caracteres de control, espacios o barras invertidas");
  }
  let parsed;
  try {
    parsed = new URL(urlStr.trim());
  } catch {
    throw new Error("Base URL inválida: formato de URL malformado");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Base URL inválida: solo se admite protocolo http: o https:");
  }
  if (parsed.username !== "" || parsed.password !== "") {
    throw new Error("Base URL inválida: no se permiten credenciales en la URL");
  }
  if (parsed.search !== "" || parsed.hash !== "") {
    throw new Error("Base URL inválida: debe ser un origen raíz sin query ni fragmento");
  }
  if (parsed.pathname !== "" && parsed.pathname !== "/") {
    throw new Error("Base URL inválida: debe ser un origen raíz sin ruta");
  }
  return parsed.origin;
}

/**
 * Validates that a path belongs strictly to the approved public read-only allowlist:
 * Exact: "/", "/sitemap.xml", "/api/health"
 * Spanish catalog prefixes: "/productos/", "/categorias/", "/marcas/"
 * Strictly rejects: "/ir", "/interno", "/precios", or non-health "/api".
 */
export function validateProbePath(path) {
  if (typeof path !== "string") {
    throw new Error(`Path inválido: se esperaba string, recibido ${typeof path}`);
  }
  if (/[\u0000-\u001F\u007F]/.test(path)) {
    throw new Error("Path inválido: contiene caracteres de control");
  }
  if (path.includes("\\")) {
    throw new Error("Path inválido: intento de escape con barra invertida");
  }
  const trimmed = path.trim();
  if (trimmed.length === 0) {
    throw new Error("Path inválido: string vacío");
  }
  if (/\s/.test(trimmed)) {
    throw new Error("Path inválido: contiene espacios");
  }
  if (trimmed.startsWith("//") || trimmed.includes("://") || trimmed.includes("@")) {
    throw new Error("Path inválido: intento de escape de origen o credenciales");
  }
  if (/%2e/i.test(trimmed)) {
    throw new Error("Path inválido: secuencias codificadas de traversal (%2e) no permitidas");
  }
  if (trimmed.includes("/../") || trimmed.endsWith("/..") || trimmed === "..") {
    throw new Error("Path inválido: path traversal no permitido");
  }

  let normalized;
  try {
    normalized = new URL(trimmed, "http://127.0.0.1");
  } catch {
    throw new Error("Path inválido: no puede parsearse como ruta URL relativa");
  }
  if (normalized.origin !== "http://127.0.0.1") {
    throw new Error("Path inválido: alteró el origen");
  }

  const p = normalized.pathname;
  if (p.includes("/../") || p.endsWith("/..") || p === "..") {
    throw new Error("Path inválido: path traversal no permitido");
  }

  const isExactAllowed = p === "/" || p === "/sitemap.xml" || p === "/api/health";
  const isPrefixAllowed = p.startsWith("/productos/") || p.startsWith("/categorias/") || p.startsWith("/marcas/");

  if (!isExactAllowed && !isPrefixAllowed) {
    throw new Error(
      `Path no permitido para medición HTTP: ${p}. Solo se admiten rutas públicas de solo lectura (/, /sitemap.xml, /api/health, /productos/*, /categorias/*, /marcas/*)`,
    );
  }

  return p + normalized.search;
}

export function validateRelativePath(path, expectedPrefix) {
  if (typeof path !== "string") {
    throw new Error(`Path inválido: se esperaba string, recibido ${typeof path}`);
  }
  if (/[\u0000-\u001F\u007F]/.test(path)) {
    throw new Error("Path inválido: contiene caracteres de control");
  }
  if (path.includes("\\")) {
    throw new Error("Path inválido: intento de escape con barra invertida");
  }
  const trimmed = path.trim();
  if (trimmed.length === 0) {
    throw new Error("Path inválido: string vacío");
  }
  if (/\s/.test(trimmed)) {
    throw new Error("Path inválido: contiene espacios");
  }
  if (trimmed.startsWith("//") || trimmed.includes("://") || trimmed.includes("@")) {
    throw new Error("Path inválido: intento de escape de origen o credenciales");
  }
  if (/%2e/i.test(trimmed)) {
    throw new Error("Path inválido: secuencias codificadas de traversal (%2e) no permitidas");
  }
  if (!trimmed.startsWith(expectedPrefix)) {
    throw new Error(`Path inválido: debe iniciar con ${expectedPrefix}`);
  }
  if (trimmed.includes("/../") || trimmed.endsWith("/..") || trimmed === "..") {
    throw new Error("Path inválido: path traversal no permitido");
  }

  let normalized;
  try {
    normalized = new URL(trimmed, "http://127.0.0.1");
  } catch {
    throw new Error("Path inválido: no puede parsearse como ruta URL relativa");
  }
  if (normalized.origin !== "http://127.0.0.1") {
    throw new Error("Path inválido: alteró el origen");
  }
  if (!normalized.pathname.startsWith(expectedPrefix)) {
    throw new Error(`Path inválido: tras normalización debe iniciar con ${expectedPrefix}`);
  }
  if (normalized.pathname.includes("/../") || normalized.pathname.endsWith("/..") || normalized.pathname === "..") {
    throw new Error("Path inválido: path traversal no permitido");
  }

  return validateProbePath(normalized.pathname + normalized.search);
}

export function validateProbeTarget(target) {
  if (!target || typeof target !== "object") {
    throw new Error("Target inválido: se requiere un objeto target");
  }
  if (typeof target.name !== "string" || target.name.trim().length === 0) {
    throw new Error("Target inválido: 'name' debe ser un string no vacío");
  }
  const validPath = validateProbePath(target.path);
  if (typeof target.maxBytes !== "number" || !Number.isFinite(target.maxBytes) || target.maxBytes <= 0) {
    throw new Error(`Target '${target.name}' inválido: 'maxBytes' debe ser un número positivo finito`);
  }
  if (typeof target.maxMs !== "number" || !Number.isFinite(target.maxMs) || target.maxMs <= 0) {
    throw new Error(`Target '${target.name}' inválido: 'maxMs' debe ser un número positivo finito`);
  }
  return {
    name: target.name.trim(),
    path: validPath,
    maxBytes: target.maxBytes,
    maxMs: target.maxMs,
  };
}

export function validateSamples(raw) {
  if (raw === undefined || raw === null || raw === "") return 3;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 10) {
    throw new Error(`PERF_SAMPLES inválido: debe ser un número entero entre 1 y 10 (recibido: ${raw})`);
  }
  return n;
}

export function validateTimeoutMs(raw) {
  if (raw === undefined || raw === null || raw === "") return 15000;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1000 || n > 30000) {
    throw new Error(`PERF_TIMEOUT_MS inválido: debe ser entre 1000 y 30000 ms (recibido: ${raw})`);
  }
  return Math.floor(n);
}

export function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * sorted.length)));
  return sorted[index];
}

export function buildProbes(env = process.env) {
  const probes = [
    { name: "home", path: "/", maxBytes: 300_000, maxMs: 800 },
    { name: "sitemap", path: "/sitemap.xml", maxBytes: 250_000, maxMs: 800 },
    { name: "health", path: "/api/health", maxBytes: 25_000, maxMs: 800 },
  ];

  if (env.PERF_PRODUCT_PATH) {
    const validProductPath = validateRelativePath(env.PERF_PRODUCT_PATH, "/productos/");
    probes.push({ name: "product", path: validProductPath, maxBytes: 350_000, maxMs: 1200 });
  }

  if (env.PERF_CATEGORY_PATH) {
    const validCategoryPath = validateRelativePath(env.PERF_CATEGORY_PATH, "/categorias/");
    probes.push({ name: "category", path: validCategoryPath, maxBytes: 350_000, maxMs: 1200 });
  }

  if (env.PERF_BRAND_PATH) {
    const validBrandPath = validateRelativePath(env.PERF_BRAND_PATH, "/marcas/");
    probes.push({ name: "brand", path: validBrandPath, maxBytes: 350_000, maxMs: 1200 });
  }

  return probes;
}

export function parsePublicPerformanceConfig(options = {}) {
  const env = options.env || process.env;

  const rawBaseUrl =
    options.baseUrl !== undefined ? options.baseUrl : env.PERF_URL || env.NEXT_PUBLIC_SITE_URL || "https://soloweed.store";
  const baseUrl = validateBaseUrl(rawBaseUrl);

  const samples = validateSamples(options.samples !== undefined ? options.samples : env.PERF_SAMPLES);
  const timeoutMs = validateTimeoutMs(options.timeoutMs !== undefined ? options.timeoutMs : env.PERF_TIMEOUT_MS);
  const strict = Boolean(options.strict ?? (process.argv.includes("--strict") || env.STRICT_PERFORMANCE === "1"));
  const jsonFile = options.jsonFile !== undefined ? options.jsonFile : env.PERF_JSON_FILE;

  let probes;
  if (options.probes !== undefined) {
    if (!Array.isArray(options.probes) || options.probes.length === 0) {
      throw new Error("Probes inválidos: se requiere un array no vacío de rutas a medir");
    }
    probes = options.probes.map((p) => validateProbeTarget(p));
  } else {
    probes = buildProbes(env).map((p) => validateProbeTarget(p));
  }

  return { baseUrl, samples, timeoutMs, strict, jsonFile, probes };
}

export async function probeTarget(baseUrl, target, options = {}) {
  const validBaseUrl = validateBaseUrl(baseUrl);
  const validTarget = validateProbeTarget(target);
  const samples = validateSamples(options.samples);
  const timeoutMs = validateTimeoutMs(options.timeoutMs);

  const sampleRecords = [];

  for (let index = 0; index < samples; index += 1) {
    const started = performance.now();
    try {
      const response = await fetch(`${validBaseUrl}${validTarget.path}`, {
        cache: "no-store",
        redirect: "error", // Prohibit automatic redirect following: targets must be canonical
        headers: { "User-Agent": "SoloWeed-performance-check/2.0" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      const body = await response.arrayBuffer();
      const durationMs = Math.round(performance.now() - started);
      const bytes = body.byteLength;
      const status = response.status;
      const contentType = response.headers.get("content-type") || "";

      const samplePassed =
        status >= 200 && status < 400 && bytes <= validTarget.maxBytes && durationMs <= validTarget.maxMs;
      sampleRecords.push({
        sampleIndex: index + 1,
        status,
        bytes,
        durationMs,
        contentType,
        passed: samplePassed,
      });
    } catch (error) {
      const durationMs = Math.round(performance.now() - started);
      sampleRecords.push({
        sampleIndex: index + 1,
        status: 0,
        bytes: 0,
        durationMs,
        contentType: "",
        error: error instanceof Error ? error.message : String(error),
        passed: false,
      });
    }
  }

  const durations = sampleRecords.map((s) => s.durationMs);
  const p50 = percentile(durations, 50);
  const p95 = percentile(durations, 95);

  // An error in ANY sample counts as a failure for that target
  const allSamplesPassed = sampleRecords.every((s) => s.passed);
  const lastSample = sampleRecords[sampleRecords.length - 1];

  return {
    name: validTarget.name,
    path: validTarget.path,
    passed: allSamplesPassed,
    p50Ms: p50,
    p95Ms: p95,
    maxBytesAllowed: validTarget.maxBytes,
    maxMsAllowed: validTarget.maxMs,
    lastStatus: lastSample.status,
    lastBytes: lastSample.bytes,
    contentType: lastSample.contentType,
    samples: sampleRecords,
  };
}

export async function runPublicPerformanceCheck(options = {}) {
  // Pure pre-flight validation: validates everything BEFORE any network request or file I/O
  const config = parsePublicPerformanceConfig(options);
  const { baseUrl, samples, timeoutMs, strict, jsonFile, probes } = config;

  console.log(`Performance check: ${baseUrl} (${samples} muestras por ruta, timeout ${timeoutMs}ms)`);
  const results = [];

  for (const target of probes) {
    const result = await probeTarget(baseUrl, target, { samples, timeoutMs });
    results.push(result);
    console.log(
      `${result.name} (${result.path}): HTTP ${result.lastStatus}, ${result.lastBytes} bytes, p50 ${result.p50Ms}ms, p95 ${result.p95Ms}ms -> ${result.passed ? "OK" : "FUERA"}`,
    );
    if (result.contentType) {
      console.log(`  content-type: ${result.contentType}`);
    }
    if (!result.passed) {
      const failedSamples = result.samples.filter((s) => !s.passed);
      for (const f of failedSamples) {
        if (f.error) {
          console.log(`  muestra #${f.sampleIndex} falló: ${f.error}`);
        } else {
          console.log(`  muestra #${f.sampleIndex} fuera de umbral: status ${f.status}, ${f.bytes}B, ${f.durationMs}ms`);
        }
      }
    }
  }

  const allPassed = results.every((r) => r.passed);

  if (jsonFile) {
    const report = {
      timestamp: new Date().toISOString(),
      baseUrl,
      samplesPerProbe: samples,
      strict,
      allPassed,
      results,
    };
    try {
      writeFileSync(jsonFile, JSON.stringify(report, null, 2), "utf8");
      console.log(`Reporte JSON guardado en: ${jsonFile}`);
    } catch (writeErr) {
      console.error(`Error guardando reporte JSON en ${jsonFile}:`, writeErr);
      throw new Error(`Fallo crítico: no se pudo escribir el archivo JSON ${jsonFile}: ${writeErr.message}`);
    }
  }

  return {
    baseUrl,
    passed: allPassed,
    results,
  };
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  (async () => {
    try {
      const outcome = await runPublicPerformanceCheck();
      const strict = process.argv.includes("--strict") || process.env.STRICT_PERFORMANCE === "1";
      if (strict && !outcome.passed) {
        process.exitCode = 1;
      }
    } catch (err) {
      console.error("Error en performance check:", err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  })();
}
