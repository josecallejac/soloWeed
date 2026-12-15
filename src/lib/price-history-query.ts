import { Prisma } from "@prisma/client";
import type { PriceHistoryRecord } from "./price-history";

export type PriceHistoryRawClient = {
  $queryRaw: <T = unknown>(query: Prisma.Sql) => Promise<T>;
};

/**
 * Loads price history for the specified offer IDs, strictly bounded to the 90-day window
 * plus at most 1 anchor record per offer (the latest record prior to the 90-day cutoff).
 *
 * Uses a single parameterized PostgreSQL query with DISTINCT ON to ensure true database-side
 * deduplication without fetching all historical records into Node.js memory.
 *
 * Employs deterministic tie-breaking (ORDER BY "offerId", "recordedAt" DESC, "id" DESC for anchors
 * and ORDER BY "recordedAt" ASC, "id" ASC for the combined output) to ensure twin records with
 * identical timestamps resolve consistently to the latest inserted ID.
 *
 * Runs without N+1 queries.
 */
export async function fetchOffersPriceHistory90Days(
  prismaClient: PriceHistoryRawClient,
  offerIds: number[],
  options?: { now?: Date; windowDays?: number }
): Promise<Map<number, PriceHistoryRecord[]>> {
  const historyMap = new Map<number, PriceHistoryRecord[]>();
  for (const id of offerIds) {
    historyMap.set(id, []);
  }

  if (!offerIds || offerIds.length === 0) {
    return historyMap;
  }

  const now = options?.now ?? new Date();
  const windowDays = options?.windowDays ?? 90;
  const cutoff = new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000);

  const query = Prisma.sql`
    WITH window_histories AS (
      SELECT
        "id",
        "offerId",
        "price",
        "originalPrice",
        "inStock",
        "recordedAt"
      FROM "PriceHistory"
      WHERE "offerId" IN (${Prisma.join(offerIds)})
        AND "recordedAt" >= ${cutoff}
        AND "recordedAt" <= ${now}
    ),
    anchors AS (
      SELECT DISTINCT ON ("offerId")
        "id",
        "offerId",
        "price",
        "originalPrice",
        "inStock",
        "recordedAt"
      FROM "PriceHistory"
      WHERE "offerId" IN (${Prisma.join(offerIds)})
        AND "recordedAt" < ${cutoff}
      ORDER BY "offerId", "recordedAt" DESC, "id" DESC
    )
    SELECT * FROM anchors
    UNION ALL
    SELECT * FROM window_histories
    ORDER BY "recordedAt" ASC, "id" ASC;
  `;

  const rows = await prismaClient.$queryRaw<PriceHistoryRecord[]>(query);

  for (const row of rows || []) {
    const list = historyMap.get(row.offerId);
    if (list) {
      list.push({
        id: Number(row.id),
        offerId: Number(row.offerId),
        price: Number(row.price),
        originalPrice: row.originalPrice !== null ? Number(row.originalPrice) : null,
        inStock: Boolean(row.inStock),
        recordedAt: row.recordedAt instanceof Date ? row.recordedAt : new Date(row.recordedAt),
      });
    }
  }

  return historyMap;
}
