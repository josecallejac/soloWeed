import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { withSafeE2eDatabase, E2eSafetyError } from "../scripts/lib/e2e-database";
import { fetchOffersPriceHistory90Days } from "../src/lib/price-history-query";
import { buildPriceHistoryChartData } from "../src/lib/price-history";

/**
 * Real PostgreSQL integration test for price history querying (BM09 - R2/R3).
 *
 * Requirements:
 * 1. Must be executed with PRICE_HISTORY_DB_TEST=1.
 * 2. Uses withSafeE2eDatabase ensuring connection only to local ephemeral QA database.
 * 3. Creates and cleans up exclusively its own UUID-scoped fixtures, registering IDs immediately.
 * 4. Verifies:
 *    - 2 offers with multiple ancient records, verifying exactly 1 anchor per offer via DISTINCT ON.
 *    - Twin records with identical timestamps before cutoff resolve to the higher ID anchor (id DESC).
 *    - Twin records with identical timestamps in-window resolve in id ASC order so helper deduplicates to higher ID price.
 *    - In-window records are retrieved chronologically.
 *    - Future records (> now) are excluded.
 *    - Offers without history return empty arrays without errors.
 *    - Zero client-side deduplication / zero N+1.
 */
async function main() {
  if (process.env.PRICE_HISTORY_DB_TEST !== "1") {
    console.log("SKIP: tests/price-history.postgres.ts requiere PRICE_HISTORY_DB_TEST=1.");
    process.exit(0);
  }

  await withSafeE2eDatabase(
    process.env,
    async (databaseUrl) => {
      const { PrismaClient: Client } = await import("@prisma/client");
      return new Client({ datasources: { db: { url: databaseUrl } } });
    },
    async (prisma: PrismaClient) => {
      const testUuid = crypto.randomUUID();
      const storeSlug1 = `qa-hist-s1-${testUuid}`;
      const storeSlug2 = `qa-hist-s2-${testUuid}`;
      const productSlug = `qa-hist-prod-${testUuid}`;

      const now = new Date("2026-11-11T12:00:00.000Z");
      const nowMs = now.getTime();
      const dayMs = 24 * 60 * 60 * 1000;
      const cutoff90 = new Date(nowMs - 90 * dayMs);

      // Track IDs immediately as they are created to guarantee clean teardown on partial setup failure
      const createdStoreIds: number[] = [];
      const createdOfferIds: number[] = [];
      let productId: number | null = null;

      try {
        // Create store 1 and track immediately
        const store1 = await prisma.store.create({
          data: {
            slug: storeSlug1,
            name: `QA Store 1 ${testUuid.slice(0, 8)}`,
            baseUrl: "https://qa1.example.test",
            platform: "QA",
            enabled: true,
          },
        });
        createdStoreIds.push(store1.id);

        // Create store 2 and track immediately
        const store2 = await prisma.store.create({
          data: {
            slug: storeSlug2,
            name: `QA Store 2 ${testUuid.slice(0, 8)}`,
            baseUrl: "https://qa2.example.test",
            platform: "QA",
            enabled: true,
          },
        });
        createdStoreIds.push(store2.id);

        // Create product and track immediately
        const product = await prisma.product.create({
          data: {
            brand: "QA-Brand",
            brandKey: `qa-brand-${testUuid.slice(0, 8)}`,
            category: "Papelillos",
            modelKey: productSlug,
            modelSlug: productSlug,
            name: `QA Product ${testUuid.slice(0, 8)}`,
            normalizedName: `qa product ${testUuid.slice(0, 8)}`,
          },
        });
        productId = product.id;

        // Create offer 1 and track immediately
        const offer1 = await prisma.offer.create({
          data: {
            storeId: store1.id,
            productId: product.id,
            url: `https://qa1.example.test/product-${testUuid}`,
            title: `QA Offer 1 ${testUuid.slice(0, 8)}`,
            normalizedTitle: `qa offer 1 ${testUuid.slice(0, 8)}`,
            category: "Papelillos",
            price: 15000,
            inStock: true,
            lastSeenAt: now,
          },
        });
        createdOfferIds.push(offer1.id);

        // Create offer 2 and track immediately
        const offer2 = await prisma.offer.create({
          data: {
            storeId: store2.id,
            productId: product.id,
            url: `https://qa2.example.test/product-${testUuid}`,
            title: `QA Offer 2 ${testUuid.slice(0, 8)}`,
            normalizedTitle: `qa offer 2 ${testUuid.slice(0, 8)}`,
            category: "Papelillos",
            price: 28000,
            inStock: true,
            lastSeenAt: now,
          },
        });
        createdOfferIds.push(offer2.id);

        // Create offer 3 (no history) and track immediately
        const offer3 = await prisma.offer.create({
          data: {
            storeId: store1.id,
            productId: product.id,
            url: `https://qa1.example.test/nohistory-${testUuid}`,
            title: `QA Offer 3 NoHistory ${testUuid.slice(0, 8)}`,
            normalizedTitle: `qa offer 3 nohistory ${testUuid.slice(0, 8)}`,
            category: "Papelillos",
            price: 9000,
            inStock: true,
            lastSeenAt: now,
          },
        });
        createdOfferIds.push(offer3.id);

        // Insert historical observations for Offer 1:
        // - 200d ago ($25.000): old, superseded
        // - 150d ago ($22.000): old, superseded
        // - 120d ago twins with SAME timestamp before cutoff:
        //     Twin A ($21.000) inserted first (lower ID)
        //     Twin B ($20.000) inserted second (higher ID) -> must win anchor via DISTINCT ON id DESC!
        // - 45d ago ($18.000): in-window
        // - 10d ago twins with SAME timestamp in-window:
        //     Twin C ($16.000) inserted first (lower ID)
        //     Twin D ($15.000) inserted second (higher ID) -> output ordered id ASC, helper keeps higher ID ($15.000)!
        // - 5d in FUTURE ($10.000): future record, must NOT be returned!
        const anchorTimestamp = new Date(nowMs - 120 * dayMs);
        const inWindowTimestamp = new Date(nowMs - 10 * dayMs);

        await prisma.priceHistory.create({
          data: { offerId: offer1.id, price: 25000, inStock: true, recordedAt: new Date(nowMs - 200 * dayMs) },
        });
        await prisma.priceHistory.create({
          data: { offerId: offer1.id, price: 22000, inStock: true, recordedAt: new Date(nowMs - 150 * dayMs) },
        });
        const twinAnchorA = await prisma.priceHistory.create({
          data: { offerId: offer1.id, price: 21000, inStock: true, recordedAt: anchorTimestamp },
        });
        const twinAnchorB = await prisma.priceHistory.create({
          data: { offerId: offer1.id, price: 20000, inStock: true, recordedAt: anchorTimestamp },
        });
        assert.ok(twinAnchorB.id > twinAnchorA.id, "Twin B must have higher ID than Twin A");

        await prisma.priceHistory.create({
          data: { offerId: offer1.id, price: 18000, inStock: true, recordedAt: new Date(nowMs - 45 * dayMs) },
        });
        const twinWindowC = await prisma.priceHistory.create({
          data: { offerId: offer1.id, price: 16000, inStock: true, recordedAt: inWindowTimestamp },
        });
        const twinWindowD = await prisma.priceHistory.create({
          data: { offerId: offer1.id, price: 15000, inStock: true, recordedAt: inWindowTimestamp },
        });
        assert.ok(twinWindowD.id > twinWindowC.id, "Twin D must have higher ID than Twin C");

        await prisma.priceHistory.create({
          data: { offerId: offer1.id, price: 10000, inStock: true, recordedAt: new Date(nowMs + 5 * dayMs) },
        });

        // Insert historical observations for Offer 2:
        // - 180d ago ($35.000): old, superseded
        // - 95d ago ($32.000): exact anchor for Offer 2 (< 90d)
        // - exactly cutoff 90d ago ($30.000): boundary inclusive in-window
        // - 30d ago ($28.000): in-window
        await prisma.priceHistory.createMany({
          data: [
            { offerId: offer2.id, price: 35000, inStock: true, recordedAt: new Date(nowMs - 180 * dayMs) },
            { offerId: offer2.id, price: 32000, inStock: true, recordedAt: new Date(nowMs - 95 * dayMs) },
            { offerId: offer2.id, price: 30000, inStock: true, recordedAt: cutoff90 },
            { offerId: offer2.id, price: 28000, inStock: true, recordedAt: new Date(nowMs - 30 * dayMs) },
          ],
        });

        // Query price history using the real DISTINCT ON parameterized query
        const historyMap = await fetchOffersPriceHistory90Days(prisma, createdOfferIds, { now, windowDays: 90 });

        // Verify Offer 1
        const rows1 = historyMap.get(offer1.id);
        assert.ok(rows1, "Offer 1 must be present in map");
        // Anchor (1) + in-window 45d (1) + in-window twins 10d (2) = 4 rows
        assert.equal(rows1.length, 4, "Offer 1 must return 4 rows (1 anchor + 3 in-window)");

        // 1. Verify anchor: DISTINCT ON picked Twin B (higher ID) with price $20.000
        assert.equal(rows1[0].id, twinAnchorB.id, "Anchor must be Twin B with higher ID");
        assert.equal(rows1[0].price, 20000, "Offer 1 anchor must be $20.000 (Twin B)");

        // 2. Verify in-window:
        assert.equal(rows1[1].price, 18000, "Offer 1 in-window 45d must be $18.000");

        // 3. Verify in-window twins order (id ASC): Twin C then Twin D
        assert.equal(rows1[2].id, twinWindowC.id, "Twin C with lower ID arrives first");
        assert.equal(rows1[2].price, 16000);
        assert.equal(rows1[3].id, twinWindowD.id, "Twin D with higher ID arrives second");
        assert.equal(rows1[3].price, 15000);

        // Exclusions verified:
        assert.ok(!rows1.some((r) => r.price === 25000 || r.price === 22000), "Ancient superseded rows must be excluded");
        assert.ok(!rows1.some((r) => r.id === twinAnchorA.id), "Twin A (lower ID anchor) must be excluded by DISTINCT ON");
        assert.ok(!rows1.some((r) => r.price === 10000), "Future row must be excluded");

        // 4. Verify helper integration: buildPriceHistoryChartData preserves Twin D ($15.000) deterministically
        const chartResult = buildPriceHistoryChartData({
          stores: [
            {
              storeName: "QA Store 1",
              currentPrice: 15000,
              lastSeenAt: now,
              histories: rows1.map((r) => ({ price: r.price, recordedAt: r.recordedAt })),
            },
          ],
          windowDays: 90,
          now,
        });

        const pointAt10d = chartResult.chartData.find((p) => p.time === inWindowTimestamp.getTime());
        assert.ok(pointAt10d, "Point at 10d must exist in chart data");
        assert.equal(pointAt10d["QA Store 1"], 15000, "Helper must deterministically preserve Twin D ($15.000)");

        // Verify Offer 2
        const rows2 = historyMap.get(offer2.id);
        assert.ok(rows2, "Offer 2 must be present in map");
        assert.equal(rows2.length, 3, "Offer 2 must return exactly 3 rows (1 anchor + 2 in-window)");
        assert.equal(rows2[0].price, 32000, "Offer 2 anchor must be $32.000 (95d ago)");
        assert.equal(rows2[1].price, 30000, "Offer 2 at cutoff boundary must be $30.000");
        assert.equal(rows2[2].price, 28000, "Offer 2 in-window 30d must be $28.000");
        assert.ok(!rows2.some((r) => r.price === 35000), "Ancient superseded row (180d) must be excluded");

        // Verify Offer 3 (no history)
        const rows3 = historyMap.get(offer3.id);
        assert.ok(rows3, "Offer 3 must be present in map");
        assert.equal(rows3.length, 0, "Offer 3 without history must return empty array");

        console.log("PASS: tests/price-history.postgres.ts verified successfully on QA PostgreSQL database.");
      } finally {
        // Clean up exclusively created fixtures even on partial setup failure
        if (createdOfferIds.length > 0) {
          await prisma.priceHistory.deleteMany({ where: { offerId: { in: createdOfferIds } } });
          await prisma.offer.deleteMany({ where: { id: { in: createdOfferIds } } });
        }
        if (productId !== null) {
          await prisma.product.deleteMany({ where: { id: productId } });
        }
        if (createdStoreIds.length > 0) {
          await prisma.store.deleteMany({ where: { id: { in: createdStoreIds } } });
        }
      }
    }
  );
}

main().catch((err) => {
  console.error("FAIL:", err instanceof E2eSafetyError ? err.message : err);
  process.exit(1);
});
