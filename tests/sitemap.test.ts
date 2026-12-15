import assert from "node:assert/strict";
import { describe, it } from "node:test";
import sitemap from "../src/app/sitemap";
import { prisma } from "../src/lib/prisma";
import { SITE_URL } from "../src/lib/site";

describe("Sitemap Generation & Realistic Timestamps", () => {
  it("omits fabricated lastModified dates on home, oportunidades and metodologia", async (t) => {
    const realDate = new Date("2026-05-15T12:00:00.000Z");

    const mockProducts = [
      {
        brandKey: "raw",
        modelSlug: "classic-king-size-slim",
        updatedAt: realDate,
        offers: [{ lastSeenAt: realDate }],
      },
      // Canonical product that must be included
      {
        brandKey: "cabo",
        modelSlug: "gear-heavy",
        updatedAt: realDate,
        offers: [{ lastSeenAt: realDate }],
      },
      // Real alias from PRODUCT_ALIASES that must be excluded
      {
        brandKey: "cabo",
        modelSlug: "clear-gear-heavy",
        updatedAt: realDate,
        offers: [{ lastSeenAt: realDate }],
      },
    ];

    const mockLandingRows = [
      {
        brand: "RAW",
        brandKey: "raw",
        category: "Papelillos",
        lastModified: realDate,
      },
      // Non-public category that must be excluded
      {
        brand: null,
        brandKey: null,
        category: "Limpieza",
        lastModified: realDate,
      },
    ];

    const originalFindMany = prisma.product.findMany;
    const originalQueryRaw = prisma.$queryRaw;
    t.after(() => {
      prisma.product.findMany = originalFindMany;
      prisma.$queryRaw = originalQueryRaw;
    });

    Object.assign(prisma.product, { findMany: async () => mockProducts });
    Object.assign(prisma, { $queryRaw: async () => mockLandingRows });

    const entries1 = await sitemap();
    const entries2 = await sitemap();

    // 1. Home, /oportunidades y /metodologia omiten lastModified (no inventan new Date() en cada llamada)
    const home1 = entries1.find((e) => e.url === SITE_URL);
    const oportunidades1 = entries1.find((e) => e.url === `${SITE_URL}/oportunidades`);
    const metodologia1 = entries1.find((e) => e.url === `${SITE_URL}/metodologia`);

    assert.ok(home1);
    assert.equal(home1.lastModified, undefined, "Home no debe fabricar lastModified");
    assert.ok(oportunidades1);
    assert.equal(oportunidades1.lastModified, undefined, "Oportunidades no debe fabricar lastModified");
    assert.ok(metodologia1);
    assert.equal(metodologia1.lastModified, undefined, "Metodología no debe fabricar lastModified");

    const home2 = entries2.find((e) => e.url === SITE_URL);
    assert.equal(home2?.lastModified, undefined);

    // 2. Conservan fechas reales de categorías, marcas y productos
    const categoryEntry = entries1.find((e) => e.url.includes("/categorias/papelillos"));
    assert.ok(categoryEntry);
    assert.deepEqual(categoryEntry.lastModified, realDate);

    const brandEntry = entries1.find((e) => e.url.includes("/marcas/raw"));
    assert.ok(brandEntry);
    assert.deepEqual(brandEntry.lastModified, realDate);

    const productEntry = entries1.find((e) => e.url.includes("/productos/raw/classic-king-size-slim"));
    assert.ok(productEntry);
    assert.deepEqual(productEntry.lastModified, realDate);

    // 3. Exclusión de alias editoriales y categorías no públicas
    assert.equal(entries1.some((e) => e.url.includes("/productos/cabo/gear-heavy")), true, "El canónico debe figurar");
    assert.equal(entries1.some((e) => e.url.includes("/productos/cabo/clear-gear-heavy")), false, "El alias no debe figurar");
    assert.equal(entries1.some((e) => e.url.includes("limpieza")), false, "Categoría no pública excluida");
  });

  it("returns fallback homepage without fabricated now date on database failure", async (t) => {
    const originalFindMany = prisma.product.findMany;
    const originalQueryRaw = prisma.$queryRaw;
    t.after(() => {
      prisma.product.findMany = originalFindMany;
      prisma.$queryRaw = originalQueryRaw;
    });

    Object.assign(prisma.product, {
      findMany: async () => {
        throw new Error("DB offline");
      },
    });
    Object.assign(prisma, {
      $queryRaw: async () => {
        throw new Error("DB offline");
      },
    });

    const fallbackEntries = await sitemap();
    assert.equal(fallbackEntries.length, 1);
    assert.equal(fallbackEntries[0].url, SITE_URL);
    assert.equal(fallbackEntries[0].lastModified, undefined, "Fallback homepage must not fabricate lastModified");
  });
});
