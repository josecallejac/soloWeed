import assert from "node:assert/strict";
import { after, before, describe, it, mock } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { serializeCatalogCard, type CatalogCardSource } from "../src/lib/catalog-card";
import { OfferCard, type OfferCardItem } from "../src/components/offer-card";
import { formatDateTime } from "../src/lib/format";

describe("catalog card serialization", () => {
  it("preserves store indicators for cards loaded after the first page", () => {
    const item: CatalogCardSource = {
      brand: "RAW",
      category: "Papelillos",
      id: 1,
      imageUrl: null,
      inStock: true,
      lastSeenAt: new Date("2026-08-10T00:00:00Z"),
      priceLastSeenAt: new Date("2026-08-05T00:00:00Z"),
      maxPrice: 2000,
      minPrice: 1500,
      offerCount: 2,
      originalPrice: null,
      product: { brandKey: "raw", modelSlug: "classic" },
      storeCount: 2,
      stores: [
        { id: 1, name: "Astro Growshop", slug: "astrogrowshop" },
        { id: 2, name: "Fumetas", slug: "fumetas" },
      ],
      title: "RAW Classic",
      totalStores: 4,
      url: "https://example.com/raw-classic",
    };

    const card = serializeCatalogCard(item);

    assert.deepEqual(card.stores, item.stores);
    assert.equal(card.product?.brandKey, "raw");
    assert.equal(card.title, "RAW Classic");
    assert.equal(card.priceLastSeenAt?.toISOString(), "2026-08-05T00:00:00.000Z");
  });

  it("preserves distinct lastSeenAt and priceLastSeenAt timestamps", () => {
    const generalDate = new Date("2026-08-10T15:30:00Z");
    const minPriceDate = new Date("2026-08-01T09:15:00Z");

    const item: CatalogCardSource = {
      brand: "BongLab",
      category: "Bongs",
      id: 2,
      imageUrl: null,
      inStock: true,
      lastSeenAt: generalDate,
      priceLastSeenAt: minPriceDate,
      maxPrice: 35000,
      minPrice: 25000,
      offerCount: 3,
      originalPrice: null,
      product: null,
      storeCount: 2,
      stores: [{ id: 1, name: "Fumetas", slug: "fumetas" }],
      title: "Bong Matrix",
      totalStores: 3,
      url: "https://example.com/bong",
    };

    const card = serializeCatalogCard(item);

    assert.equal(card.lastSeenAt.toISOString(), generalDate.toISOString());
    assert.equal(card.priceLastSeenAt?.toISOString(), minPriceDate.toISOString());
    assert.notEqual(card.lastSeenAt.getTime(), card.priceLastSeenAt?.getTime());
  });

  it("preserves priceLastSeenAt when it is null", () => {
    const item: CatalogCardSource = {
      brand: null,
      category: "Pipas",
      id: 3,
      imageUrl: null,
      inStock: false,
      lastSeenAt: new Date("2026-08-08T00:00:00Z"),
      priceLastSeenAt: null,
      maxPrice: 0,
      minPrice: 0,
      offerCount: 1,
      originalPrice: null,
      product: null,
      storeCount: 1,
      stores: [],
      title: "Pipa Vidrio",
      totalStores: 1,
      url: "https://example.com/pipa",
    };

    const card = serializeCatalogCard(item);

    assert.equal(card.priceLastSeenAt, null);
  });

  it("serializes missing priceLastSeenAt to null (compat cache anterior)", () => {
    const item: CatalogCardSource = {
      brand: null,
      category: "Moledores",
      id: 4,
      imageUrl: null,
      inStock: true,
      lastSeenAt: new Date("2026-08-08T00:00:00Z"),
      maxPrice: 15000,
      minPrice: 12000,
      offerCount: 1,
      originalPrice: null,
      product: null,
      storeCount: 1,
      stores: [],
      title: "Moledor 4P",
      totalStores: 2,
      url: "https://example.com/moledor",
    };

    const card = serializeCatalogCard(item);

    assert.equal(card.priceLastSeenAt, null);
  });
});

describe("OfferCard freshness and date rendering", () => {
  const FIXED_NOW = new Date("2026-08-10T12:00:00Z");
  let previousFreshnessHours: string | undefined;

  before(() => {
    previousFreshnessHours = process.env.CATALOG_FRESHNESS_HOURS;
    process.env.CATALOG_FRESHNESS_HOURS = "192";
    mock.timers.enable({ apis: ["Date"], now: FIXED_NOW });
  });

  after(() => {
    mock.timers.reset();
    if (previousFreshnessHours !== undefined) {
      process.env.CATALOG_FRESHNESS_HOURS = previousFreshnessHours;
    } else {
      delete process.env.CATALOG_FRESHNESS_HOURS;
    }
  });

  const baseOffer: OfferCardItem = {
    id: 10,
    title: "Test Product",
    category: "Papelillos",
    brand: "RAW",
    minPrice: 1500,
    maxPrice: 2000,
    originalPrice: null,
    storeCount: 2,
    totalStores: 4,
    inStock: true,
    product: null,
    stores: [],
    offerCount: 2,
    imageUrl: null,
    lastSeenAt: new Date(FIXED_NOW.getTime() - 1 * 60 * 60 * 1000), // Fijo: hace 1 hora respecto a FIXED_NOW
    url: "https://example.com/item",
  };

  it("renders 'Verificado esta semana' and formatted priceLastSeenAt when recent", () => {
    const recentDate = new Date(FIXED_NOW.getTime() - 2 * 60 * 60 * 1000); // Fijo: hace 2 horas respecto a FIXED_NOW
    const html = renderToStaticMarkup(
      OfferCard({
        offer: {
          ...baseOffer,
          priceLastSeenAt: recentDate,
        },
        rank: 1,
      }),
    );

    assert.match(html, /Verificado esta semana/);
    const formatted = formatDateTime(recentDate);
    assert.ok(html.includes(formatted), `Expected HTML to include formatted date '${formatted}'`);
  });

  it("renders 'Datos desactualizados' using old priceLastSeenAt even if group lastSeenAt is new", () => {
    const oldPriceDate = new Date(FIXED_NOW.getTime() - 250 * 60 * 60 * 1000); // 250h (>192h respecto a FIXED_NOW)
    const freshGroupDate = new Date(FIXED_NOW.getTime() - 1 * 60 * 60 * 1000); // Hace 1h respecto a FIXED_NOW

    const html = renderToStaticMarkup(
      OfferCard({
        offer: {
          ...baseOffer,
          lastSeenAt: freshGroupDate,
          priceLastSeenAt: oldPriceDate,
        },
        rank: 1,
      }),
    );

    // Debe mostrar Datos desactualizados (del precio mínimo) y NO Verificado esta semana
    assert.match(html, /Datos desactualizados/);
    assert.doesNotMatch(html, /Verificado esta semana/);

    const formattedOld = formatDateTime(oldPriceDate);
    assert.ok(html.includes(formattedOld), `Expected HTML to include old price date '${formattedOld}'`);

    const formattedGroup = formatDateTime(freshGroupDate);
    assert.ok(!html.includes(formattedGroup), `HTML should not display group lastSeenAt '${formattedGroup}'`);
  });

  it("renders 'Sin verificación' and omits date when priceLastSeenAt is null", () => {
    const html = renderToStaticMarkup(
      OfferCard({
        offer: {
          ...baseOffer,
          priceLastSeenAt: null,
        },
        rank: 1,
      }),
    );

    assert.match(html, /Sin verificación/);
    const formattedGroup = formatDateTime(baseOffer.lastSeenAt);
    assert.ok(!html.includes(formattedGroup), "Must not fallback to group lastSeenAt");
  });

  it("renders 'Sin verificación' and omits date when priceLastSeenAt is missing (cache compat)", () => {
    const offerWithoutField = { ...baseOffer };
    delete (offerWithoutField as { priceLastSeenAt?: Date | null }).priceLastSeenAt;

    const html = renderToStaticMarkup(
      OfferCard({
        offer: offerWithoutField,
        rank: 1,
      }),
    );

    assert.match(html, /Sin verificación/);
    const formattedGroup = formatDateTime(baseOffer.lastSeenAt);
    assert.ok(!html.includes(formattedGroup), "Must not fallback to group lastSeenAt");
  });

  it("renders 'Sin verificación' and omits date when priceLastSeenAt is an invalid Date", () => {
    const html = renderToStaticMarkup(
      OfferCard({
        offer: {
          ...baseOffer,
          priceLastSeenAt: new Date("invalid date"),
        },
        rank: 1,
      }),
    );

    assert.match(html, /Sin verificación/);
    assert.doesNotMatch(html, /Invalid Date/);
  });
});
