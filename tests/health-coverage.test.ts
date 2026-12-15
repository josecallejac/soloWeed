import assert from "node:assert/strict";
import { after, before, describe, it, mock } from "node:test";
import { buildCatalogFreshnessCoverage, parseCatalogMinFreshPercent, type StoreFreshnessAggregate } from "../src/lib/catalog-freshness-coverage";
import { getCatalogFreshness, getHealthStatus } from "../src/lib/health";
import { GET } from "../src/app/api/health/route";
import { prisma } from "../src/lib/prisma";

const NOW = new Date("2026-11-02T12:00:00Z");
const store = (storeId: number, totalOffers: number, freshOffers: number): StoreFreshnessAggregate => ({
  storeId, name: `Tienda ${storeId}`, totalOffers, freshOffers, lastSeenAt: totalOffers ? NOW : null,
});

describe("catalog freshness coverage", () => {
  it("rejects one fresh offer among a hundred while keeping the latest observation for diagnostics", () => {
    const result = buildCatalogFreshnessCoverage([store(1, 100, 1)], 90);
    assert.deepEqual(result.staleStores, ["Tienda 1"]);
    assert.equal(result.lastScrapeAt, NOW);
    assert.equal(result.coverage.percent, 1);
    assert.equal(result.coverage.stores[0].status, "stale");
  });

  it("accepts the exact coverage threshold and a fully fresh store", () => {
    const result = buildCatalogFreshnessCoverage([store(1, 100, 90), store(2, 100, 100)], 90);
    assert.deepEqual(result.staleStores, []);
    assert.equal(result.coverage.percent, 95);
  });

  it("cannot hide a stale small store behind a large fresh one", () => {
    const result = buildCatalogFreshnessCoverage([store(1, 1000, 1000), store(2, 10, 1)], 90);
    assert.ok(result.coverage.percent > 90);
    assert.deepEqual(result.staleStores, ["Tienda 2"]);
    assert.equal(result.coverage.totalOffers, 1010);
    assert.equal(result.coverage.freshOffers, 1001);
  });

  it("does not approve a value rounded up to the threshold", () => {
    const result = buildCatalogFreshnessCoverage([store(1, 100_000, 89_999)], 90);
    assert.equal(result.coverage.percent, 90);
    assert.equal(result.coverage.stores[0].status, "stale");
  });

  it("distinguishes an enabled store with no curated offers from a stale one", () => {
    const result = buildCatalogFreshnessCoverage([store(1, 0, 0), store(2, 10, 10)], 90);
    assert.equal(result.coverage.stores[0].status, "empty");
    assert.equal(result.coverage.stores[0].percent, 0);
    assert.deepEqual(result.staleStores, ["Tienda 1"]);
    assert.equal(result.lastScrapeAt, NOW);
  });

  it("handles no stores and no offers without inventing freshness", async () => {
    for (const rows of [[], [store(1, 0, 0)]]) {
      const result = buildCatalogFreshnessCoverage(rows, 90);
      assert.equal(result.coverage.percent, 0);
      assert.equal(result.lastScrapeAt, null);
      const status = await getHealthStatus(async () => 1, async () => result, NOW);
      assert.equal(status.catalog, "empty");
      assert.equal(status.ok, false);
    }
  });

  it("accepts configurable percentages and falls back safely for missing or invalid settings", () => {
    for (const value of [undefined, "", " ", "0", "-1", "101", "NaN", "Infinity", "abc"]) {
      assert.equal(parseCatalogMinFreshPercent(value), 90, `invalid value: ${value}`);
    }
    assert.equal(parseCatalogMinFreshPercent("100"), 100);
    assert.equal(parseCatalogMinFreshPercent("95.5"), 95.5);
    assert.equal(parseCatalogMinFreshPercent(" 80 "), 80);
  });
});

describe("health query and HTTP contract (synthetic PostgreSQL aggregates)", () => {
  const originalQuery = prisma.$queryRaw;
  const previousPercent = process.env.CATALOG_MIN_FRESH_PERCENT;
  const previousHours = process.env.CATALOG_FRESHNESS_HOURS;
  let rows = [store(1, 100, 1)];
  let unavailable = false;
  const cutoffs: Date[] = [];
  before(() => {
    process.env.CATALOG_MIN_FRESH_PERCENT = "90";
    process.env.CATALOG_FRESHNESS_HOURS = "192";
    Object.assign(prisma, { $queryRaw: mock.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      if (unavailable) throw new Error("synthetic database failure");
      const sql = strings.join("?");
      if (sql === "SELECT 1") return [{ value: 1 }];
      assert.match(sql, /LEFT JOIN "Offer" o ON o\."storeId" = s\."id" AND o\."productId" IS NOT NULL/);
      assert.match(sql, /WHERE s\."enabled" = true/);
      assert.match(sql, /FILTER \(WHERE o\."lastSeenAt" >= \?\)/);
      assert.equal(values.length, 1);
      assert.ok(values[0] instanceof Date);
      cutoffs.push(values[0]);
      return rows;
    }) });
  });
  after(() => {
    Object.assign(prisma, { $queryRaw: originalQuery });
    if (previousPercent === undefined) delete process.env.CATALOG_MIN_FRESH_PERCENT;
    else process.env.CATALOG_MIN_FRESH_PERCENT = previousPercent;
    if (previousHours === undefined) delete process.env.CATALOG_FRESHNESS_HOURS;
    else process.env.CATALOG_FRESHNESS_HOURS = previousHours;
  });

  it("aggregates curated offers of enabled stores in one parameterized query with an inclusive cutoff", async () => {
    const cutoff = new Date(NOW.getTime() - 192 * 60 * 60_000);
    const result = await getCatalogFreshness(cutoff);
    assert.equal(cutoffs.at(-1)?.toISOString(), cutoff.toISOString());
    assert.equal(result.coverage.totalOffers, 100);
    assert.equal(result.coverage.freshOffers, 1);
  });

  it("responds 503 for a partially stale catalog even though its latest offer is fresh", async () => {
    const response = await GET();
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(body.database, "ok");
    assert.equal(body.catalog, "stale");
    assert.equal(body.ok, false);
    assert.deepEqual(body.staleStores, ["Tienda 1"]);
    assert.equal(body.coverage.minFreshPercent, 90);
    assert.equal(body.coverage.percent, 1);
    assert.match(response.headers.get("Cache-Control")!, /no-store/);
  });

  it("responds 200 at the threshold and applies a changed threshold on the next request", async () => {
    rows = [store(1, 100, 90)];
    assert.equal((await GET()).status, 200);
    process.env.CATALOG_MIN_FRESH_PERCENT = "95";
    try {
      const response = await GET();
      assert.equal(response.status, 503);
      assert.equal((await response.json()).coverage.minFreshPercent, 95);
    } finally { process.env.CATALOG_MIN_FRESH_PERCENT = "90"; }
  });

  it("responds 503 with empty rather than fresh when no curated offers remain", async () => {
    rows = [store(1, 0, 0)];
    const response = await GET();
    assert.equal(response.status, 503);
    assert.equal((await response.json()).catalog, "empty");
  });

  it("reports unknown coverage on database failure, without leaking the exception", async () => {
    unavailable = true;
    try {
      const response = await GET();
      const body = await response.json();
      assert.equal(response.status, 503);
      assert.equal(body.database, "unavailable");
      assert.equal(body.catalog, "unknown");
      assert.equal(body.coverage, null);
      assert.ok(!JSON.stringify(body).includes("synthetic database failure"));
    } finally { unavailable = false; }
  });
});
