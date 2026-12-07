-- Manual retirement of Friendly Grow (slug: 'friendlygrow') from PostgreSQL.
--
-- SAFETY DEFAULTS:
--   - Runs inside a single transaction with short lock/statement timeouts.
--   - Takes EXCLUSIVE locks on affected tables to block concurrent writers
--     while allowing public readers (plain SELECT / ACCESS SHARE).
--   - Ends with ROLLBACK by default so running it as-is performs a full
--     transactional dry-run with pre- and post-check counts.
--
-- BEFORE APPLYING (see docs/RUNBOOK.md):
--   1. Take and verify a PostgreSQL backup.
--   2. Pause scheduled writers/scrapers/curators during the maintenance window.
--   3. Run this script as-is (with ROLLBACK) and inspect all reported counts.
--   4. Obtain explicit review and approval of the dry-run output.
--   5. Ensure scraper/app changes retiring Friendly Grow are published before
--      resuming writers.
--   6. Only then replace the final `ROLLBACK;` with `COMMIT;` to apply.
--   7. Refresh/revalidate frontend caches (and rebuild/restart web if needed).

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Block concurrent writes while keeping public read queries (ACCESS SHARE) allowed.
LOCK TABLE
  "Store",
  "Product",
  "Offer",
  "PriceHistory",
  "MatchDecision",
  "OutboundClick"
IN EXCLUSIVE MODE;

-- 1. Identify exact retiring store by slug.
CREATE TEMP TABLE retire_store ON COMMIT DROP AS
SELECT "id", "slug", "name", "baseUrl"
FROM "Store"
WHERE "slug" = 'friendlygrow';

-- 2. Capture all offers belonging to the retiring store.
CREATE TEMP TABLE retire_offers ON COMMIT DROP AS
SELECT o."id", o."storeId", o."productId", o."imageUrl"
FROM "Offer" o
JOIN retire_store rs ON rs."id" = o."storeId";

-- 3. Capture distinct products that have at least one offer from the retiring store.
CREATE TEMP TABLE retire_affected_products ON COMMIT DROP AS
SELECT DISTINCT ro."productId" AS "id"
FROM retire_offers ro
WHERE ro."productId" IS NOT NULL;

-- 4. Identify affected products that currently belong to 4+ distinct stores.
CREATE TEMP TABLE retire_previously_4plus_products ON COMMIT DROP AS
SELECT
  ap."id",
  COUNT(DISTINCT o."storeId") AS "storeCountBefore",
  COUNT(
    DISTINCT CASE
      WHEN NOT EXISTS (SELECT 1 FROM retire_store rs WHERE rs."id" = o."storeId")
      THEN o."storeId"
    END
  ) AS "storeCountAfter"
FROM retire_affected_products ap
JOIN "Offer" o ON o."productId" = ap."id"
GROUP BY ap."id"
HAVING COUNT(DISTINCT o."storeId") >= 4;

-- 5. Identify ONLY products whose last remaining offers belong to the retiring store.
--    Already-orphaned products (0 offers before retirement) are NOT in
--    retire_affected_products and are therefore preserved untouched.
CREATE TEMP TABLE retire_products_to_delete ON COMMIT DROP AS
SELECT ap."id"
FROM retire_affected_products ap
WHERE NOT EXISTS (
  SELECT 1
  FROM "Offer" o
  WHERE o."productId" = ap."id"
    AND NOT EXISTS (SELECT 1 FROM retire_store rs WHERE rs."id" = o."storeId")
);

-- 6. Identify surviving products whose Product.imageUrl must be cleared:
--    (a) any surviving product with an imageUrl hosted on exact friendlygrow.cl
--        or any subdomain of friendlygrow.cl; OR
--    (b) any surviving affected product whose imageUrl matches a retired offer
--        on the same product AND no surviving offer on that same product uses
--        the same imageUrl.
CREATE TEMP TABLE retire_affected_images ON COMMIT DROP AS
SELECT p."id"
FROM "Product" p
WHERE p."imageUrl" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM retire_products_to_delete rp
    WHERE rp."id" = p."id"
  )
  AND (
    btrim(p."imageUrl") ~* '^(https?:)?//([^/?#@]*@)?([a-z0-9-]+\.)*friendlygrow\.cl(:[0-9]+)?([/?#]|$)'
    OR (
      EXISTS (
        SELECT 1
        FROM retire_affected_products ap
        WHERE ap."id" = p."id"
      )
      AND btrim(p."imageUrl") <> ''
      AND EXISTS (
        SELECT 1
        FROM retire_offers ro
        WHERE ro."productId" = p."id"
          AND ro."imageUrl" IS NOT NULL
          AND btrim(ro."imageUrl") = btrim(p."imageUrl")
      )
      AND NOT EXISTS (
        SELECT 1
        FROM "Offer" so
        WHERE so."productId" = p."id"
          AND NOT EXISTS (SELECT 1 FROM retire_store rs WHERE rs."id" = so."storeId")
          AND so."imageUrl" IS NOT NULL
          AND btrim(so."imageUrl") = btrim(p."imageUrl")
      )
    )
  );

-- 7. Pre-mutation impact report.
SELECT
  (SELECT COUNT(*) FROM retire_store) AS stores,
  (SELECT COUNT(*) FROM retire_offers) AS offers,
  (
    SELECT COUNT(*)
    FROM "PriceHistory" ph
    WHERE EXISTS (SELECT 1 FROM retire_offers ro WHERE ro."id" = ph."offerId")
  ) AS histories,
  (
    SELECT COUNT(*)
    FROM "MatchDecision" md
    WHERE EXISTS (
      SELECT 1
      FROM retire_offers ro
      WHERE ro."id" = md."seedOfferId"
         OR ro."id" = md."candidateOfferId"
    )
  ) AS decisions,
  (
    SELECT COUNT(*)
    FROM "OutboundClick" oc
    WHERE EXISTS (SELECT 1 FROM retire_store rs WHERE rs."id" = oc."storeId")
       OR EXISTS (SELECT 1 FROM retire_offers ro WHERE ro."id" = oc."offerId")
       OR EXISTS (SELECT 1 FROM retire_products_to_delete rp WHERE rp."id" = oc."productId")
  ) AS clicks,
  (SELECT COUNT(*) FROM retire_previously_4plus_products) AS previously_4plus_groups,
  (
    SELECT COUNT(*)
    FROM retire_previously_4plus_products
    WHERE "storeCountAfter" < 4
  ) AS previously_4plus_dropping_below_4,
  (SELECT COUNT(*) FROM retire_products_to_delete) AS orphaned_products,
  (SELECT COUNT(*) FROM retire_affected_images) AS affected_images;

-- 8. Delete MatchDecision rows referencing any retiring offer (seed or candidate).
DELETE FROM "MatchDecision" md
WHERE EXISTS (
  SELECT 1
  FROM retire_offers ro
  WHERE ro."id" = md."seedOfferId"
     OR ro."id" = md."candidateOfferId"
);

-- 9. Delete OutboundClick rows for the retiring store, retiring offers, or
--    products being deleted. Surviving products/stores/offers keep their clicks.
DELETE FROM "OutboundClick" oc
WHERE EXISTS (SELECT 1 FROM retire_store rs WHERE rs."id" = oc."storeId")
   OR EXISTS (SELECT 1 FROM retire_offers ro WHERE ro."id" = oc."offerId")
   OR EXISTS (SELECT 1 FROM retire_products_to_delete rp WHERE rp."id" = oc."productId");

-- 10. Delete the Store row (cascades its Offer and PriceHistory rows via FK).
DELETE FROM "Store" s
WHERE EXISTS (SELECT 1 FROM retire_store rs WHERE rs."id" = s."id");

-- 11. Delete ONLY products whose last offers came from the retiring store.
--     Preserves surviving products (and their URLs/offers/histories) as well
--     as already-orphaned products.
DELETE FROM "Product" p
WHERE EXISTS (SELECT 1 FROM retire_products_to_delete rp WHERE rp."id" = p."id")
  AND NOT EXISTS (SELECT 1 FROM "Offer" o WHERE o."productId" = p."id");

-- 12. Clear Product.imageUrl on affected surviving products without touching
--     brandKey, modelKey, or modelSlug (product URLs stay intact).
UPDATE "Product" p
SET "imageUrl" = NULL,
    "updatedAt" = NOW()
WHERE EXISTS (SELECT 1 FROM retire_affected_images ai WHERE ai."id" = p."id");

-- 13. Post-mutation verification (all values should be 0 before COMMIT).
SELECT
  (SELECT COUNT(*) FROM "Store" WHERE "slug" = 'friendlygrow') AS remaining_stores,
  (
    SELECT COUNT(*)
    FROM "Offer" o
    WHERE EXISTS (SELECT 1 FROM retire_store rs WHERE rs."id" = o."storeId")
  ) AS remaining_offers,
  (
    SELECT COUNT(*)
    FROM "PriceHistory" ph
    WHERE EXISTS (SELECT 1 FROM retire_offers ro WHERE ro."id" = ph."offerId")
  ) AS remaining_histories,
  (
    SELECT COUNT(*)
    FROM "MatchDecision" md
    WHERE EXISTS (
      SELECT 1
      FROM retire_offers ro
      WHERE ro."id" = md."seedOfferId"
         OR ro."id" = md."candidateOfferId"
    )
  ) AS remaining_decisions,
  (
    SELECT COUNT(*)
    FROM "OutboundClick" oc
    WHERE EXISTS (SELECT 1 FROM retire_store rs WHERE rs."id" = oc."storeId")
       OR EXISTS (SELECT 1 FROM retire_offers ro WHERE ro."id" = oc."offerId")
       OR EXISTS (SELECT 1 FROM retire_products_to_delete rp WHERE rp."id" = oc."productId")
  ) AS remaining_clicks,
  (
    SELECT COUNT(*)
    FROM "Product" p
    WHERE EXISTS (SELECT 1 FROM retire_products_to_delete rp WHERE rp."id" = p."id")
  ) AS remaining_orphaned_products,
  (
    SELECT COUNT(*)
    FROM "Product" p
    WHERE p."imageUrl" IS NOT NULL
      AND (
        EXISTS (SELECT 1 FROM retire_affected_images ai WHERE ai."id" = p."id")
        OR btrim(p."imageUrl") ~* '^(https?:)?//([^/?#@]*@)?([a-z0-9-]+\.)*friendlygrow\.cl(:[0-9]+)?([/?#]|$)'
      )
  ) AS remaining_affected_images;

-- Default is ROLLBACK (safe dry-run).
-- After reviewing the output above and receiving explicit approval, replace
-- `ROLLBACK;` below with `COMMIT;` to persist the retirement.
ROLLBACK;
