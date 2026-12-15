import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getVariantName, resolveSelectedVariant } from "../src/lib/variant-utils";

describe("E2E fixture variant contract (SOLOWEED-QA-R1)", () => {
  const featuredOfferStore0 = {
    title: "RAW Classic King Size Slim Pink",
    urlWithVariant: "https://astro.example.test/fixture-0-0?variant=Pink",
    urlWithoutVariant: "https://astro.example.test/fixture-0-0",
    price: 1000,
    sourceId: "e2e-0-0",
  };

  const featuredOfferStore1 = {
    title: "RAW Classic King Size Slim Purple",
    urlWithVariant: "https://fumetas.example.test/fixture-0-1?variant=Purple",
    urlWithoutVariant: "https://fumetas.example.test/fixture-0-1",
    price: 1100,
    sourceId: "e2e-0-1",
  };

  it("fails to detect arbitrary color variants from title alone (proves seed fixture rationale)", () => {
    // getVariantName deliberately only checks ?variant= param and recognized flavor keywords (not colors)
    assert.equal(getVariantName(featuredOfferStore0.title, featuredOfferStore0.urlWithoutVariant), null);
    assert.equal(getVariantName(featuredOfferStore1.title, featuredOfferStore1.urlWithoutVariant), null);
  });

  it("extracts Pink and Purple variants from seeded query params", () => {
    assert.equal(getVariantName(featuredOfferStore0.title, featuredOfferStore0.urlWithVariant), "Pink");
    assert.equal(getVariantName(featuredOfferStore1.title, featuredOfferStore1.urlWithVariant), "Purple");
  });

  it("resolves variant selections and fallback correctly", () => {
    const variants = ["Pink", "Purple"];
    assert.equal(resolveSelectedVariant(variants, "Purple"), "Purple");
    assert.equal(resolveSelectedVariant(variants, "Pink"), "Pink");
    assert.equal(resolveSelectedVariant(variants, "Todas"), "");
    assert.equal(resolveSelectedVariant(variants, undefined), "");
    assert.equal(resolveSelectedVariant(variants, "Unknown"), "");
  });
});
