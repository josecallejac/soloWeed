import { prisma } from "./prisma";
import { DEFAULT_CATALOG_FRESHNESS_HOURS } from "./catalog-freshness";
import {
  buildCatalogFreshnessCoverage,
  parseCatalogMinFreshPercent,
  type CatalogFreshness,
  type StoreFreshnessAggregate,
} from "./catalog-freshness-coverage";

export type { CatalogFreshness } from "./catalog-freshness-coverage";

type DatabaseProbe = () => Promise<unknown>;
type FreshnessProbe = (cutoff: Date, minFreshPercent: number) => Promise<CatalogFreshness>;

export type HealthStatus = {
  catalog: "empty" | "fresh" | "stale" | "unknown";
  database: "ok" | "unavailable";
  freshnessHours: number;
  lastScrapeAt: string | null;
  ok: boolean;
  release: {
    builtAt: string | null;
    sha: string | null;
  };
  staleStores: string[];
  coverage: CatalogFreshness["coverage"] | null;
};

export function getReleaseInfo() {
  const shaValue = process.env.SOLOWEED_RELEASE_SHA?.trim() || "";
  const sha = /^[0-9a-f]{7,40}$/i.test(shaValue) ? shaValue : null;
  const builtAtValue = process.env.SOLOWEED_BUILD_TIME?.trim() || null;
  const builtAt = builtAtValue && Number.isNaN(Date.parse(builtAtValue)) ? null : builtAtValue;

  return { builtAt, sha };
}

export async function getHealthStatus(
  probe: DatabaseProbe = () => prisma.$queryRaw`SELECT 1`,
  freshnessProbe: FreshnessProbe = getCatalogFreshness,
  now = new Date(),
): Promise<HealthStatus> {
  const freshnessHours = getCatalogFreshnessHours();
  const minFreshPercent = parseCatalogMinFreshPercent(process.env.CATALOG_MIN_FRESH_PERCENT);

  try {
    await probe();
    const freshness = await freshnessProbe(new Date(now.getTime() - freshnessHours * 60 * 60 * 1000), minFreshPercent);
    const catalog = getCatalogStatus(freshness);

    return {
      ok: catalog === "fresh",
      database: "ok",
      catalog,
      freshnessHours,
      lastScrapeAt: freshness.lastScrapeAt?.toISOString() ?? null,
      release: getReleaseInfo(),
      staleStores: freshness.staleStores,
      coverage: freshness.coverage,
    };
  } catch {
    return {
      ok: false,
      database: "unavailable",
      catalog: "unknown",
      freshnessHours,
      lastScrapeAt: null,
      release: getReleaseInfo(),
      staleStores: [],
      coverage: null,
    };
  }
}

export async function getCatalogFreshness(
  cutoff: Date,
  minFreshPercent = parseCatalogMinFreshPercent(process.env.CATALOG_MIN_FRESH_PERCENT),
): Promise<CatalogFreshness> {
  // Aggregate at the database: no per-store queries or full Offer-table payload.
  // The refresher works on curated offers; historical, unlinked rows do not
  // represent the public catalog's freshness. Keep empty enabled stores visible.
  const rows = await prisma.$queryRaw<StoreFreshnessAggregate[]>`
    SELECT s."id" AS "storeId", s."name",
      COUNT(o."id")::integer AS "totalOffers",
      COUNT(o."id") FILTER (WHERE o."lastSeenAt" >= ${cutoff})::integer AS "freshOffers",
      MAX(o."lastSeenAt") AS "lastSeenAt"
    FROM "Store" s
    LEFT JOIN "Offer" o ON o."storeId" = s."id" AND o."productId" IS NOT NULL
    WHERE s."enabled" = true
    GROUP BY s."id", s."name"
    ORDER BY s."name", s."id"
  `;
  return buildCatalogFreshnessCoverage(rows, minFreshPercent);
}

export function getCatalogFreshnessHours() {
  const configured = Number(process.env.CATALOG_FRESHNESS_HOURS);

  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_CATALOG_FRESHNESS_HOURS;
}

function getCatalogStatus(freshness: CatalogFreshness): HealthStatus["catalog"] {
  if (freshness.coverage.totalOffers === 0 || freshness.lastScrapeAt === null) return "empty";
  return freshness.staleStores.length > 0 ? "stale" : "fresh";
}
