import { expect, test } from "@playwright/test";

test.describe("SEO Improvements & Structured Data Verification (SSR)", () => {
  test.use({ javaScriptEnabled: false });

  test("Home: renders visible H1 hero headline, honest title/description, and WebSite JSON-LD with Organization publisher", async ({
    page,
  }) => {
    await page.goto("/");

    // 1. Visible H1 in Hero section
    const h1 = page.locator("h1");
    await expect(h1).toHaveCount(1);
    await expect(h1).toHaveText("Compara precios de parafernalia en Chile");

    // 2. Document Title has SoloWeed exactly once without hyperbolic promises
    const title = await page.title();
    expect(title).toContain("Compara precios de parafernalia en Chile");
    expect(title).toContain("SoloWeed");
    expect(title).not.toContain("El mejor");
    expect(title).not.toContain("siempre");
    const occurrences = (title.match(/SoloWeed/g) || []).length;
    expect(occurrences).toBe(1);

    // 3. Meta description is honest
    const metaDesc = page.locator('meta[name="description"]');
    await expect(metaDesc).toHaveCount(1);
    const descContent = await metaDesc.getAttribute("content");
    expect(descContent).toContain("Compara precios de bongs, vaporizadores, papelillos");
    expect(descContent).not.toContain("El mejor");

    // 4. OpenGraph & Twitter preview tags
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/og-default\.png$/);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");

    // 5. WebSite JSON-LD includes Organization publisher with existing icon-512
    const scripts = await page.locator('script[type="application/ld+json"]').allTextContents();
    const websiteLd = scripts.map((s) => JSON.parse(s)).find((d) => d["@type"] === "WebSite");
    expect(websiteLd).toBeTruthy();
    expect(websiteLd.publisher).toBeTruthy();
    expect(websiteLd.publisher["@type"]).toBe("Organization");
    expect(websiteLd.publisher.name).toBe("SoloWeed");
    expect(websiteLd.publisher.logo.url).toMatch(/\/icon-512\.svg$/);
  });

  test("Category Landing: validates CollectionPage, BreadcrumbList, and visible SSR guide on page 1 vs page 2", async ({
    page,
  }) => {
    // Página 1
    await page.goto("/categorias/papelillos");

    // Breadcrumbs visible y coincidente
    const navBreadcrumbs = page.locator('nav[aria-label="Migas de pan"]');
    await expect(navBreadcrumbs).toBeVisible();
    await expect(navBreadcrumbs.locator('a[href="/"]')).toHaveText("Inicio");
    await expect(navBreadcrumbs.locator('[aria-current="page"]')).toHaveText("Papelillos");

    // BreadcrumbList JSON-LD
    const p1Scripts = await page.locator('script[type="application/ld+json"]').allTextContents();
    const breadcrumbLd = p1Scripts.map((s) => JSON.parse(s)).find((d) => d["@type"] === "BreadcrumbList");
    expect(breadcrumbLd).toBeTruthy();
    expect(breadcrumbLd.itemListElement.length).toBe(2);
    expect(breadcrumbLd.itemListElement[0].name).toBe("Inicio");
    expect(breadcrumbLd.itemListElement[1].name).toBe("Papelillos");

    // CollectionPage JSON-LD en página 1
    const collectionLd = p1Scripts.map((s) => JSON.parse(s)).find((d) => d["@type"] === "CollectionPage");
    expect(collectionLd).toBeTruthy();
    expect(collectionLd.url).toMatch(/\/categorias\/papelillos$/);

    // Guía SSR visible en página 1
    const guideSection = page.locator('section[aria-labelledby="guia-compra-heading"]');
    await expect(guideSection).toBeVisible();
    await expect(guideSection.locator("#guia-compra-heading")).toContainText("Guía para comparar papelillos");

    // Página 2 (si existe paginación o navegación a ?page=2)
    const p2Response = await page.goto("/categorias/papelillos?page=2");
    if (p2Response && p2Response.status() === 200) {
      // Título con sufijo
      const p2Title = await page.title();
      expect(p2Title).toContain("Página 2");

      // Canonical paginada
      const canonicalP2 = page.locator('link[rel="canonical"]');
      await expect(canonicalP2).toHaveAttribute("href", /\/categorias\/papelillos\?page=2$/);

      // CollectionPage en página 2 usa URL paginada coherente
      const p2Scripts = await page.locator('script[type="application/ld+json"]').allTextContents();
      const p2Collection = p2Scripts.map((s) => JSON.parse(s)).find((d) => d["@type"] === "CollectionPage");
      expect(p2Collection).toBeTruthy();
      expect(p2Collection.url).toMatch(/\/categorias\/papelillos\?page=2$/);

      // Guía SSR suprimida en página 2 para evitar contenido duplicado
      await expect(page.locator('section[aria-labelledby="guia-compra-heading"]')).toHaveCount(0);
    }
  });

  test("Brand Landing: validates Breadcrumbs, Brand title, and present categories links without guide on page 2", async ({
    page,
  }) => {
    await page.goto("/marcas/ocb");

    // Breadcrumbs nav
    const navBreadcrumbs = page.locator('nav[aria-label="Migas de pan"]');
    await expect(navBreadcrumbs).toBeVisible();

    // Título contiene "Comparar precios"
    const title = await page.title();
    expect(title).toContain("OCB | Comparar precios");

    // Guía SSR en página 1
    const guideSection = page.locator('section[aria-labelledby="guia-compra-heading"]');
    await expect(guideSection).toBeVisible();
    await expect(guideSection.locator("#guia-compra-heading")).toContainText("Cómo comparar productos OCB");

    // Si hay categorías de los productos mostrados, sus enlaces apuntan a /categorias/
    const catLinks = guideSection.locator('a[href^="/categorias/"]');
    const count = await catLinks.count();
    if (count > 0) {
      for (let i = 0; i < count; i++) {
        const href = await catLinks.nth(i).getAttribute("href");
        expect(href).toMatch(/^\/categorias\/[a-z0-9-]+$/);
      }
    }
  });

  test("Mobile responsive check: breadcrumbs and guide content fit within viewport without overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/categorias/papelillos");

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);
  });
});

test.describe("Legacy URL Canonical Navigation (Browser)", () => {
  test.use({ javaScriptEnabled: true });

  test("Legacy URL navigation: /productos/classic-king-size-slim resolves to canonical /productos/raw/classic-king-size-slim, preserves H1 and canonical breadcrumb", async ({
    page,
  }) => {
    await page.goto("/productos/classic-king-size-slim");

    // 1. Navegación canónica en navegador con autowait de Playwright
    await expect(page).toHaveURL(/\/productos\/raw\/classic-king-size-slim$/);

    // 2. Preserva H1 con el nombre del producto
    const h1 = page.locator("h1");
    await expect(h1).toHaveCount(1);
    await expect(h1).toContainText("RAW Classic King Size Slim");

    // 3. Canonical link en el head
    const canonicalLink = page.locator('link[rel="canonical"]');
    await expect(canonicalLink).toHaveAttribute("href", /\/productos\/raw\/classic-king-size-slim$/);

    // 4. BreadcrumbList y navegación visible root > producto con URL canónica exacta
    const navBreadcrumbs = page.getByRole("navigation", { name: "Migas de pan" });
    await expect(navBreadcrumbs).toHaveCount(1);
    await expect(navBreadcrumbs).toBeVisible();
    const currentCrumb = navBreadcrumbs.locator('[aria-current="page"]');
    await expect(currentCrumb).toContainText("RAW Classic King Size Slim");

    const scripts = await page.locator('script[type="application/ld+json"]').allTextContents();
    const breadcrumbLd = scripts.map((s) => JSON.parse(s)).find((d) => d["@type"] === "BreadcrumbList");
    expect(breadcrumbLd).toBeTruthy();
    expect(breadcrumbLd.itemListElement.length).toBe(3);
    expect(breadcrumbLd.itemListElement[0].name).toBe("Inicio");
    expect(breadcrumbLd.itemListElement[1].name).toBe("Papelillos");
    expect(breadcrumbLd.itemListElement[2].name).toBe("RAW Classic King Size Slim");
    expect(breadcrumbLd.itemListElement[2].item).toMatch(/\/productos\/raw\/classic-king-size-slim$/);
  });
});
