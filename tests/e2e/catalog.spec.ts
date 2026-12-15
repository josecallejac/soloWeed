import { expect, test } from "@playwright/test";

test.describe("SoloWeed catalog", () => {
  test("removes applied filters individually and clears them while preserving ordering", async ({ page }) => {
    await page.goto("/?category=Papelillos&brand=raw&store=astrogrowshop&sort=price_asc");
    const selection = page.getByRole("navigation", { name: "Filtros aplicados" });
    await expect(selection).toBeVisible();
    await selection.getByRole("link", { name: "Quitar Marca: RAW", exact: true }).click();
    await expect(page).not.toHaveURL(/[?&]brand=/);
    let params = new URL(page.url()).searchParams;
    expect(params.get("category")).toBe("Papelillos");
    expect(params.getAll("store")).toEqual(["astrogrowshop"]);
    expect(params.get("sort")).toBe("price_asc");

    await selection.getByRole("link", { name: "Limpiar filtros", exact: true }).click();
    await expect(selection).toHaveCount(0);
    params = new URL(page.url()).searchParams;
    expect([...params.entries()]).toEqual([["sort", "price_asc"]]);
  });

  test("keeps the selected brand when changing ordering", async ({ page }) => {
    await page.goto("/?category=Papelillos&brand=raw");
    const sort = page.getByRole("combobox", { name: "Ordenar por", exact: true }).and(page.locator("select:visible"));
    await expect(sort).toBeVisible();
    await sort.selectOption("price_desc");
    await expect(page).toHaveURL(/[?&]sort=price_desc/);
    const params = new URL(page.url()).searchParams;
    expect(params.get("brand")).toBe("raw");
    expect(params.get("category")).toBe("Papelillos");
  });

  test("keeps the catalog inside the viewport on mobile", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Comparaciones encontradas" })).toBeVisible();

    const dimensions = await page.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth + 1);
  });

  test("loads the catalog and continues with infinite scroll", async ({ page }) => {
    await page.goto("/");

    await expect(page).toHaveTitle(/SoloWeed/i);
    await expect(page.getByRole("heading", { name: "Comparaciones encontradas" })).toBeVisible();

    const compareLink = page.getByRole("link", { name: /^Comparar en \d+ tiendas/ }).first();
    await expect(compareLink).toBeVisible();
    await expect(compareLink).toHaveAttribute("href", /^\/productos\/[a-zA-Z0-9_-]+(\/[a-zA-Z0-9_-]+)+$/);

    const cards = page.locator("article");
    const initialCardCount = await cards.count();
    expect(initialCardCount).toBeGreaterThan(0);

    // The intersection observer may already have started the next request on
    // WebKit before the fallback button is clicked. Prefer the real observer
    // path, then use the accessible fallback only if it did not fire.
    const loadMore = page.getByRole("button", { name: "Cargar más" });
    await expect(loadMore).toBeVisible();
    await loadMore.scrollIntoViewIfNeeded();
    let loadedByObserver = false;
    try {
      await expect.poll(() => cards.count(), { timeout: 5000 }).toBeGreaterThan(initialCardCount);
      loadedByObserver = true;
    } catch {
      loadedByObserver = false;
    }
    if (!loadedByObserver) {
      const fallback = page.getByRole("button", { name: "Cargar más" });
      if (await fallback.count() > 0 && await fallback.isVisible()) {
        await fallback.click({ force: true });
      }
    }
    await expect.poll(() => cards.count(), { timeout: 30000 }).toBeGreaterThan(initialCardCount);
  });

  test("searches and shows an empty state for unknown terms", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Comparaciones encontradas" })).toBeVisible();

    const searchInput = page.locator('input[name="q"]');
    await expect(searchInput).toBeVisible();
    await searchInput.fill("nonexistentproductxyz123");
    await page.getByRole("button", { name: "Buscar ofertas" }).click();
    await expect(page).toHaveURL(/q=nonexistentproductxyz123/, { timeout: 30000 });
    await expect(page.getByRole("heading", { name: /A[uú]n no hay ofertas para mostrar/i })).toBeVisible();

    // Replace the controlled value as a user would. WebKit can interleave the
    // synthetic clear+insert performed by `fill` with the pending Next.js
    // render and append to the previous query instead.
    await searchInput.selectText();
    await searchInput.pressSequentially("raw", { delay: 50 });
    await expect(searchInput).toHaveValue("raw");
    await page.getByRole("button", { name: "Buscar ofertas" }).click();
    await expect(page).toHaveURL(/q=raw/, { timeout: 30000 });
    await expect(page.getByRole("link", { name: /^Comparar en \d+ tiendas/ }).first()).toBeVisible();
  });

  test("filters the catalog by brand within a category", async ({ page }, testInfo) => {
    await page.goto("/?category=Papelillos");

    if (testInfo.project.name === "mobile-chromium") {
      await page.evaluate(() => window.scrollTo(0, 240));
      await page.getByRole("button", { name: /Filtros/ }).click();
    }

    const brandsHeading = page.getByRole("heading", { name: "Marcas" });
    await expect(brandsHeading).toBeVisible();
    const brands = brandsHeading.locator("..").getByRole("link");
    await brands.nth(1).click();
    await expect(page).toHaveURL(/category=Papelillos.*brand=/);
    await expect(page.getByRole("link", { name: /Comparar/ }).first()).toBeVisible();

    await brands.first().click();
    await expect(page).toHaveURL(/category=Papelillos/);
  });

  test("serves canonical category and brand landing pages", async ({ page }) => {
    await page.goto("/categorias/papelillos");
    await expect(page).toHaveTitle(/Papelillos.*Comparar precios.*SoloWeed/i);
    await expect(page.getByRole("heading", { name: "Papelillos", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Marcas en esta categoría", exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/categorias\/papelillos$/);

    await page.goto("/marcas/raw");
    await expect(page).toHaveTitle(/RAW.*Comparar precios.*SoloWeed/i);
    await expect(page.getByRole("heading", { name: "RAW", exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/marcas\/raw$/);
  });

  test("opens product detail and uses the outbound tracking route", async ({ page }) => {
    await page.goto("/");

    const compareLink = page.getByRole("link", { name: /^Comparar en \d+ tiendas/ }).first();
    await expect(compareLink).toBeVisible();
    await compareLink.click();
    await expect(page).toHaveURL(/\/productos\//, { timeout: 30000 });

    await expect(page.locator("h1")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Cobertura por growshop" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Visual de precios por tienda" })).toBeVisible();

    const priceCard = page.locator("article").filter({ hasText: "Precio detectado" }).first();
    await expect(priceCard).toBeVisible();
    await expect(priceCard.getByText("Precio detectado")).toBeVisible();
    await expect(priceCard.getByText(/\$\s*[\d.]+/).first()).toBeVisible();

    const shopLink = page.getByRole("link", { name: /IR A TIENDA/ }).first();
    await expect(shopLink).toBeVisible();
    await expect(shopLink).toHaveAttribute("href", /^\/ir\/\d+$/);
    const outboundHref = await shopLink.getAttribute("href");
    expect(outboundHref).not.toBeNull();
    const outboundResponse = await page.request.get(outboundHref!, { maxRedirects: 0 });
    expect([302, 303, 307, 308]).toContain(outboundResponse.status());
    expect(outboundResponse.headers().location).toMatch(/^https:\/\//);

    await expect(page.getByRole("heading", { name: /Otras comparaciones en Papelillos/ })).toBeVisible();
  });

  test("switches seeded variants and preserves their prices across reloads", async ({ page }) => {
    await page.goto("/productos/raw/classic-king-size-slim");
    await expect(page.getByRole("heading", { name: "RAW Classic King Size Slim", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Purple", exact: true }).click();
    await expect(page).toHaveURL(/[?&]v=Purple/);
    await page.reload();
    await expect(page.getByRole("heading", { name: "RAW Classic King Size Slim", exact: true })).toBeVisible();

    const getProductEntityOffers = async () => {
      return page.locator('script[type="application/ld+json"]').evaluateAll((elements) => {
        const products: Array<Record<string, unknown>> = [];
        for (const el of elements) {
          const content = el.textContent;
          if (!content) continue;
          try {
            const parsed = JSON.parse(content) as unknown;
            if (parsed && typeof parsed === "object" && (parsed as Record<string, unknown>)["@type"] === "Product") {
              products.push(parsed as Record<string, unknown>);
            }
          } catch {
            // ignore malformed JSON-LD scripts
          }
        }
        if (products.length !== 1) return null;
        return (products[0].offers as Record<string, unknown>) ?? null;
      });
    };

    const getProductEntityCount = async () => {
      return page.locator('script[type="application/ld+json"]').evaluateAll((elements) => {
        let count = 0;
        for (const el of elements) {
          const content = el.textContent;
          if (!content) continue;
          try {
            const parsed = JSON.parse(content) as unknown;
            if (parsed && typeof parsed === "object" && (parsed as Record<string, unknown>)["@type"] === "Product") {
              count++;
            }
          } catch {
            // ignore malformed JSON-LD scripts
          }
        }
        return count;
      });
    };

    await expect.poll(getProductEntityCount).toBe(1);
    await expect.poll(getProductEntityOffers).toMatchObject({ lowPrice: 1100, highPrice: 1100, offerCount: 1 });
    await expect.poll(getProductEntityCount).toBe(1);

    await page.getByRole("button", { name: "Todas", exact: true }).click();
    await expect(page).not.toHaveURL(/[?&]v=/);
    await expect.poll(getProductEntityCount).toBe(1);
    await expect.poll(getProductEntityOffers).toMatchObject({ lowPrice: 1000, highPrice: 1100, offerCount: 2 });
    await expect.poll(getProductEntityCount).toBe(1);
  });
});
