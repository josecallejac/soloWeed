import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import { PrismaClient } from "@prisma/client";
import { withSafeE2eDatabase } from "../scripts/lib/e2e-database";
import {
  buildCatalogOffersQuery,
  type CatalogProductAliasLink,
  type CatalogRawOffer,
} from "../src/lib/catalog-query";

/**
 * Opt-in PostgreSQL integration test for BM07 pushdown queries.
 * Excluded from standard 'npm test' suite (named .postgres.ts instead of .test.ts).
 * Runs only when CATALOG_QUERY_DB_TEST=1 on isolated disposable PostgreSQL QA database.
 */
const suite = process.env.CATALOG_QUERY_DB_TEST === "1" ? describe : describe.skip;

type Db = PrismaClient;

type TestFixture = {
  key: string;
  stores: Array<{ id: number; slug: string; enabled: boolean }>;
  products: Array<{ id: number; brandKey: string | null; modelSlug: string | null }>;
  offers: Array<{ id: number; title: string; productId: number | null; storeId: number }>;
  aliasLinks: CatalogProductAliasLink[];
};

async function withCatalogFixture(work: (db: Db, fixture: TestFixture) => Promise<void>) {
  await withSafeE2eDatabase(process.env, (url) => new PrismaClient({ datasources: { db: { url } } }), async (db) => {
    // Unique UUID key with .example.test suffix
    const key = `catalog-qa-${randomUUID()}.example.test`;
    const createdStoreIds: number[] = [];
    const createdProductIds: number[] = [];
    const createdOfferIds: number[] = [];

    try {
      // 1. Create stores (4 enabled, 1 disabled)
      const stores = [];
      for (let i = 0; i < 4; i++) {
        const store = await db.store.create({
          data: {
            slug: `${key}-store-${i}`,
            name: `QA Store ${i} (${key})`,
            baseUrl: `https://${key}.invalid/${i}`,
            platform: "Fixture",
            enabled: true,
          },
        });
        createdStoreIds.push(store.id);
        stores.push(store);
      }
      const disabledStore = await db.store.create({
        data: {
          slug: `${key}-store-disabled`,
          name: `QA Disabled Store (${key})`,
          baseUrl: `https://${key}.invalid/disabled`,
          platform: "Fixture",
          enabled: false,
        },
      });
      createdStoreIds.push(disabledStore.id);
      stores.push(disabledStore);

      // 2. Create products:
      // Product A (id: productA.id) - 4 offers across 4 enabled stores
      const productA = await db.product.create({
        data: {
          name: `Product Big Eye ${key}`,
          normalizedName: `product big eye ${key}`,
          brand: "BongLab",
          brandKey: `bonglab-${key}`,
          modelKey: `big-eye-${key}`,
          modelSlug: `big-eye-${key}`,
          category: "Bongs",
          imageUrl: null,
        },
      });
      createdProductIds.push(productA.id);

      // Product B (alias) & Product C (canonical)
      const productB = await db.product.create({
        data: {
          name: `Cabo Clear Gear Heavy ${key}`,
          normalizedName: `cabo clear gear heavy ${key}`,
          brand: "Cabo",
          brandKey: `cabo-${key}`,
          modelKey: `clear-gear-heavy-${key}`,
          modelSlug: `clear-gear-heavy-${key}`,
          category: "Bongs",
          imageUrl: null,
        },
      });
      createdProductIds.push(productB.id);

      const productC = await db.product.create({
        data: {
          name: `Cabo Gear Heavy ${key}`,
          normalizedName: `cabo gear heavy ${key}`,
          brand: "Cabo",
          brandKey: `cabo-${key}`,
          modelKey: `gear-heavy-${key}`,
          modelSlug: `gear-heavy-${key}`,
          category: "Bongs",
          imageUrl: null,
        },
      });
      createdProductIds.push(productC.id);

      const aliasLinks: CatalogProductAliasLink[] = [
        { aliasId: productB.id, canonicalId: productC.id },
      ];

      // 3. Create offers:
      const offers = [];

      // Offers for Product A (4 stores: store 0 & 1 have 'big eye' in title, store 2 & 3 do not)
      const o1 = await db.offer.create({
        data: {
          storeId: stores[0].id,
          productId: productA.id,
          url: `https://${key}.invalid/offer-1`,
          title: `BongLab Big Eye 30cm ${key}`,
          normalizedTitle: `bonglab big eye 30cm ${key}`,
          brand: "BongLab",
          brandKey: `bonglab-${key}`,
          category: "Bongs",
          price: 25000,
          inStock: true,
        },
      });
      createdOfferIds.push(o1.id);
      offers.push(o1);

      const o2 = await db.offer.create({
        data: {
          storeId: stores[1].id,
          productId: productA.id,
          url: `https://${key}.invalid/offer-2`,
          title: `Bong Big Eye Bonglab ${key}`,
          normalizedTitle: `bong big eye bonglab ${key}`,
          brand: "BongLab",
          brandKey: `bonglab-${key}`,
          category: "Bongs",
          price: 27000,
          inStock: true,
        },
      });
      createdOfferIds.push(o2.id);
      offers.push(o2);

      const o3 = await db.offer.create({
        data: {
          storeId: stores[2].id,
          productId: productA.id,
          url: `https://${key}.invalid/offer-3`,
          title: `Bong de Vidrio 30cm ${key}`, // DOES NOT contain "big eye"
          normalizedTitle: `bong de vidrio 30cm ${key}`,
          brand: "BongLab",
          brandKey: `bonglab-${key}`,
          category: "Bongs",
          price: 26000,
          inStock: true,
        },
      });
      createdOfferIds.push(o3.id);
      offers.push(o3);

      const o4 = await db.offer.create({
        data: {
          storeId: stores[3].id,
          productId: productA.id,
          url: `https://${key}.invalid/offer-4`,
          title: `Pipa de agua pyrex ${key}`, // DOES NOT contain "big eye" or "BongLab"
          normalizedTitle: `pipa de agua pyrex ${key}`,
          brand: null,
          brandKey: null,
          category: "Bongs",
          price: 28000,
          inStock: false,
        },
      });
      createdOfferIds.push(o4.id);
      offers.push(o4);

      // Offer for alias Product B
      const o5 = await db.offer.create({
        data: {
          storeId: stores[0].id,
          productId: productB.id,
          url: `https://${key}.invalid/offer-5`,
          title: `Cabo Clear Gear Heavy ${key}`,
          normalizedTitle: `cabo clear gear heavy ${key}`,
          brand: "Cabo",
          brandKey: `cabo-${key}`,
          category: "Bongs",
          price: 35000,
          inStock: true,
        },
      });
      createdOfferIds.push(o5.id);
      offers.push(o5);

      // Offer for canonical Product C
      const o6 = await db.offer.create({
        data: {
          storeId: stores[1].id,
          productId: productC.id,
          url: `https://${key}.invalid/offer-6`,
          title: `Cabo Gear Heavy 30cm ${key}`,
          normalizedTitle: `cabo gear heavy 30cm ${key}`,
          brand: "Cabo",
          brandKey: `cabo-${key}`,
          category: "Bongs",
          price: 34000,
          inStock: true,
        },
      });
      createdOfferIds.push(o6.id);
      offers.push(o6);

      // Uncurated offer with literal wildcard character "%"
      const o7 = await db.offer.create({
        data: {
          storeId: stores[0].id,
          productId: null,
          url: `https://${key}.invalid/offer-7`,
          title: `Pipa Vidrio 100% Borosilicato ${key}`,
          normalizedTitle: `pipa vidrio 100% borosilicato ${key}`,
          brand: null,
          brandKey: null,
          category: "Pipas",
          price: 8000,
          inStock: true,
        },
      });
      createdOfferIds.push(o7.id);
      offers.push(o7);

      const o8 = await db.offer.create({
        data: {
          storeId: stores[1].id,
          productId: null,
          url: `https://${key}.invalid/offer-8`,
          title: `Pipa 1000 Vidrio generica ${key}`,
          normalizedTitle: `pipa 1000 vidrio generica ${key}`,
          brand: null,
          brandKey: null,
          category: "Pipas",
          price: 7000,
          inStock: true,
        },
      });
      createdOfferIds.push(o8.id);
      offers.push(o8);

      // Offers for literal underscore tests
      const o9 = await db.offer.create({
        data: {
          storeId: stores[0].id,
          productId: null,
          url: `https://${key}.invalid/offer-9`,
          title: `Pipa especial_edition ${key}`,
          normalizedTitle: `pipa especial_edition ${key}`,
          brand: null,
          brandKey: null,
          category: "Pipas",
          price: 9000,
          inStock: true,
        },
      });
      createdOfferIds.push(o9.id);
      offers.push(o9);

      const o10 = await db.offer.create({
        data: {
          storeId: stores[1].id,
          productId: null,
          url: `https://${key}.invalid/offer-10`,
          title: `Pipa especial-edition ${key}`,
          normalizedTitle: `pipa especial-edition ${key}`,
          brand: null,
          brandKey: null,
          category: "Pipas",
          price: 9500,
          inStock: true,
        },
      });
      createdOfferIds.push(o10.id);
      offers.push(o10);

      // Offer from disabled store
      const oDisabled = await db.offer.create({
        data: {
          storeId: disabledStore.id,
          productId: productA.id,
          url: `https://${key}.invalid/offer-disabled`,
          title: `BongLab Big Eye Barato ${key}`,
          normalizedTitle: `bonglab big eye barato ${key}`,
          brand: "BongLab",
          brandKey: `bonglab-${key}`,
          category: "Bongs",
          price: 10000,
          inStock: true,
        },
      });
      createdOfferIds.push(oDisabled.id);
      offers.push(oDisabled);

      const fixture: TestFixture = {
        key,
        stores,
        products: [productA, productB, productC],
        offers,
        aliasLinks,
      };

      await work(db, fixture);
    } finally {
      // Isolated cleanup strictly of own created IDs, preserving seed & other fixtures
      if (createdOfferIds.length > 0) {
        await db.offer.deleteMany({ where: { id: { in: createdOfferIds } } });
      }
      if (createdProductIds.length > 0) {
        await db.product.deleteMany({ where: { id: { in: createdProductIds } } });
      }
      if (createdStoreIds.length > 0) {
        await db.store.deleteMany({ where: { id: { in: createdStoreIds } } });
      }
    }
  });
}

suite("Catalog Query Pushdown on PostgreSQL QA", () => {
  it("expands all 4 enabled offers of product when only 2 offers match search query", async () => {
    await withCatalogFixture(async (db, f) => {
      const querySql = buildCatalogOffersQuery({
        normalizedQuery: "big eye",
        selectedCategory: "Bongs",
        aliasLinks: f.aliasLinks,
      });

      const rows = (await db.$queryRaw(querySql)) as CatalogRawOffer[];
      const fixtureOfferIds = new Set(f.offers.map((o) => o.id));
      const returnedFixtureOffers = rows.filter((r) => fixtureOfferIds.has(r.id));

      // Offers 1, 2, 3, 4 must all be returned; disabled offer must NOT be returned
      const returnedIds = returnedFixtureOffers.map((r) => r.id).sort((a, b) => a - b);
      assert.deepEqual(returnedIds, [f.offers[0].id, f.offers[1].id, f.offers[2].id, f.offers[3].id]);
    });
  });

  it("remaps editorial alias to canonical product and returns both offers", async () => {
    await withCatalogFixture(async (db, f) => {
      const querySql = buildCatalogOffersQuery({
        normalizedQuery: "clear",
        selectedCategory: "Bongs",
        aliasLinks: f.aliasLinks,
      });

      const rows = (await db.$queryRaw(querySql)) as CatalogRawOffer[];
      const fixtureOfferIds = new Set(f.offers.map((o) => o.id));
      const returnedFixtureOffers = rows.filter((r) => fixtureOfferIds.has(r.id));

      const returnedIds = returnedFixtureOffers.map((r) => r.id).sort((a, b) => a - b);
      // Both Offer 5 (alias) and Offer 6 (canonical) must be returned
      assert.deepEqual(returnedIds, [f.offers[4].id, f.offers[5].id]);
    });
  });

  it("matches literal '%' without treating it as SQL wildcard", async () => {
    await withCatalogFixture(async (db, f) => {
      const querySql = buildCatalogOffersQuery({
        normalizedQuery: "100%",
        selectedCategory: "Pipas",
        aliasLinks: f.aliasLinks,
      });

      const rows = (await db.$queryRaw(querySql)) as CatalogRawOffer[];
      const fixtureOfferIds = new Set(f.offers.map((o) => o.id));
      const returnedFixtureOffers = rows.filter((r) => fixtureOfferIds.has(r.id));

      const returnedIds = returnedFixtureOffers.map((r) => r.id);
      // Must match only Offer 7 (100% Borosilicato) and NOT Offer 8 (1000 Vidrio)
      assert.deepEqual(returnedIds, [f.offers[6].id]);
    });
  });

  it("excludes offers from disabled stores", async () => {
    await withCatalogFixture(async (db, f) => {
      const querySql = buildCatalogOffersQuery({
        normalizedQuery: "barato",
        aliasLinks: f.aliasLinks,
      });

      const rows = (await db.$queryRaw(querySql)) as CatalogRawOffer[];
      const fixtureOfferIds = new Set(f.offers.map((o) => o.id));
      const returnedFixtureOffers = rows.filter((r) => fixtureOfferIds.has(r.id));

      // The only offer matching "barato" is from the disabled store; it must be excluded
      assert.equal(returnedFixtureOffers.length, 0);
    });
  });

  it("matches multi-term queries split across brand, category, and title", async () => {
    await withCatalogFixture(async (db, f) => {
      // "bonglab" in brand, "bongs" in category, "30cm" in title
      const querySql = buildCatalogOffersQuery({
        normalizedQuery: "bonglab bongs 30cm",
        aliasLinks: f.aliasLinks,
      });

      const rows = (await db.$queryRaw(querySql)) as CatalogRawOffer[];
      const fixtureOfferIds = new Set(f.offers.map((o) => o.id));
      const returnedFixtureOffers = rows.filter((r) => fixtureOfferIds.has(r.id));

      // Matches Product A and expands all 4 enabled offers
      const returnedIds = returnedFixtureOffers.map((r) => r.id).sort((a, b) => a - b);
      assert.deepEqual(returnedIds, [f.offers[0].id, f.offers[1].id, f.offers[2].id, f.offers[3].id]);
    });
  });

  it("filters by brandKey and expands complete product offers including offers with null brandKey", async () => {
    await withCatalogFixture(async (db, f) => {
      const querySql = buildCatalogOffersQuery({
        normalizedQuery: "",
        brandFilter: `bonglab-${f.key}`,
        aliasLinks: f.aliasLinks,
      });

      const rows = (await db.$queryRaw(querySql)) as CatalogRawOffer[];
      const fixtureOfferIds = new Set(f.offers.map((o) => o.id));
      const returnedFixtureOffers = rows.filter((r) => fixtureOfferIds.has(r.id));

      // Must expand all 4 offers of Product A, including Offer 4 which has null brandKey in the database
      const returnedIds = returnedFixtureOffers.map((r) => r.id).sort((a, b) => a - b);
      assert.deepEqual(returnedIds, [f.offers[0].id, f.offers[1].id, f.offers[2].id, f.offers[3].id]);
    });
  });

  it("matches literal underscore and safely handles quotes without wildcard or syntax error", async () => {
    await withCatalogFixture(async (db, f) => {
      // 1. Literal underscore: "especial_edition" should match only Offer 9 and NOT Offer 10 ("especial-edition")
      const queryUnderscore = buildCatalogOffersQuery({
        normalizedQuery: "especial_edition",
        selectedCategory: "Pipas",
        aliasLinks: f.aliasLinks,
      });

      const rowsUnderscore = (await db.$queryRaw(queryUnderscore)) as CatalogRawOffer[];
      const fixtureOfferIds = new Set(f.offers.map((o) => o.id));
      const returnedUnderscore = rowsUnderscore.filter((r) => fixtureOfferIds.has(r.id));
      assert.deepEqual(returnedUnderscore.map((r) => r.id), [f.offers[8].id]);

      // 2. Quote and SQL injection string: must execute safely as a parameter with 0 syntax errors
      const queryQuote = buildCatalogOffersQuery({
        normalizedQuery: "'; DROP TABLE fake;--",
        aliasLinks: f.aliasLinks,
      });

      const rowsQuote = (await db.$queryRaw(queryQuote)) as CatalogRawOffer[];
      assert.ok(Array.isArray(rowsQuote));
      assert.equal(rowsQuote.filter((r) => fixtureOfferIds.has(r.id)).length, 0);
    });
  });

  it("preserves ordering (inStock DESC, price ASC) and exact 14 columns of the contract", async () => {
    await withCatalogFixture(async (db, f) => {
      const querySql = buildCatalogOffersQuery({
        normalizedQuery: "big eye",
        selectedCategory: "Bongs",
        aliasLinks: f.aliasLinks,
      });

      const rows = (await db.$queryRaw(querySql)) as CatalogRawOffer[];
      const fixtureOfferIds = new Set(f.offers.map((o) => o.id));
      const returned = rows.filter((r) => fixtureOfferIds.has(r.id));

      // 1. Order verification: inStock true comes before inStock false
      const inStockList = returned.map((r) => r.inStock);
      assert.deepEqual(inStockList, [true, true, true, false]);

      // 2. Price asc among inStock true: 25000, 26000, 27000
      const inStockPrices = returned.filter((r) => r.inStock).map((r) => r.price);
      assert.deepEqual(inStockPrices, [25000, 26000, 27000]);

      // 3. Exact 14 columns contract verification
      const requiredColumns: Array<keyof CatalogRawOffer> = [
        "id", "storeId", "productId", "url",
        "title", "normalizedTitle", "brand",
        "brandKey", "category", "imageUrl",
        "price", "originalPrice", "inStock",
        "lastSeenAt",
      ];

      for (const row of returned) {
        for (const col of requiredColumns) {
          assert.ok(col in row, `Missing column ${col} in returned row`);
        }
      }
    });
  });
});
