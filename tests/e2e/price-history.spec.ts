import { test, expect } from "@playwright/test";
import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { withSafeE2eDatabase } from "../../scripts/lib/e2e-database";

/**
 * E2E tests for the 30/90 days price evolution chart (BM09 - R3).
 *
 * Prepared for Codex execution against the ephemeral QA cluster (loopback:55432).
 * Strictly isolated: creates and cleans up exclusively its own UUID-scoped fixtures.
 *
 * Verifies:
 * 1. Accessible container region: role="region" aria-label="Historial de precios".
 * 2. Visual rendering: SVG surface and 2 store curves rendered before capturing screenshots.
 * 3. Reactive updates: switching 30d/90d updates aria-pressed and actually alters SVG curve paths (d attribute).
 * 4. Full region screenshots attached for inspection in test reports.
 * 5. Native keyboard navigation: Tab / Shift+Tab between controls, checking focus and elementFromPoint visibility.
 * 6. Responsive layout: no horizontal document overflow on mobile viewports (375x667).
 * 7. Fixture safety: IDs tracked immediately at creation; cleanup cleans only own fixtures even on partial setup failure.
 */
const testUuid = crypto.randomUUID().slice(0, 8);
const brandKey = `qa-brand-${testUuid}`;
const modelSlug = `e2e-history-${testUuid}`;
const productUrl = `/productos/${brandKey}/${modelSlug}`;

const createdStoreIds: number[] = [];
const createdOfferIds: number[] = [];
let createdProductId: number | null = null;

test.describe("Price History Evolution Chart E2E", () => {
  test.beforeAll(async () => {
    const hasQaDb = Boolean(
      process.env.DATABASE_URL &&
      (process.env.E2E_DATABASE === "1" || process.env.DATABASE_URL.includes("soloweed_e2e"))
    );

    if (!hasQaDb) {
      return;
    }

    const safeEnv = {
      ...process.env,
      E2E_DATABASE: process.env.E2E_DATABASE ?? "1",
    };

    try {
      await withSafeE2eDatabase(
        safeEnv,
        async (databaseUrl) => {
          const { PrismaClient: Client } = await import("@prisma/client");
          return new Client({ datasources: { db: { url: databaseUrl } } });
        },
        async (prisma: PrismaClient) => {
          const now = new Date();
          const dayMs = 24 * 60 * 60 * 1000;

          // Create store 1 and track immediately
          const store1 = await prisma.store.create({
            data: {
              name: `E2E Store 1 ${testUuid}`,
              slug: `e2e-store-1-${testUuid}`,
              baseUrl: "https://store1.fake.example.test",
              platform: "Fixture",
              enabled: true,
            },
          });
          createdStoreIds.push(store1.id);

          // Create store 2 and track immediately
          const store2 = await prisma.store.create({
            data: {
              name: `E2E Store 2 ${testUuid}`,
              slug: `e2e-store-2-${testUuid}`,
              baseUrl: "https://store2.fake.example.test",
              platform: "Fixture",
              enabled: true,
            },
          });
          createdStoreIds.push(store2.id);

          // Create product and track immediately
          const product = await prisma.product.create({
            data: {
              brand: "QA Brand",
              brandKey,
              category: "Papelillos",
              modelKey: modelSlug,
              modelSlug,
              name: `QA Brand E2E History ${testUuid}`,
              normalizedName: `qa brand e2e history ${testUuid}`,
            },
          });
          createdProductId = product.id;

          // Create offer 1 and track immediately
          const offer1 = await prisma.offer.create({
            data: {
              storeId: store1.id,
              productId: product.id,
              brand: "QA Brand",
              brandKey,
              category: "Papelillos",
              title: `QA Brand E2E History Store 1 ${testUuid}`,
              normalizedTitle: `qa brand e2e history store 1 ${testUuid}`,
              price: 10000,
              inStock: true,
              lastSeenAt: now,
              url: `https://store1.fake.example.test/item-${testUuid}`,
            },
          });
          createdOfferIds.push(offer1.id);

          // Create offer 2 and track immediately
          const offer2 = await prisma.offer.create({
            data: {
              storeId: store2.id,
              productId: product.id,
              brand: "QA Brand",
              brandKey,
              category: "Papelillos",
              title: `QA Brand E2E History Store 2 ${testUuid}`,
              normalizedTitle: `qa brand e2e history store 2 ${testUuid}`,
              price: 11000,
              inStock: true,
              lastSeenAt: now,
              url: `https://store2.fake.example.test/item-${testUuid}`,
            },
          });
          createdOfferIds.push(offer2.id);

          // Insert coherent price history: -100d (anchor for 90d), -45d (in-window), -10d (in-window)
          await prisma.priceHistory.createMany({
            data: [
              { offerId: offer1.id, price: 13000, inStock: true, recordedAt: new Date(now.getTime() - 100 * dayMs) },
              { offerId: offer1.id, price: 12000, inStock: true, recordedAt: new Date(now.getTime() - 45 * dayMs) },
              { offerId: offer1.id, price: 10000, inStock: true, recordedAt: new Date(now.getTime() - 10 * dayMs) },
              { offerId: offer2.id, price: 14000, inStock: true, recordedAt: new Date(now.getTime() - 50 * dayMs) },
              { offerId: offer2.id, price: 11000, inStock: true, recordedAt: new Date(now.getTime() - 20 * dayMs) },
            ],
          });
        }
      );
    } catch (err) {
      console.error("Fixture setup failed, partial cleanup will run in afterAll:", err);
      throw err;
    }
  });

  test.afterAll(async () => {
    if (createdStoreIds.length === 0 && createdOfferIds.length === 0 && createdProductId === null) {
      return;
    }

    const safeEnv = {
      ...process.env,
      E2E_DATABASE: process.env.E2E_DATABASE ?? "1",
    };

    await withSafeE2eDatabase(
      safeEnv,
      async (databaseUrl) => {
        const { PrismaClient: Client } = await import("@prisma/client");
        return new Client({ datasources: { db: { url: databaseUrl } } });
      },
      async (prisma: PrismaClient) => {
        if (createdOfferIds.length > 0) {
          await prisma.priceHistory.deleteMany({ where: { offerId: { in: createdOfferIds } } });
          await prisma.offer.deleteMany({ where: { id: { in: createdOfferIds } } });
        }
        if (createdProductId !== null) {
          await prisma.product.deleteMany({ where: { id: createdProductId } });
        }
        if (createdStoreIds.length > 0) {
          await prisma.store.deleteMany({ where: { id: { in: createdStoreIds } } });
        }
      }
    );
  });

  test("renders accessible region, SVG curves, changes paths on 30d/90d toggle, navigates natively by keyboard, and attaches full screenshots", async ({ page }, testInfo) => {
    // 1. Avoid false skips when QA database is configured
    const hasQaDb = Boolean(
      process.env.DATABASE_URL &&
      (process.env.E2E_DATABASE === "1" || process.env.DATABASE_URL.includes("soloweed_e2e"))
    );

    if (createdOfferIds.length === 0) {
      if (hasQaDb) {
        throw new Error("QA database was configured but fixture creation produced 0 offers; false skip prevented.");
      }
      test.skip(true, "No QA database provided; skipping E2E price history test");
      return;
    }

    await page.goto(productUrl);

    // 1. Locate the accessible history region container
    const historyRegion = page.getByRole("region", { name: "Historial de precios" });
    await expect(historyRegion).toBeVisible();

    // Verify title inside the region
    await expect(historyRegion.getByRole("heading", { name: "Evolución de precios" })).toBeVisible();

    const button90 = historyRegion.getByRole("button", { name: "90 días" });
    const button30 = historyRegion.getByRole("button", { name: "30 días" });

    await expect(button90).toBeVisible();
    await expect(button30).toBeVisible();

    // 2. Default state: 90 days active
    await expect(button90).toHaveAttribute("aria-pressed", "true");
    await expect(button30).toHaveAttribute("aria-pressed", "false");

    // 3. Confirm SVG and 2 store curves are rendered before taking screenshot
    const svgSurface = historyRegion.locator("svg.recharts-surface");
    await expect(svgSurface).toBeVisible();

    const curves = historyRegion.locator(".recharts-line path.recharts-curve");
    await expect(curves).toHaveCount(2);

    // Ensure curves have rendered non-empty SVG path data (d attribute)
    await expect.poll(async () => {
      const d0 = await curves.nth(0).getAttribute("d");
      const d1 = await curves.nth(1).getAttribute("d");
      return Boolean(d0 && d0.length > 10 && d1 && d1.length > 10);
    }).toBe(true);

    // Capture initial 90d state screenshot of the ENTIRE region (header, buttons, curves, legend)
    const screenshot90 = await historyRegion.screenshot();
    await testInfo.attach("price-history-90d", { body: screenshot90, contentType: "image/png" });

    // Store 90d curve paths to verify real geometric change on toggle
    const d90Curve0 = await curves.nth(0).getAttribute("d");
    const d90Curve1 = await curves.nth(1).getAttribute("d");

    // 4. Toggle to 30 days and verify REAL change of curve paths (d attribute) via expect.poll without sleeps
    await button30.click();
    await expect(button30).toHaveAttribute("aria-pressed", "true");
    await expect(button90).toHaveAttribute("aria-pressed", "false");

    await expect.poll(async () => {
      return await curves.nth(0).getAttribute("d");
    }).not.toBe(d90Curve0);

    await expect.poll(async () => {
      return await curves.nth(1).getAttribute("d");
    }).not.toBe(d90Curve1);

    // Capture 30d state screenshot of the ENTIRE region
    const screenshot30 = await historyRegion.screenshot();
    await testInfo.attach("price-history-30d", { body: screenshot30, contentType: "image/png" });

    // 5. Native Keyboard Navigation:
    // Reach button30 via native Tab navigation (bounded traversal) without requiring click to establish focus
    // (since Safari / WebKit does not transfer focus to buttons on click).
    let reachedButton = false;
    const maxTabs = 50;

    for (let i = 0; i < maxTabs; i++) {
      const isAlreadyOn30 = await button30.evaluate((el) => document.activeElement === el);
      if (isAlreadyOn30) {
        reachedButton = true;
        break;
      }

      const isAlreadyOn90 = await button90.evaluate((el) => document.activeElement === el);
      if (isAlreadyOn90) {
        // Shift+Tab returns focus to button30
        await page.keyboard.press("Shift+Tab");
        reachedButton = await button30.evaluate((el) => document.activeElement === el);
        break;
      }

      await page.keyboard.press("Tab");
    }

    expect(reachedButton).toBe(true);
    await expect(button30).toBeFocused();

    // Tab moves focus to the adjacent control (button90)
    await page.keyboard.press("Tab");
    await expect(button90).toBeFocused();

    // Shift+Tab returns focus to button30
    await page.keyboard.press("Shift+Tab");
    await expect(button30).toBeFocused();

    // Verify button30 and button90 bounding rect and elementFromPoint: ensure controls are not covered by any overlay
    const isButton30VisibleAtCenter = await button30.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const topEl = document.elementFromPoint(cx, cy);
      return Boolean(topEl && (el.contains(topEl) || topEl === el));
    });
    expect(isButton30VisibleAtCenter).toBe(true);

    const isButton90VisibleAtCenter = await button90.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const topEl = document.elementFromPoint(cx, cy);
      return Boolean(topEl && (el.contains(topEl) || topEl === el));
    });
    expect(isButton90VisibleAtCenter).toBe(true);

    // 6. Responsive Check: verify controls and region have no horizontal overflow on mobile
    await page.setViewportSize({ width: 375, height: 667 });

    const hasHorizontalOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
    });
    expect(hasHorizontalOverflow).toBe(false);

    const regionBox = await historyRegion.boundingBox();
    expect(regionBox).not.toBeNull();
    if (regionBox) {
      expect(regionBox.width).toBeLessThanOrEqual(375);
    }
  });
});
