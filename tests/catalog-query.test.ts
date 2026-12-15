import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import {
  buildCatalogOffersBaseQuery,
  buildCatalogOffersPushdownQuery,
  buildCatalogOffersQuery,
  buildCanonicalProductIdSql,
  buildTermConditionsSql,
  fetchCatalogOffers,
  shouldUseCatalogPushdown,
  type CatalogProductAliasLink,
  type CatalogRawOffer,
} from "../src/lib/catalog-query";

describe("Catalog Query Pushdown Builder", () => {
  it("shouldUseCatalogPushdown returns false when query and brandFilter are empty", () => {
    assert.equal(shouldUseCatalogPushdown(""), false);
    assert.equal(shouldUseCatalogPushdown("   "), false);
    assert.equal(shouldUseCatalogPushdown("", null), false);
    assert.equal(shouldUseCatalogPushdown("", ""), false);
  });

  it("shouldUseCatalogPushdown returns true when query terms or brandFilter exist", () => {
    assert.equal(shouldUseCatalogPushdown("bong"), true);
    assert.equal(shouldUseCatalogPushdown("", "raw"), true);
    assert.equal(shouldUseCatalogPushdown("   bong   ", null), true);
    assert.equal(shouldUseCatalogPushdown("bong", "raw"), true);
  });

  it("buildCanonicalProductIdSql generates CASE WHEN for aliases and simple column when empty", () => {
    const emptySql = buildCanonicalProductIdSql([]);
    assert.equal(emptySql.text, '"Offer"."productId"');
    assert.deepEqual(emptySql.values, []);

    const undefSql = buildCanonicalProductIdSql(undefined);
    assert.equal(undefSql.text, '"Offer"."productId"');
    assert.deepEqual(undefSql.values, []);

    const aliasLinks: CatalogProductAliasLink[] = [
      { aliasId: 20, canonicalId: 30 },
      { aliasId: 45, canonicalId: 55 },
    ];
    const aliasSql = buildCanonicalProductIdSql(aliasLinks);
    assert.match(aliasSql.text, /CASE.*WHEN "Offer"\."productId" = \$1 THEN \$2.*WHEN "Offer"\."productId" = \$3 THEN \$4.*ELSE "Offer"\."productId" END/);
    assert.deepEqual(aliasSql.values, [20, 30, 45, 55]);
  });

  it("buildTermConditionsSql parameterizes search terms with POSITION and LOWER", () => {
    const emptyTerms = buildTermConditionsSql([]);
    assert.equal(emptyTerms.text, "");

    const termsSql = buildTermConditionsSql(["big eye", "100%"]);
    assert.match(termsSql.text, /POSITION\(LOWER\(\$1\) IN LOWER\("normalizedTitle"\)\) > 0/);
    assert.match(termsSql.text, /POSITION\(LOWER\(\$2\) IN LOWER\(COALESCE\("brand", ''\)\)\) > 0/);
    assert.match(termsSql.text, /POSITION\(LOWER\(\$3\) IN LOWER\("category"\)\) > 0/);
    assert.match(termsSql.text, /\) AND \(/);
    assert.deepEqual(termsSql.values, [
      "big eye", "big eye", "big eye",
      "100%", "100%", "100%",
    ]);
  });

  it("buildCatalogOffersBaseQuery generates category filter and ordering without CTE", () => {
    const baseQueryWithCategory = buildCatalogOffersBaseQuery("Bongs");
    assert.ok(!baseQueryWithCategory.text.includes("WITH \"EnabledOffers\""));
    assert.ok(baseQueryWithCategory.text.includes('"Offer"."category" = $1'));
    assert.deepEqual(baseQueryWithCategory.values, ["Bongs"]);
    assert.ok(baseQueryWithCategory.text.includes('ORDER BY "Offer"."inStock" DESC, "Offer"."price" ASC, "Offer"."updatedAt" DESC'));

    const baseQueryNoCategory = buildCatalogOffersBaseQuery();
    assert.ok(!baseQueryNoCategory.text.includes("WITH \"EnabledOffers\""));
    assert.deepEqual(baseQueryNoCategory.values, []);
  });

  it("buildCatalogOffersPushdownQuery generates candidate CTE with canonical expansion", () => {
    const pushdownQuery = buildCatalogOffersPushdownQuery({
      normalizedQuery: "big eye",
      selectedCategory: "Bongs",
      brandFilter: "bonglab",
      aliasLinks: [{ aliasId: 20, canonicalId: 30 }],
    });

    assert.ok(pushdownQuery.text.includes('WITH "EnabledOffers" AS'));
    assert.ok(pushdownQuery.text.includes('"CandidateOffers" AS'));
    assert.ok(pushdownQuery.text.includes('"canonicalProductId" IN'));
    assert.ok(pushdownQuery.text.includes('("canonicalProductId" IS NULL AND "id" IN'));

    // Check all bound parameters
    assert.ok(pushdownQuery.values.includes("Bongs"));
    assert.ok(pushdownQuery.values.includes("bonglab"));
    assert.ok(pushdownQuery.values.includes(20));
    assert.ok(pushdownQuery.values.includes(30));
    assert.ok(pushdownQuery.values.includes("big"));
    assert.ok(pushdownQuery.values.includes("eye"));
  });

  it("buildCatalogOffersQuery switches appropriately between base and pushdown query", () => {
    const base = buildCatalogOffersQuery({
      normalizedQuery: "",
      selectedCategory: "Papelillos",
    });
    assert.ok(!base.text.includes("WITH \"EnabledOffers\""));

    const pushdownQuery = buildCatalogOffersQuery({
      normalizedQuery: "raw",
      selectedCategory: "Papelillos",
    });
    assert.ok(pushdownQuery.text.includes("WITH \"EnabledOffers\""));

    const pushdownBrand = buildCatalogOffersQuery({
      normalizedQuery: "",
      brandFilter: "raw",
    });
    assert.ok(pushdownBrand.text.includes("WITH \"EnabledOffers\""));
  });

  it("fetchCatalogOffers executes query via database client and returns typed rows", async () => {
    const mockRows: CatalogRawOffer[] = [
      {
        id: 1,
        storeId: 1,
        productId: 10,
        url: "https://example.test/1",
        title: "RAW Classic KS",
        normalizedTitle: "raw classic ks",
        brand: "RAW",
        brandKey: "raw",
        category: "Papelillos",
        imageUrl: null,
        price: 1500,
        originalPrice: null,
        inStock: true,
        lastSeenAt: new Date("2026-11-10T10:00:00Z"),
      },
    ];

    let capturedQuery: Prisma.Sql | null = null;
    const mockDb = {
      $queryRaw: async (query: Prisma.Sql) => {
        capturedQuery = query;
        return mockRows;
      },
    };

    const results = await fetchCatalogOffers(mockDb, {
      normalizedQuery: "raw",
      selectedCategory: "Papelillos",
    });

    assert.equal(results.length, 1);
    assert.equal(results[0].title, "RAW Classic KS");
    assert.ok(capturedQuery !== null);
    assert.ok((capturedQuery as Prisma.Sql).text.includes("WITH \"EnabledOffers\""));
  });

  it("protects literal wildcards and special characters as parameters", () => {
    const specialQueries = [
      "100%",
      "special_edition",
      "pyrex 14\"",
      "test'quote",
      "'; DROP TABLE fake;--",
    ];

    for (const query of specialQueries) {
      const q = buildCatalogOffersPushdownQuery({
        normalizedQuery: query,
      });

      // Verify no raw string concatenation of the dangerous string in SQL text
      assert.ok(!q.text.includes("DROP TABLE"));
      assert.ok(!q.text.includes("100%"));
      assert.ok(!q.text.includes("special_edition"));

      // Verify the string is bound safely as a parameter in values
      assert.ok(q.values.some((v) => typeof v === "string" && (v.includes(query) || query.split(" ").some((t) => v === t.toLowerCase()))));
    }
  });

  it("returns exact 14 columns required by CatalogOffer in SELECT list", () => {
    const q = buildCatalogOffersPushdownQuery({
      normalizedQuery: "test",
    });

    const expectedColumns = [
      '"id"', '"storeId"', '"productId"', '"url"',
      '"title"', '"normalizedTitle"', '"brand"',
      '"brandKey"', '"category"', '"imageUrl"',
      '"price"', '"originalPrice"', '"inStock"',
      '"lastSeenAt"',
    ];

    for (const col of expectedColumns) {
      assert.ok(q.text.includes(col), `Expected column ${col} in pushdown SQL text`);
    }
  });
});
