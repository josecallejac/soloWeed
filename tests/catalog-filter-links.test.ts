import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { buildActiveCatalogFilters, buildCatalogFilterUrl, type CatalogFilterState } from "../src/lib/catalog-filter-links";
import { ActiveCatalogFilters } from "../src/components/active-catalog-filters";

const filters: CatalogFilterState = {
  query: "RAW & tips", category: "Papelillos", brand: "raw", minPrice: "1000", maxPrice: "5000",
  sort: "price_asc", stores: ["astrogrowshop", "fumetas"],
};
const parse = (href: string) => new URL(href, "https://catalog.example.test").searchParams;

describe("applied catalog filter navigation", () => {
  it("removes each scalar filter without dropping the others or the sort order", () => {
    const keys = ["q", "category", "brand", "minPrice", "maxPrice"];
    const original = parse(buildCatalogFilterUrl(filters));
    const { chips } = buildActiveCatalogFilters(filters);
    for (const key of keys) {
      const target = parse(chips.find((chip) => chip.key === key)!.href);
      assert.equal(target.has(key), false);
      for (const preserved of [...keys.filter((candidate) => candidate !== key), "sort"]) {
        assert.equal(target.get(preserved), original.get(preserved));
      }
      assert.deepEqual(target.getAll("store"), filters.stores);
      assert.equal(target.has("page"), false);
    }
  });

  it("removes one store, preserves brand and search, and deduplicates repeated selections", () => {
    const { chips } = buildActiveCatalogFilters({ ...filters, stores: [...filters.stores, "fumetas"] });
    assert.equal(chips.filter((chip) => chip.key.startsWith("store:")).length, 2);
    const target = parse(chips.find((chip) => chip.key === "store:fumetas")!.href);
    assert.deepEqual(target.getAll("store"), ["astrogrowshop"]);
    assert.equal(target.get("brand"), "raw");
    assert.equal(target.get("q"), filters.query);
  });

  it("clears search, category, brand, prices and stores while keeping the chosen ordering", () => {
    const { clearHref } = buildActiveCatalogFilters(filters);
    assert.deepEqual([...parse(clearHref).entries()], [["sort", "price_asc"]]);
    assert.equal(buildActiveCatalogFilters({ ...filters, sort: "" }).clearHref, "/");
  });

  it("uses readable labels and preserves zero and invalid URL price values without inventing a price", () => {
    const result = buildActiveCatalogFilters({ ...filters, minPrice: "0", maxPrice: "no-precio" }, {
      brand: "RAW", stores: [{ slug: "astrogrowshop", name: "Astro Growshop" }],
    });
    assert.ok(result.chips.some((chip) => chip.label === "Desde $0"));
    assert.ok(result.chips.some((chip) => chip.label === "Hasta no-precio"));
    assert.ok(result.chips.some((chip) => chip.label === "Marca: RAW"));
    assert.ok(result.chips.some((chip) => chip.label === "Tienda: Astro Growshop"));
    assert.ok(result.chips.some((chip) => chip.label === "Tienda: fumetas"));
  });

  it("keeps the brand when sort, prices or stores are changed by their shared URL builder", () => {
    for (const update of [{ sort: "price_desc" }, { minPrice: "2000", maxPrice: "" }, { stores: ["fumetas"] }]) {
      const params = parse(buildCatalogFilterUrl({ ...filters, ...update }));
      assert.equal(params.get("brand"), "raw");
      assert.equal(params.get("category"), "Papelillos");
      assert.equal(params.get("q"), "RAW & tips");
    }
  });

  it("encodes punctuation without creating new parameters or external links", () => {
    const query = "raw & store=bad # </script>";
    const params = parse(buildCatalogFilterUrl({ ...filters, query }));
    assert.equal(params.get("q"), query);
    assert.deepEqual(params.getAll("store"), filters.stores);
    assert.equal(params.get("brand"), filters.brand);
  });

  it("renders usable removal links with escaped labels and a clear action even when there are no matches", () => {
    const html = renderToStaticMarkup(createElement(ActiveCatalogFilters, {
      filters: { ...filters, query: "<img src=x onerror=alert(1)>" }, stores: [],
    }));
    const $ = load(html);
    assert.equal($("nav[aria-label='Filtros aplicados']").length, 1);
    assert.equal($("a").filter((_, element) => $(element).text() === "Limpiar filtros").length, 1);
    assert.equal($("a[aria-label^='Quitar ']").length, 7);
    assert.equal($("img").length, 0);
    $("a").each((_, element) => assert.ok($(element).attr("href")?.startsWith("/")));
  });

  it("does not display an empty selection bar when only ordering is selected", () => {
    const empty: CatalogFilterState = { query: "", category: "", brand: "", minPrice: "", maxPrice: "", sort: "price_desc", stores: [] };
    assert.equal(ActiveCatalogFilters({ filters: empty, stores: [] }), null);
  });
});
