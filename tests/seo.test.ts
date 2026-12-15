import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { generateMetadata } from "../src/app/page";
import robots from "../src/app/robots";
import { buildHomeJsonLd } from "../src/lib/seo";

describe("SEO público", () => {
  it("uses the configured canonical host in the home JSON-LD", () => {
    const jsonLd = buildHomeJsonLd("https://example.com/");

    assert.equal(jsonLd.url, "https://example.com");
    assert.equal(jsonLd.potentialAction.target, "https://example.com/?q={search_term_string}");
  });

  it("noindexes every query-driven catalog view with filters or unknown parameters", async () => {
    const cases: Array<Record<string, string>> = [
      { q: "bong" },
      { minPrice: "1000" },
      { maxPrice: "50000" },
      { sort: "price_asc" },
      { store: "astro" },
      { q: "bong", page: "2" },
      { store: "astro", page: "3" },
      { unknown: "xyz" },
      { unknown: "xyz", page: "2" },
      { anything: "123" },
      { utm_source: "newsletter" },
    ];
    for (const searchParams of cases) {
      const metadata = await generateMetadata({ searchParams: Promise.resolve(searchParams) });

      assert.equal((metadata.robots as { index?: boolean })?.index, false);
      assert.equal(metadata.alternates?.canonical, "/");
    }
  });

  it("keeps pure paginated home pages indexable with self-referential canonicals", async () => {
    const page2Metadata = await generateMetadata({ searchParams: Promise.resolve({ page: "2" }) });
    assert.equal((page2Metadata.robots as { index?: boolean })?.index, true);
    assert.equal(page2Metadata.alternates?.canonical, "/?page=2");

    const page5Metadata = await generateMetadata({ searchParams: Promise.resolve({ page: "5" }) });
    assert.equal((page5Metadata.robots as { index?: boolean })?.index, true);
    assert.equal(page5Metadata.alternates?.canonical, "/?page=5");
  });

  it("keeps the unfiltered home indexable", async () => {
    const metadata = await generateMetadata({ searchParams: Promise.resolve({}) });

    assert.equal((metadata.robots as { index?: boolean })?.index, true);
    assert.equal(metadata.alternates?.canonical, "/");
  });

  it("marks invalid page parameters with noindex, nofollow", async () => {
    for (const badPage of ["-1", "0", "abc", "1.5", "1e2", "01", ["2", "3"]]) {
      const metadata = await generateMetadata({ searchParams: Promise.resolve({ page: badPage as unknown as string }) });
      assert.equal((metadata.robots as { index?: boolean })?.index, false);
      assert.equal((metadata.robots as { follow?: boolean })?.follow, false);
    }
  });

  it("keeps private and technical routes out of crawlers", () => {
    const rules = robots().rules;
    const wildcardRule = Array.isArray(rules) ? rules.find((rule) => rule.userAgent === "*") : rules;

    assert.deepEqual(wildcardRule?.disallow, ["/api", "/interno", "/ir", "/precios"]);
  });
});
