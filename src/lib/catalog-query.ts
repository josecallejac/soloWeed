import { Prisma } from "@prisma/client";
import { getSearchTerms } from "@/lib/catalog-search";

export type CatalogProductAliasLink = {
  aliasId: number;
  canonicalId: number;
};

export type CatalogOffersQueryParams = {
  normalizedQuery: string;
  selectedCategory?: string;
  brandFilter?: string;
  aliasLinks?: CatalogProductAliasLink[];
  curatedOnly?: boolean;
};

export type CatalogRawOffer = {
  id: number;
  storeId: number;
  productId: number | null;
  url: string;
  title: string;
  normalizedTitle: string;
  brand: string | null;
  brandKey: string | null;
  category: string;
  imageUrl: string | null;
  price: number;
  originalPrice: number | null;
  inStock: boolean;
  lastSeenAt: Date;
};

/**
 * Determines whether candidate pushdown SQL should be activated.
 * When both search terms and brand filter are empty, the base cheap query is preserved.
 */
export function shouldUseCatalogPushdown(normalizedQuery: string, brandFilter?: string | null): boolean {
  const terms = getSearchTerms(normalizedQuery);
  const hasBrand = Boolean(brandFilter && brandFilter.trim());
  return terms.length > 0 || hasBrand;
}

/**
 * Builds the SQL expression for the canonical product ID, remapping editorial aliases in SQL.
 */
export function buildCanonicalProductIdSql(aliasLinks?: CatalogProductAliasLink[]): Prisma.Sql {
  if (!aliasLinks || aliasLinks.length === 0) {
    return Prisma.sql`"Offer"."productId"`;
  }
  const whenClauses = aliasLinks.map(
    (link) => Prisma.sql`WHEN "Offer"."productId" = ${link.aliasId} THEN ${link.canonicalId}`
  );
  return Prisma.sql`CASE ${Prisma.join(whenClauses, " ")} ELSE "Offer"."productId" END`;
}

/**
 * Builds SQL conditions for a list of search terms.
 * Each term must appear in normalizedTitle, brand, or category.
 * Uses POSITION with LOWER to guarantee case-insensitive literal substring search
 * without wildcard interpretation for '%' or '_'.
 */
export function buildTermConditionsSql(terms: string[]): Prisma.Sql {
  if (terms.length === 0) {
    return Prisma.empty;
  }
  const clauses = terms.map((term) => {
    const lowerTerm = term.toLowerCase();
    return Prisma.sql`(
      POSITION(LOWER(${lowerTerm}) IN LOWER("normalizedTitle")) > 0
      OR POSITION(LOWER(${lowerTerm}) IN LOWER(COALESCE("brand", ''))) > 0
      OR POSITION(LOWER(${lowerTerm}) IN LOWER("category")) > 0
    )`;
  });
  return Prisma.join(clauses, " AND ");
}

/**
 * Builds the pushdown SQL query that selects candidate offers and expands all enabled
 * offers belonging to the matching canonical products.
 */
export function buildCatalogOffersPushdownQuery(params: CatalogOffersQueryParams): Prisma.Sql {
  const { normalizedQuery, selectedCategory, brandFilter, aliasLinks, curatedOnly = false } = params;
  const terms = getSearchTerms(normalizedQuery);
  const canonicalProductSql = buildCanonicalProductIdSql(aliasLinks);
  const categoryFilterSql = selectedCategory
    ? Prisma.sql`AND "Offer"."category" = ${selectedCategory}`
    : Prisma.empty;
  const curatedFilterSql = curatedOnly
    ? Prisma.sql`AND "Offer"."productId" IS NOT NULL`
    : Prisma.empty;

  const candidateConditions: Prisma.Sql[] = [];
  if (brandFilter && brandFilter.trim()) {
    candidateConditions.push(Prisma.sql`"brandKey" = ${brandFilter.trim()}`);
  }
  if (terms.length > 0) {
    candidateConditions.push(buildTermConditionsSql(terms));
  }

  const candidateWhereSql = candidateConditions.length > 0
    ? Prisma.sql`WHERE ${Prisma.join(candidateConditions, " AND ")}`
    : Prisma.empty;

  return Prisma.sql`
    WITH "EnabledOffers" AS (
      SELECT "Offer"."id", "Offer"."storeId", "Offer"."productId", "Offer"."url",
             "Offer"."title", "Offer"."normalizedTitle", "Offer"."brand",
             "Offer"."brandKey", "Offer"."category", "Offer"."imageUrl",
             "Offer"."price", "Offer"."originalPrice", "Offer"."inStock",
             "Offer"."lastSeenAt", "Offer"."updatedAt",
             ${canonicalProductSql} AS "canonicalProductId"
      FROM "Offer"
      LEFT JOIN "Store" ON "Offer"."storeId" = "Store"."id"
      WHERE "Store"."enabled" = true ${curatedFilterSql} ${categoryFilterSql}
    ),
    "CandidateOffers" AS (
      SELECT "id", "canonicalProductId"
      FROM "EnabledOffers"
      ${candidateWhereSql}
    )
    SELECT "id", "storeId", "productId", "url",
           "title", "normalizedTitle", "brand",
           "brandKey", "category", "imageUrl",
           "price", "originalPrice", "inStock",
           "lastSeenAt"
    FROM "EnabledOffers"
    WHERE
      ("canonicalProductId" IS NOT NULL AND "canonicalProductId" IN (
        SELECT "canonicalProductId" FROM "CandidateOffers" WHERE "canonicalProductId" IS NOT NULL
      ))
      OR ("canonicalProductId" IS NULL AND "id" IN (
        SELECT "id" FROM "CandidateOffers"
      ))
    ORDER BY "inStock" DESC, "price" ASC, "updatedAt" DESC
  `;
}

/**
 * Builds the base cheap query for empty search / empty brand filter.
 */
export function buildCatalogOffersBaseQuery(selectedCategory?: string, curatedOnly = false): Prisma.Sql {
  const categoryFilterSql = selectedCategory
    ? Prisma.sql`AND "Offer"."category" = ${selectedCategory}`
    : Prisma.empty;
  const curatedFilterSql = curatedOnly
    ? Prisma.sql`AND "Offer"."productId" IS NOT NULL`
    : Prisma.empty;

  return Prisma.sql`
    SELECT "Offer"."id", "Offer"."storeId", "Offer"."productId", "Offer"."url",
           "Offer"."title", "Offer"."normalizedTitle", "Offer"."brand",
           "Offer"."brandKey", "Offer"."category", "Offer"."imageUrl",
           "Offer"."price", "Offer"."originalPrice", "Offer"."inStock",
           "Offer"."lastSeenAt"
    FROM "Offer"
    LEFT JOIN "Store" ON "Offer"."storeId" = "Store"."id"
    WHERE "Store"."enabled" = true ${curatedFilterSql} ${categoryFilterSql}
    ORDER BY "Offer"."inStock" DESC, "Offer"."price" ASC, "Offer"."updatedAt" DESC
  `;
}

/**
 * Builds either the pushdown query or the base query depending on whether
 * search terms or brand filter are present.
 */
export function buildCatalogOffersQuery(params: CatalogOffersQueryParams): Prisma.Sql {
  if (shouldUseCatalogPushdown(params.normalizedQuery, params.brandFilter)) {
    return buildCatalogOffersPushdownQuery(params);
  }
  return buildCatalogOffersBaseQuery(params.selectedCategory, params.curatedOnly);
}

/**
 * Executes the catalog offers query using the provided Prisma client.
 */
export async function fetchCatalogOffers(
  db: { $queryRaw: (query: Prisma.Sql) => Promise<unknown> },
  params: CatalogOffersQueryParams
): Promise<CatalogRawOffer[]> {
  const query = buildCatalogOffersQuery(params);
  const rows = await db.$queryRaw(query);
  return rows as CatalogRawOffer[];
}

