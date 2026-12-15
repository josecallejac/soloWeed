import assert from "node:assert/strict";
import { describe, it } from "node:test";
import nextConfig from "../next.config";

type HeaderRule = {
  source: string;
  headers: Array<{ key: string; value: string }>;
};

describe("Cabeceras HTTP de seguridad (next.config.ts)", () => {
  it("aplica CSP mínima obligatoria y cabeceras base en cualquier entorno", async () => {
    const originalEnv = process.env.NODE_ENV;
    (process.env as Record<string, string | undefined>).NODE_ENV = "development";

    try {
      const rules = (await nextConfig.headers?.()) as HeaderRule[];
      const globalRule = rules.find((r) => r.source === "/:path*");
      assert.ok(globalRule, "Debe existir la regla global /:path*");

      const headerMap = new Map(globalRule.headers.map((h) => [h.key, h.value]));

      assert.equal(headerMap.get("X-Content-Type-Options"), "nosniff");
      assert.equal(headerMap.get("X-Frame-Options"), "DENY");
      assert.equal(headerMap.get("Referrer-Policy"), "strict-origin-when-cross-origin");
      assert.equal(headerMap.get("Permissions-Policy"), "camera=(), microphone=(), geolocation=()");

      // CSP aplicada mínima obligatoria
      const csp = headerMap.get("Content-Security-Policy");
      assert.ok(csp, "Debe existir Content-Security-Policy aplicada");
      assert.match(csp, /base-uri 'self'/);
      assert.match(csp, /object-src 'none'/);
      assert.match(csp, /frame-ancestors 'none'/);
      assert.match(csp, /form-action 'self'/);

      // Verificación de no-rotura: NO debe imponer restricciones de script/style en la CSP aplicada
      assert.doesNotMatch(csp, /script-src/, "La CSP aplicada no debe restringir script-src");
      assert.doesNotMatch(csp, /style-src/, "La CSP aplicada no debe restringir style-src");
      assert.doesNotMatch(csp, /default-src/, "La CSP aplicada no debe restringir default-src");

      // En desarrollo no debe haber HSTS ni Report-Only
      assert.equal(headerMap.get("Strict-Transport-Security"), undefined);
      assert.equal(headerMap.get("Content-Security-Policy-Report-Only"), undefined);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = originalEnv;
    }
  });

  it("activa HSTS y CSP Report-Only en producción bajo HTTPS", async () => {
    const originalEnv = process.env.NODE_ENV;
    const originalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;

    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.NEXT_PUBLIC_SITE_URL = "https://soloweed.store";

    try {
      const rules = (await nextConfig.headers?.()) as HeaderRule[];
      const globalRule = rules.find((r) => r.source === "/:path*");
      assert.ok(globalRule);

      const headerMap = new Map(globalRule.headers.map((h) => [h.key, h.value]));

      assert.equal(
        headerMap.get("Strict-Transport-Security"),
        "max-age=31536000; includeSubDomains"
      );

      const reportOnly = headerMap.get("Content-Security-Policy-Report-Only");
      assert.ok(reportOnly, "Debe existir Content-Security-Policy-Report-Only en producción");
      assert.match(reportOnly, /script-src 'self' 'unsafe-inline' 'unsafe-eval' https:/);
      assert.match(reportOnly, /style-src 'self' 'unsafe-inline'/);
      assert.match(reportOnly, /connect-src 'self' https:/);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = originalEnv;
      process.env.NEXT_PUBLIC_SITE_URL = originalSiteUrl;
    }
  });

  it("configura X-Robots-Tag y Cache-Control estricto en rutas privadas y técnicas", async () => {
    const rules = (await nextConfig.headers?.()) as HeaderRule[];

    const privateRoutes = ["/interno/:path*", "/api/:path*", "/ir/:path*", "/precios/:path*"];

    for (const route of privateRoutes) {
      const rule = rules.find((r) => r.source === route);
      assert.ok(rule, `Debe existir regla para ${route}`);

      const headerMap = new Map(rule.headers.map((h) => [h.key, h.value]));
      assert.equal(
        headerMap.get("X-Robots-Tag"),
        "noindex, nofollow",
        `X-Robots-Tag incorrecto en ${route}`
      );
      assert.equal(
        headerMap.get("Cache-Control"),
        "private, no-store",
        `Cache-Control incorrecto en ${route}`
      );
    }
  });

  it("preserva reglas de caché específicas de Service Worker y Web App Manifest", async () => {
    const rules = (await nextConfig.headers?.()) as HeaderRule[];

    const swRule = rules.find((r) => r.source === "/sw.js");
    assert.ok(swRule);
    const swHeaders = new Map(swRule.headers.map((h) => [h.key, h.value]));
    assert.equal(swHeaders.get("Cache-Control"), "no-cache, no-store, must-revalidate");
    assert.equal(swHeaders.get("Service-Worker-Allowed"), "/");

    const manifestRule = rules.find((r) => r.source === "/manifest.webmanifest");
    assert.ok(manifestRule);
    const manifestHeaders = new Map(manifestRule.headers.map((h) => [h.key, h.value]));
    assert.equal(manifestHeaders.get("Cache-Control"), "no-cache, no-store, must-revalidate");
  });

  it("preserva configuración base de Next.js (Prisma, poweredBy y redirecciones)", async () => {
    assert.deepEqual(nextConfig.serverExternalPackages, ["@prisma/client"]);
    assert.equal(nextConfig.poweredByHeader, false);

    const redirects = await nextConfig.redirects?.();
    assert.ok(Array.isArray(redirects));
    assert.ok(redirects.some((r) => r.source.includes("cleaner-vaporizer-250ml")));
    assert.ok(redirects.some((r) => r.source.includes("bateria-galaxy-510")));
  });
});
