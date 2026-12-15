import { expect, test } from "@playwright/test";

test.describe("Seguridad HTTP y Cabeceras en el Wire", () => {
  test("documentos públicos emiten CSP aplicada mínima y permanecen indexables", async ({ page }) => {
    const response = await page.goto("/");
    expect(response).not.toBeNull();
    expect(response!.status()).toBe(200);

    const headers = response!.headers();

    // Verificación de CSP aplicada
    const csp = headers["content-security-policy"] || "";
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'self'");

    // La portada pública no debe emitir noindex
    const xRobots = headers["x-robots-tag"] || "";
    expect(xRobots).not.toContain("noindex");

    // Cabeceras perimetrales base
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
  });

  test("rutas de API, administración interna y precios emiten noindex, nofollow y private, no-store", async ({ request }) => {
    // 1. Endpoint técnico de salud /api/health (status 200 o 503 según frescura de catálogo con seed histórico)
    const healthRes = await request.get("/api/health");
    expect([200, 503]).toContain(healthRes.status());
    const healthBody = (await healthRes.json()) as { database?: string; ok?: boolean; catalog?: string };
    expect(healthBody.database).toBe("ok");
    if (healthRes.status() === 200) {
      expect(healthBody.ok).toBe(true);
    } else {
      expect(healthBody.ok).toBe(false);
    }
    const healthHeaders = healthRes.headers();
    expect(healthHeaders["x-robots-tag"]).toBe("noindex, nofollow");
    expect(healthHeaders["cache-control"]).toContain("no-store");

    // 2. Ruta interna /interno/login
    const loginRes = await request.get("/interno/login");
    expect(loginRes.status()).toBe(200);
    const loginHeaders = loginRes.headers();
    expect(loginHeaders["x-robots-tag"]).toBe("noindex, nofollow");
    expect(loginHeaders["cache-control"]).toContain("no-store");

    // 3. Endpoint /api/suggestions sin query
    const suggestionsRes = await request.get("/api/suggestions");
    expect(suggestionsRes.status()).toBe(200);
    const suggestionsHeaders = suggestionsRes.headers();
    expect(suggestionsHeaders["x-robots-tag"]).toBe("noindex, nofollow");
    expect(suggestionsHeaders["cache-control"]).toContain("no-store");

    // 4. Ruta de inteligencia /precios con token inexistente
    const preciosRes = await request.get("/precios/qa-token-no-existente");
    const preciosHeaders = preciosRes.headers();
    expect(preciosHeaders["x-robots-tag"]).toBe("noindex, nofollow");
    expect(preciosHeaders["cache-control"]).toContain("no-store");
  });

  test("fallbacks de /ir redirigen a home con noindex y no-store sin ejecutar redirects automáticos", async ({ request }) => {
    // maxRedirects: 0 para interceptar la respuesta 302 sin seguir el redirect
    const badIdRes = await request.get("/ir/not-a-valid-id", { maxRedirects: 0 });
    expect(badIdRes.status()).toBe(302);
    expect(badIdRes.headers()["location"]).toMatch(/\/$/);
    expect(badIdRes.headers()["x-robots-tag"]).toBe("noindex, nofollow");
    expect(badIdRes.headers()["cache-control"]).toContain("no-store");

    const zeroIdRes = await request.get("/ir/0", { maxRedirects: 0 });
    expect(zeroIdRes.status()).toBe(302);
    expect(zeroIdRes.headers()["location"]).toMatch(/\/$/);
    expect(zeroIdRes.headers()["x-robots-tag"]).toBe("noindex, nofollow");
    expect(zeroIdRes.headers()["cache-control"]).toContain("no-store");

    // ID superior al límite PostgreSQL Int (2147483648)
    const overflowIdRes = await request.get("/ir/2147483648", { maxRedirects: 0 });
    expect(overflowIdRes.status()).toBe(302);
    expect(overflowIdRes.headers()["location"]).toMatch(/\/$/);
    expect(overflowIdRes.headers()["x-robots-tag"]).toBe("noindex, nofollow");
    expect(overflowIdRes.headers()["cache-control"]).toContain("no-store");
  });

  test("el navegador hace cumplir base-uri 'self' y object-src 'none' con disposición enforce", async ({ page }) => {
    let attackerRequestMade = false;
    await page.route("**/*.example.test/**", (route) => {
      attackerRequestMade = true;
      return route.abort();
    });

    await page.goto("/");
    const initialBaseUri = await page.evaluate(() => document.baseURI);

    // 1. Probar bloqueo y disposición enforce para base-uri externo
    const baseViolation = await page.evaluate(() => {
      return new Promise<{ disposition: string; directive: string }>((resolve) => {
        const handler = (e: SecurityPolicyViolationEvent) => {
          const directive = e.effectiveDirective || e.violatedDirective;
          if (directive.includes("base-uri") && e.disposition === "enforce") {
            document.removeEventListener("securitypolicyviolation", handler);
            resolve({ disposition: e.disposition, directive });
          }
        };
        document.addEventListener("securitypolicyviolation", handler);

        const base = document.createElement("base");
        base.href = "https://attacker.example.test/subpath/";
        document.head.appendChild(base);

        setTimeout(() => resolve({ disposition: "timeout", directive: "" }), 3000);
      });
    });
    expect(baseViolation.disposition).toBe("enforce");

    // Verificar que document.baseURI no fue alterado
    const currentBaseUri = await page.evaluate(() => document.baseURI);
    expect(currentBaseUri).toBe(initialBaseUri);

    // 2. Probar bloqueo y disposición enforce para object-src 'none'
    const objectViolation = await page.evaluate(() => {
      return new Promise<{ disposition: string; directive: string }>((resolve) => {
        const handler = (e: SecurityPolicyViolationEvent) => {
          const directive = e.effectiveDirective || e.violatedDirective;
          if (directive.includes("object-src") && e.disposition === "enforce") {
            document.removeEventListener("securitypolicyviolation", handler);
            resolve({ disposition: e.disposition, directive });
          }
        };
        document.addEventListener("securitypolicyviolation", handler);

        const obj = document.createElement("object");
        obj.type = "text/html";
        obj.data = "https://attacker.example.test/payload.html";
        document.body.appendChild(obj);

        setTimeout(() => resolve({ disposition: "timeout", directive: "" }), 3000);
      });
    });
    expect(objectViolation.disposition).toBe("enforce");

    // Verificar que no hubo petición de red efectiva hacia el host externo
    expect(attackerRequestMade).toBe(false);
  });

  test("el catálogo público conserva hidratación e interactividad real sin errores de CSP", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/");

    // El catálogo se renderiza e hidrata correctamente
    await expect(page.getByRole("heading", { name: "Comparaciones encontradas" })).toBeVisible();

    // Selector exacto del combobox de búsqueda en src/app/search-box.tsx
    const searchInput = page.getByRole("combobox", { name: "Buscar productos" });
    await expect(searchInput).toBeVisible();

    // Prueba de interactividad real: escribir término, enviar y verificar actualización de URL
    await searchInput.fill("RAW");
    await searchInput.press("Enter");
    await expect(page).toHaveURL(/\?q=RAW/);

    // No debe haber excepciones no controladas de hidratación o scripts
    expect(pageErrors).toEqual([]);
  });
});
