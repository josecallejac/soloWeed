import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { summarizeProductDetailOffers } from "../src/lib/product-detail-summary";
import { getCatalogFreshnessState } from "../src/lib/catalog-freshness";

const NOW = new Date("2026-11-02T12:00:00Z");
const OLD = new Date("2026-10-01T12:00:00Z");
const offer = (storeId: number, price: number, lastSeenAt = NOW, enabled = true, inStock = true) => ({
  storeId, price, lastSeenAt, inStock, store: { enabled },
});

describe("product detail prices and freshness", () => {
  it("does not let a newly checked higher price rejuvenate the displayed minimum", () => {
    const summary = summarizeProductDetailOffers([offer(1, 1000, OLD), offer(2, 2000)]);
    assert.equal(summary.minPrice, 1000);
    assert.equal(summary.priceLastSeenAt?.toISOString(), OLD.toISOString());
    assert.equal(getCatalogFreshnessState(summary.priceLastSeenAt, NOW), "stale");
  });

  it("excludes disabled stores from prices, freshness and coverage while retaining a single active offer", () => {
    const summary = summarizeProductDetailOffers([offer(1, 100, NOW, false), offer(2, 2000, OLD)]);
    assert.equal(summary.minPrice, 2000);
    assert.equal(summary.maxPrice, 2000);
    assert.equal(summary.storeCount, 1);
    assert.equal(summary.hasInStockPrice, true);
    assert.equal(summary.priceLastSeenAt?.toISOString(), OLD.toISOString());
  });

  it("uses the newest valid observation tied at the in-stock minimum", () => {
    const summary = summarizeProductDetailOffers([offer(1, 1000, OLD), offer(2, 1000), offer(3, 1000, new Date(NaN))]);
    assert.equal(summary.priceLastSeenAt?.toISOString(), NOW.toISOString());
  });

  it("keeps an out-of-stock price informational without calling it verified", () => {
    const summary = summarizeProductDetailOffers([offer(1, 500, NOW, true, false)]);
    assert.equal(summary.minPrice, 500);
    assert.equal(summary.hasInStockPrice, false);
    assert.equal(summary.priceLastSeenAt, null);
    assert.equal(getCatalogFreshnessState(summary.priceLastSeenAt, NOW), "unknown");
  });

  it("returns no advertised price or verification when all stores are disabled", () => {
    const summary = summarizeProductDetailOffers([offer(1, 500, NOW, false)]);
    assert.equal(summary.minPrice, undefined);
    assert.equal(summary.maxPrice, undefined);
    assert.equal(summary.storeCount, 0);
    assert.equal(summary.priceLastSeenAt, null);
  });
});
