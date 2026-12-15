import { expect, test } from "@playwright/test";
import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { withSafeE2eDatabase } from "../../scripts/lib/e2e-database";

/**
 * E2E tests for Product Detail SEO Metadata and Fallback Assets (SOLOWEED-SEO_RELEASE-R3).
 *
 * Authored for independent execution by Codex against the ephemeral QA cluster (loopback:55432).
 * Strictly isolated: creates and cleans up exclusively its own UUID-scoped fixtures in a single transaction.
 * Fail-closed design: fails loudly on environment or setup errors (no skips, no false greens).
 * Never mutates seed data or four-store products.
 *
 * Verifies:
 * 1. Fallback PNG (/og-default.png): HTTP 200, Content-Type image/png, 8-byte signature + IHDR chunk (1200x630).
 * 2. Real HTML meta tags (SSR output via Twitterbot user-agent): og:title, og:description, og:image, og:url,
 *    twitter:card="summary_large_image", twitter:title, twitter:description, twitter:image, canonical link.
 * 3. Product with own image: verifies local PNG with query preservation (/og-default.png?qa_image=UUID) via exact absolute URLs.
 * 4. Product without image: verifies fallback (/og-default.png) rendered cleanly via exact absolute URLs.
 * 5. Honest stock wording in SSR description ("disponibilidad referencial según último registro", no "stock actualizado").
 * 6. Fixture safety: IDs tracked immediately in transaction; cleanup deletes exclusively own records.
 */
const testUuid = crypto.randomUUID().slice(0, 8);
const brandKeyWithImage = `qa-brand-img-${testUuid}`;
const modelSlugWithImage = `qa-model-img-${testUuid}`;
const pathWithImage = `/productos/${brandKeyWithImage}/${modelSlugWithImage}`;
const localProductImage = `/og-default.png?qa_image=${testUuid}`;

const brandKeyFallback = `qa-brand-fallback-${testUuid}`;
const modelSlugFallback = `qa-model-fallback-${testUuid}`;
const pathFallback = `/productos/${brandKeyFallback}/${modelSlugFallback}`;

const createdStoreIds: number[] = [];
const createdOfferIds: number[] = [];
const createdProductIds: number[] = [];

test.describe("Product Metadata & SEO E2E", () => {
  test.beforeAll(async () => {
    // Fail-closed: withSafeE2eDatabase strictly validates process.env and throws E2eSafetyError on invalid environment
    await withSafeE2eDatabase(
      process.env,
      async (databaseUrl) => {
        const { PrismaClient: Client } = await import("@prisma/client");
        return new Client({ datasources: { db: { url: databaseUrl } } });
      },
      async (prisma: PrismaClient) => {
        const now = new Date();

        // Atomically provision fixtures in a single transaction
        await prisma.$transaction(async (tx) => {
          const store = await tx.store.create({
            data: {
              name: `Store Metadata ${testUuid}`,
              slug: `store-meta-${testUuid}`,
              baseUrl: `https://store-metadata-${testUuid}.example.test`,
              platform: "custom",
              enabled: true,
            },
          });
          createdStoreIds.push(store.id);

          // Product 1: uses local own image with query
          const product1 = await tx.product.create({
            data: {
              name: `Bong QA Testing ${testUuid}`,
              normalizedName: `bong qa testing ${testUuid}`,
              brandKey: brandKeyWithImage,
              modelKey: `model-img-${testUuid}`,
              modelSlug: modelSlugWithImage,
              category: "Bongs",
              imageUrl: localProductImage,
            },
          });
          createdProductIds.push(product1.id);

          const offer1 = await tx.offer.create({
            data: {
              storeId: store.id,
              productId: product1.id,
              title: `Bong QA Testing ${testUuid} Oferta`,
              normalizedTitle: `bong qa testing ${testUuid} oferta`,
              category: "Bongs",
              url: `https://store-metadata-${testUuid}.example.test/bong-${testUuid}.html`,
              price: 29990,
              inStock: true,
              lastSeenAt: now,
            },
          });
          createdOfferIds.push(offer1.id);

          // Product 2: no image, tests fallback
          const product2 = await tx.product.create({
            data: {
              name: `Pipa QA Fallback ${testUuid}`,
              normalizedName: `pipa qa fallback ${testUuid}`,
              brandKey: brandKeyFallback,
              modelKey: `model-fallback-${testUuid}`,
              modelSlug: modelSlugFallback,
              category: "Pipas",
              imageUrl: null,
            },
          });
          createdProductIds.push(product2.id);

          const offer2 = await tx.offer.create({
            data: {
              storeId: store.id,
              productId: product2.id,
              title: `Pipa QA Fallback ${testUuid} Oferta`,
              normalizedTitle: `pipa qa fallback ${testUuid} oferta`,
              category: "Pipas",
              url: `https://store-metadata-${testUuid}.example.test/pipa-${testUuid}.html`,
              price: 9990,
              inStock: true,
              lastSeenAt: now,
            },
          });
          createdOfferIds.push(offer2.id);
        });
      },
    );
  });

  test.afterAll(async () => {
    if (createdStoreIds.length === 0 && createdProductIds.length === 0) {
      return;
    }

    // Fail-closed cleanup: errors are visible, cleans exclusively own tracked IDs
    await withSafeE2eDatabase(
      process.env,
      async (databaseUrl) => {
        const { PrismaClient: Client } = await import("@prisma/client");
        return new Client({ datasources: { db: { url: databaseUrl } } });
      },
      async (prisma: PrismaClient) => {
        await prisma.$transaction(async (tx) => {
          if (createdOfferIds.length > 0) {
            await tx.priceHistory.deleteMany({
              where: { offerId: { in: createdOfferIds } },
            });
            await tx.offer.deleteMany({
              where: { id: { in: createdOfferIds } },
            });
          }
          if (createdProductIds.length > 0) {
            await tx.product.deleteMany({
              where: { id: { in: createdProductIds } },
            });
          }
          if (createdStoreIds.length > 0) {
            await tx.store.deleteMany({
              where: { id: { in: createdStoreIds } },
            });
          }
        });
      },
    );
  });

  test("serves /og-default.png with valid 8-byte PNG signature and IHDR 1200x630 chunk", async ({ request }) => {
    const res = await request.get("/og-default.png");
    expect(res.status()).toBe(200);
    const contentType = res.headers()["content-type"];
    expect(contentType).toMatch(/image\/png/i);

    const body = await res.body();
    // 8-byte PNG signature: 89 50 4E 47 0D 0A 1A 0A
    expect(body.length).toBeGreaterThan(1000);
    const expectedSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    for (let i = 0; i < 8; i += 1) {
      expect(body[i]).toBe(expectedSig[i]);
    }

    // IHDR chunk validation: bytes 12..15 should be "IHDR", followed by 4-byte width and 4-byte height
    const ihdrChunkType = body.subarray(12, 16).toString("ascii");
    expect(ihdrChunkType).toBe("IHDR");
    const width = body.readUInt32BE(16);
    const height = body.readUInt32BE(20);
    expect(width).toBe(1200);
    expect(height).toBe(630);
  });

  test("renders OpenGraph and Twitter tags for product with own image (preserving query)", async ({ browser, baseURL }) => {
    const effectiveBaseUrl = baseURL || "http://localhost:3000";
    const context = await browser.newContext({
      baseURL: effectiveBaseUrl,
      userAgent: "Twitterbot/1.0",
      javaScriptEnabled: false,
    });
    const page = await context.newPage();

    try {
      await page.goto(pathWithImage);

      const expectedCanonicalUrl = new URL(pathWithImage, effectiveBaseUrl).href;
      const expectedImageUrl = new URL(localProductImage, effectiveBaseUrl).href;

      // Canonical link & og:url as exact absolute URLs
      const canonical = page.locator('link[rel="canonical"]');
      await expect(canonical).toHaveAttribute("href", expectedCanonicalUrl);
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", expectedCanonicalUrl);

      // OpenGraph
      await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "website");
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
        "content",
        new RegExp(`Bong QA Testing ${testUuid}`),
      );
      await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
        "content",
        /disponibilidad referencial según último registro/,
      );

      // Verify product's own image and preserved query parameter
      const ogImage = page.locator('meta[property="og:image"]');
      await expect(ogImage).toHaveAttribute("content", expectedImageUrl);

      // Twitter card
      await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
      await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute(
        "content",
        new RegExp(`Bong QA Testing ${testUuid}`),
      );
      await expect(page.locator('meta[name="twitter:description"]')).toHaveAttribute(
        "content",
        /disponibilidad referencial según último registro/,
      );
      await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute(
        "content",
        expectedImageUrl,
      );
    } finally {
      await context.close();
    }
  });

  test("renders own-origin /og-default.png fallback tags for product without image", async ({ browser, baseURL }) => {
    const effectiveBaseUrl = baseURL || "http://localhost:3000";
    const context = await browser.newContext({
      baseURL: effectiveBaseUrl,
      userAgent: "Twitterbot/1.0",
      javaScriptEnabled: false,
    });
    const page = await context.newPage();

    try {
      await page.goto(pathFallback);

      const expectedCanonicalUrl = new URL(pathFallback, effectiveBaseUrl).href;
      const expectedFallbackImageUrl = new URL("/og-default.png", effectiveBaseUrl).href;

      // Canonical link & og:url as exact absolute URLs
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", expectedCanonicalUrl);
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", expectedCanonicalUrl);

      // OpenGraph image fallback
      const ogImage = page.locator('meta[property="og:image"]');
      await expect(ogImage).toHaveAttribute("content", expectedFallbackImageUrl);

      // Twitter image fallback
      const twitterImage = page.locator('meta[name="twitter:image"]');
      await expect(twitterImage).toHaveAttribute("content", expectedFallbackImageUrl);

      // Honest description (no "stock actualizado")
      const ogDesc = await page.locator('meta[property="og:description"]').getAttribute("content");
      expect(ogDesc).toContain("disponibilidad referencial según último registro");
      expect(ogDesc).not.toContain("stock actualizado");
    } finally {
      await context.close();
    }
  });
});
