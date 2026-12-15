import { expect, test, type Page } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { withSafeE2eDatabase } from "../../scripts/lib/e2e-database";
import { hashPassword } from "../../src/lib/password";
import { hashRateLimitKey } from "../../src/lib/login-rate-limit";
import { startHttpsQaProxy } from "./helpers/https-qa";

async function expectRootCanonical(page: Page) {
  const canonical = page.locator('link[rel="canonical"]');
  await expect(canonical).toHaveCount(1);
  const rawHref = await canonical.getAttribute("href");
  expect(rawHref).toBeTruthy();
  const actualUrl = new URL(rawHref!, page.url());
  const expectedUrl = new URL("/", page.url());
  expect(actualUrl.href).toBe(expectedUrl.href);
}

test.describe("SSR Crawler Navigation without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("navigates Home catalog pages via SSR links with clean canonicals and filter preservation", async ({ page }) => {
    // 1. Portada página 1 sin JavaScript
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Comparaciones encontradas" })).toBeVisible();

    await expectRootCanonical(page);

    const p1CardHrefs = await page
      .locator("article a[href^='/productos/']")
      .evaluateAll((links) => links.map((l) => (l as HTMLAnchorElement).href));
    expect(p1CardHrefs.length).toBeGreaterThan(0);

    // Navegación a página 2 vía link SSR
    const nav = page.locator('nav[aria-label="Paginación de resultados"]');
    await expect(nav).toBeVisible();
    const nextLink = nav.getByRole("link", { name: /Siguiente/i });
    await expect(nextLink).toBeVisible();
    await nextLink.click();

    await expect(page).toHaveURL(/\/\?page=2$/);
    const canonicalP2 = page.locator('link[rel="canonical"]');
    await expect(canonicalP2).toHaveAttribute("href", /\/\?page=2$/);

    const robotsMeta = page.locator('meta[name="robots"]');
    await expect(robotsMeta).toHaveAttribute("content", /index/);
    await expect(robotsMeta).not.toHaveAttribute("content", /noindex/);

    const p2CardHrefs = await page
      .locator("article a[href^='/productos/']")
      .evaluateAll((links) => links.map((l) => (l as HTMLAnchorElement).href));
    expect(p2CardHrefs.length).toBeGreaterThan(0);
    expect(p2CardHrefs).not.toEqual(p1CardHrefs);

    // Retorno a página 1 vía enlace Anterior
    const prevLink = nav.getByRole("link", { name: /Anterior/i });
    await expect(prevLink).toBeVisible();
    await prevLink.click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page).not.toHaveURL(/page=1/);
    await expectRootCanonical(page);
  });

  test("navigates Category landing pages with clean canonicals and distinct cards", async ({ page }) => {
    await page.goto("/categorias/papelillos");
    await expect(page.getByRole("heading", { name: "Papelillos", exact: true })).toBeVisible();

    const canonicalP1 = page.locator('link[rel="canonical"]');
    await expect(canonicalP1).toHaveAttribute("href", /\/categorias\/papelillos$/);

    const p1CardHrefs = await page
      .locator("article a[href^='/productos/']")
      .evaluateAll((links) => links.map((l) => (l as HTMLAnchorElement).href));
    expect(p1CardHrefs.length).toBeGreaterThan(0);

    const nav = page.locator('nav[aria-label="Paginación de resultados"]');
    await expect(nav).toBeVisible();
    const nextLink = nav.getByRole("link", { name: /Siguiente/i });
    await expect(nextLink).toBeVisible();
    await nextLink.click();

    await expect(page).toHaveURL(/\/categorias\/papelillos\?page=2$/);
    const canonicalP2 = page.locator('link[rel="canonical"]');
    await expect(canonicalP2).toHaveAttribute("href", /\/categorias\/papelillos\?page=2$/);

    const robotsMeta = page.locator('meta[name="robots"]');
    await expect(robotsMeta).toHaveAttribute("content", /index/);
    await expect(robotsMeta).not.toHaveAttribute("content", /noindex/);

    // Comprobar que no se filtran parámetros default como sort=stores_desc
    expect(page.url()).not.toContain("sort=stores_desc");

    const p2CardHrefs = await page
      .locator("article a[href^='/productos/']")
      .evaluateAll((links) => links.map((l) => (l as HTMLAnchorElement).href));
    expect(p2CardHrefs.length).toBeGreaterThan(0);
    expect(p2CardHrefs).not.toEqual(p1CardHrefs);

    const prevLink = nav.getByRole("link", { name: /Anterior/i });
    await expect(prevLink).toBeVisible();
    await prevLink.click();
    await expect(page).toHaveURL(/\/categorias\/papelillos$/);
  });

  test("navigates Brand landing pages with clean canonicals and distinct cards", async ({ page }) => {
    await page.goto("/marcas/ocb");
    await expect(page.getByRole("heading", { name: "OCB", exact: true, level: 1 })).toBeVisible();

    const canonicalP1 = page.locator('link[rel="canonical"]');
    await expect(canonicalP1).toHaveAttribute("href", /\/marcas\/ocb$/);

    const p1CardHrefs = await page
      .locator("article a[href^='/productos/']")
      .evaluateAll((links) => links.map((l) => (l as HTMLAnchorElement).href));
    expect(p1CardHrefs.length).toBeGreaterThan(0);

    const nav = page.locator('nav[aria-label="Paginación de resultados"]');
    await expect(nav).toBeVisible();
    const nextLink = nav.getByRole("link", { name: /Siguiente/i });
    await expect(nextLink).toBeVisible();
    await nextLink.click();

    await expect(page).toHaveURL(/\/marcas\/ocb\?page=2$/);
    const canonicalP2 = page.locator('link[rel="canonical"]');
    await expect(canonicalP2).toHaveAttribute("href", /\/marcas\/ocb\?page=2$/);

    const robotsMeta = page.locator('meta[name="robots"]');
    await expect(robotsMeta).toHaveAttribute("content", /index/);
    await expect(robotsMeta).not.toHaveAttribute("content", /noindex/);

    const p2CardHrefs = await page
      .locator("article a[href^='/productos/']")
      .evaluateAll((links) => links.map((l) => (l as HTMLAnchorElement).href));
    expect(p2CardHrefs.length).toBeGreaterThan(0);
    expect(p2CardHrefs).not.toEqual(p1CardHrefs);

    const prevLink = nav.getByRole("link", { name: /Anterior/i });
    await expect(prevLink).toBeVisible();
    await prevLink.click();
    await expect(page).toHaveURL(/\/marcas\/ocb$/);
  });

  test("preserves multiple store filters and pricing on paginated home navigation", async ({ page }) => {
    await page.goto("/?store=astrogrowshop&store=fumetas&minPrice=1000&sort=price_asc");

    const nav = page.locator('nav[aria-label="Paginación de resultados"]');
    await expect(nav).toBeVisible();
    const nextLink = nav.getByRole("link", { name: /Siguiente/i });
    await expect(nextLink).toBeVisible();
    await nextLink.click();

    const currentUrl = new URL(page.url());
    expect(currentUrl.searchParams.get("page")).toBe("2");
    expect(currentUrl.searchParams.getAll("store")).toEqual(["astrogrowshop", "fumetas"]);
    expect(currentUrl.searchParams.get("minPrice")).toBe("1000");
    expect(currentUrl.searchParams.get("sort")).toBe("price_asc");

    // Vistas con filtros deben ser noindex y canonical a /
    const robotsMeta = page.locator('meta[name="robots"]');
    await expect(robotsMeta).toHaveAttribute("content", /noindex/);
    await expectRootCanonical(page);
  });
});

test.describe("Mobile Viewport Layout for Pagination", () => {
  test("pagination links fit inside viewport width without horizontal scroll", async ({ page }, testInfo) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Comparaciones encontradas" })).toBeVisible();

    const nav = page.locator('nav[aria-label="Paginación de resultados"]');
    await expect(nav).toBeVisible();
    await nav.scrollIntoViewIfNeeded();

    const dimensions = await page.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth + 1);

    const box = await nav.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);

    await testInfo.attach("pagination-mobile-viewport", {
      body: await nav.screenshot(),
      contentType: "image/png",
    });
  });
});

test.describe("Login Form Security, Real Session and Atomic Lockout", () => {
  test("authenticates via Server Action, manages real session and enforces lockout without enumeration", async ({ browser, baseURL }, testInfo) => {
    const emailA = `qa-success-${randomUUID()}@example.test`;
    const passwordA = `PassA-${randomBytes(8).toString("hex")}!`;
    const accountRateKeyA = hashRateLimitKey("account", emailA);

    const emailB = `qa-lockout-${randomUUID()}@example.test`;
    const passwordB = `PassB-${randomBytes(8).toString("hex")}!`;
    const accountRateKeyB = hashRateLimitKey("account", emailB);

    const unknownIpKey = hashRateLimitKey("ip", "unknown");

    await withSafeE2eDatabase(process.env, (url) => new PrismaClient({ datasources: { db: { url } } }), async (db) => {
      let ownsIpBucket = false;
      const userIds: number[] = [];

      const proxy = await startHttpsQaProxy(baseURL || "http://localhost:3000");
      const context = await browser.newContext({
        ...testInfo.project.use,
        baseURL: proxy.origin,
        ignoreHTTPSErrors: true,
      });
      const page = await context.newPage();

      try {
        // Adquisición exclusiva del bucket unknown sin borrar filas preexistentes
        const acquired = await db.$queryRaw<Array<{ key: string }>>`
          INSERT INTO "AuthRateLimit" ("key", "scope", "attempts", "expiresAt", "createdAt", "updatedAt")
          VALUES (${unknownIpKey}, 'ip', 0, CURRENT_TIMESTAMP + interval '15 minutes', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
          ON CONFLICT ("key") DO NOTHING
          RETURNING "key"
        `;
        if (acquired.length !== 1) {
          throw new Error("No se pudo adquirir el bucket exclusivo 'unknown': existe un contador previo en ejecucion.");
        }
        ownsIpBucket = true;

        // Crear Cuenta A (para login exitoso y logout)
        const userA = await db.user.create({
          data: {
            email: emailA,
            passwordHash: await hashPassword(passwordA),
            role: "ADMIN",
          },
        });
        userIds.push(userA.id);

        // Crear Cuenta B (para 5 fallidos + 6to bloqueado)
        const userB = await db.user.create({
          data: {
            email: emailB,
            passwordHash: await hashPassword(passwordB),
            role: "ADMIN",
          },
        });
        userIds.push(userB.id);

        // Selectores exactos visibles
        const emailInput = page.getByLabel("Email", { exact: true }).and(page.locator("input:visible"));
        const passwordInput = page.getByLabel("Contraseña", { exact: true }).and(page.locator("input:visible"));
        const submitBtn = page.getByRole("button", { name: "Entrar" });
        const errorFeedback = page.getByText("Email o password incorrectos.", { exact: true });

        // 1. Cuenta A: Login EXITOSO por formulario Server Action sobre transporte HTTPS efímero
        await page.goto("/interno/login");
        await emailInput.fill(emailA);
        await passwordInput.fill(passwordA);

        const loginResponsePromise = page.waitForResponse(
          (response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/interno/login",
        );
        await submitBtn.click();
        const loginResponse = await loginResponsePromise;

        const headers = await loginResponse.headersArray();
        const sessionHeader = headers.find(
          (header) => header.name.toLowerCase() === "set-cookie" && header.value.startsWith("soloweed_session="),
        );
        expect(sessionHeader).toBeDefined();

        // Extraer atributos omitiendo el primer par nombre=valor para no loggear ni exponer token
        const cookieAttributes = sessionHeader!.value.split(";").slice(1).join(";");
        expect(cookieAttributes).toMatch(/(?:^|;)\s*SameSite=Lax(?:;|$)/i);
        expect(cookieAttributes).not.toMatch(/(?:^|;)\s*SameSite=None(?:;|$)/i);
        expect(cookieAttributes).toMatch(/(?:^|;)\s*Secure(?:;|$)/i);
        expect(cookieAttributes).toMatch(/(?:^|;)\s*HttpOnly(?:;|$)/i);

        await expect(page).toHaveURL(/\/interno\/reportes$/);

        // Aserciones estrictas de cookie de sesión nativa
        const cookies = await context.cookies();
        const sessionCookie = cookies.find((c) => c.name === "soloweed_session");
        expect(sessionCookie).toBeDefined();
        expect(sessionCookie!.httpOnly).toBe(true);
        expect(sessionCookie!.secure).toBe(true);
        expect(await db.session.count({ where: { userId: userA.id } })).toBe(1);

        // Cierre de sesión real por formulario
        const logoutBtn = page.getByRole("button", { name: "Cerrar sesión", exact: true });
        await expect(logoutBtn).toBeVisible();
        await logoutBtn.click();
        await expect(page).toHaveURL(/\/interno\/login$/);
        expect(await db.session.count({ where: { userId: userA.id } })).toBe(0);

        // Mantener contador de Cuenta A intacto tras logout (exactamente 1 intento registrado)
        const accountRowA = await db.$queryRaw<Array<{ attempts: number }>>`
          SELECT "attempts" FROM "AuthRateLimit" WHERE "key" = ${accountRateKeyA}
        `;
        expect(accountRowA.length).toBe(1);
        expect(accountRowA[0].attempts).toBe(1);

        // 2. Cuenta B: 5 intentos fallidos rotando encabezado XFF (para validar que XFF no evade el límite)
        for (let i = 1; i <= 5; i++) {
          await page.setExtraHTTPHeaders({ "X-Forwarded-For": `203.0.113.${i}` });
          await page.goto("/interno/login");
          await emailInput.fill(emailB);
          await passwordInput.fill("wrongpassword");
          await submitBtn.click();

          await expect(page).toHaveURL(/\/interno\/login\?error=1$/);
          await expect(errorFeedback).toBeVisible();
        }

        // Verificar que el contador de Cuenta B tiene exactamente 5 intentos
        const accountRowB = await db.$queryRaw<Array<{ attempts: number }>>`
          SELECT "attempts" FROM "AuthRateLimit" WHERE "key" = ${accountRateKeyB}
        `;
        expect(accountRowB.length).toBe(1);
        expect(accountRowB[0].attempts).toBe(5);

        // 3. Cuenta B: 6to intento con clave CORRECTA. Bloqueado con error genérico y sin sesión creada
        await page.setExtraHTTPHeaders({ "X-Forwarded-For": "203.0.113.99" });
        await page.goto("/interno/login");
        await emailInput.fill(emailB);
        await passwordInput.fill(passwordB);
        await submitBtn.click();

        await expect(page).toHaveURL(/\/interno\/login\?error=1$/);
        await expect(errorFeedback).toBeVisible();
        expect(await db.session.count({ where: { userId: userB.id } })).toBe(0);
        expect(await db.session.count({ where: { userId: userA.id } })).toBe(0);
      } finally {
        await context.close().catch(() => {});
        await proxy.close().catch(() => {});

        if (userIds.length > 0) {
          await db.user.deleteMany({ where: { id: { in: userIds } } });
        }
        const keysToDelete = [accountRateKeyA, accountRateKeyB];
        if (ownsIpBucket) {
          keysToDelete.push(unknownIpKey);
        }
        await db.$executeRaw`
          DELETE FROM "AuthRateLimit" WHERE "key" = ANY(${keysToDelete})
        `;
      }
    });
  });
});
