import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildPaginationUrl,
  getCatalogRobotsAndCanonical,
  parseStrictPage,
} from "../src/lib/catalog-pagination";

describe("Catalog Pagination Parameter Parsing", () => {
  it("defaults to page 1 for undefined, null or empty strings", () => {
    assert.deepEqual(parseStrictPage(undefined), { ok: true, page: 1 });
    assert.deepEqual(parseStrictPage(null), { ok: true, page: 1 });
    assert.deepEqual(parseStrictPage(""), { ok: true, page: 1 });
  });

  it("parses valid positive integer page strings", () => {
    assert.deepEqual(parseStrictPage("1"), { ok: true, page: 1 });
    assert.deepEqual(parseStrictPage("2"), { ok: true, page: 2 });
    assert.deepEqual(parseStrictPage("42"), { ok: true, page: 42 });
    assert.deepEqual(parseStrictPage(" 5 "), { ok: true, page: 5 });
  });

  it("rejects non-string, repeated array or malformed values", () => {
    const invalidInputs = [
      ["2", "3"], // Repeated query param
      0,
      1,
      -1,
      "-1",
      "0",
      "01", // Leading zero
      "1.5",
      "NaN",
      "1e2", // Scientific notation
      "2abc", // Alpha suffix
      "abc2",
      "true",
      {},
      "9007199254740992", // Exceeds Number.MAX_SAFE_INTEGER
    ];

    for (const input of invalidInputs) {
      assert.deepEqual(
        parseStrictPage(input),
        { ok: false },
        `Should reject invalid page input: ${JSON.stringify(input)}`,
      );
    }
  });
});

describe("Catalog Pagination URL Building", () => {
  it("generates clean paths for page 1 without page=1 parameter", () => {
    assert.equal(buildPaginationUrl("/", 1), "/");
    assert.equal(buildPaginationUrl("/categorias/papelillos", 1, { isLanding: true }), "/categorias/papelillos");
    assert.equal(buildPaginationUrl("/marcas/raw", 1, { isLanding: true }), "/marcas/raw");
  });

  it("appends ?page=N for target pages greater than 1", () => {
    assert.equal(buildPaginationUrl("/", 2), "/?page=2");
    assert.equal(buildPaginationUrl("/categorias/papelillos", 3, { isLanding: true }), "/categorias/papelillos?page=3");
    assert.equal(buildPaginationUrl("/marcas/raw", 4, { isLanding: true }), "/marcas/raw?page=4");
  });

  it("does not leak default sort stores_desc into landing navigation URLs", () => {
    const url = buildPaginationUrl("/categorias/bongs", 2, {
      currentParams: { sort: "stores_desc" },
      isLanding: true,
    });
    assert.equal(url, "/categorias/bongs?page=2");
  });

  it("preserves active filter params on home navigation including repeated stores", () => {
    const currentParams = {
      q: "raw",
      category: "Papelillos",
      brand: "raw",
      store: ["astrogrowshop", "fumetas"],
      minPrice: "1000",
      maxPrice: "5000",
      sort: "price_asc",
      page: "1",
    };

    const nextUrl = buildPaginationUrl("/", 2, { currentParams, isLanding: false });
    const parsed = new URL(nextUrl, "http://localhost:3000");

    assert.equal(parsed.pathname, "/");
    assert.equal(parsed.searchParams.get("page"), "2");
    assert.equal(parsed.searchParams.get("q"), "raw");
    assert.equal(parsed.searchParams.get("category"), "Papelillos");
    assert.equal(parsed.searchParams.get("brand"), "raw");
    assert.deepEqual(parsed.searchParams.getAll("store"), ["astrogrowshop", "fumetas"]);
    assert.equal(parsed.searchParams.get("minPrice"), "1000");
    assert.equal(parsed.searchParams.get("maxPrice"), "5000");
    assert.equal(parsed.searchParams.get("sort"), "price_asc");

    // Returning to page 1 removes the page param and preserves the rest
    const prevUrl = buildPaginationUrl("/", 1, { currentParams, isLanding: false });
    const parsedPrev = new URL(prevUrl, "http://localhost:3000");
    assert.equal(parsedPrev.searchParams.has("page"), false);
    assert.equal(parsedPrev.searchParams.get("q"), "raw");
  });
});

describe("Catalog Robots and Canonical SEO Policy", () => {
  it("keeps pure Home page 1 and page N indexable with self-referential canonicals", () => {
    const p1 = getCatalogRobotsAndCanonical({
      basePath: "/",
      hasOtherFilters: false,
      page: 1,
    });
    assert.equal(p1.robots.index, true);
    assert.equal(p1.robots.follow, true);
    assert.equal(p1.alternates.canonical, "/");

    const p2 = getCatalogRobotsAndCanonical({
      basePath: "/",
      hasOtherFilters: false,
      page: 2,
    });
    assert.equal(p2.robots.index, true);
    assert.equal(p2.robots.follow, true);
    assert.equal(p2.alternates.canonical, "/?page=2");
  });

  it("keeps pure Landings page 1 and page N indexable with proper canonicals", () => {
    const catP1 = getCatalogRobotsAndCanonical({
      basePath: "/categorias/papelillos",
      hasOtherFilters: false,
      isLanding: true,
      page: 1,
    });
    assert.equal(catP1.robots.index, true);
    assert.equal(catP1.alternates.canonical, "/categorias/papelillos");

    const catP3 = getCatalogRobotsAndCanonical({
      basePath: "/categorias/papelillos",
      hasOtherFilters: false,
      isLanding: true,
      page: 3,
    });
    assert.equal(catP3.robots.index, true);
    assert.equal(catP3.alternates.canonical, "/categorias/papelillos?page=3");
  });

  it("applies noindex, follow to views with search or filter query combinations", () => {
    const filteredHome = getCatalogRobotsAndCanonical({
      basePath: "/",
      hasOtherFilters: true,
      page: 2,
    });
    assert.equal(filteredHome.robots.index, false);
    assert.equal(filteredHome.robots.follow, true);
    assert.equal(filteredHome.alternates.canonical, "/");

    const filteredLanding = getCatalogRobotsAndCanonical({
      basePath: "/marcas/raw",
      hasOtherFilters: true,
      isLanding: true,
      page: 2,
    });
    assert.equal(filteredLanding.robots.index, false);
    assert.equal(filteredLanding.robots.follow, true);
    assert.equal(filteredLanding.alternates.canonical, "/marcas/raw");
  });
});
