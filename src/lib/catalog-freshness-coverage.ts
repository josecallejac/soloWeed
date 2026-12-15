export const DEFAULT_CATALOG_MIN_FRESH_PERCENT = 90;

export type StoreFreshnessAggregate = {
  storeId: number;
  name: string;
  totalOffers: number;
  freshOffers: number;
  lastSeenAt: Date | null;
};

export function parseCatalogMinFreshPercent(value: string | undefined) {
  const configured = Number(value);
  return Number.isFinite(configured) && configured > 0 && configured <= 100
    ? configured
    : DEFAULT_CATALOG_MIN_FRESH_PERCENT;
}

function coveragePercent(fresh: number, total: number) {
  return total > 0 ? Math.round((fresh / total) * 10_000) / 100 : 0;
}

/** Receives only enabled stores and their curated-offer aggregates. */
export function buildCatalogFreshnessCoverage(rows: readonly StoreFreshnessAggregate[], minFreshPercent: number) {
  const stores = rows.map((row) => ({
    storeId: row.storeId,
    name: row.name,
    totalOffers: row.totalOffers,
    freshOffers: row.freshOffers,
    percent: coveragePercent(row.freshOffers, row.totalOffers),
    lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
    // Readiness compares the counts, never the rounded display percentage.
    status: row.totalOffers === 0 ? "empty" as const
      : row.freshOffers * 100 >= row.totalOffers * minFreshPercent ? "fresh" as const : "stale" as const,
  }));
  const totalOffers = rows.reduce((total, row) => total + row.totalOffers, 0);
  const freshOffers = rows.reduce((total, row) => total + row.freshOffers, 0);
  const lastScrapeAt = rows.reduce<Date | null>((latest, row) => {
    return row.lastSeenAt && (!latest || row.lastSeenAt > latest) ? row.lastSeenAt : latest;
  }, null);

  return {
    lastScrapeAt,
    staleStores: stores.filter((store) => store.status !== "fresh").map((store) => store.name),
    totalStores: stores.length,
    coverage: { totalOffers, freshOffers, percent: coveragePercent(freshOffers, totalOffers), minFreshPercent, stores },
  };
}

export type CatalogFreshness = ReturnType<typeof buildCatalogFreshnessCoverage>;
