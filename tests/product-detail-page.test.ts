import assert from "node:assert/strict";
import { after, before, describe, it, mock } from "node:test";
import { isValidElement, type ReactNode } from "react";
import type { Prisma } from "@prisma/client";
import ProductDetail, { generateMetadata } from "../src/app/productos/[...slug]/page";
import { ProductDataReport } from "../src/components/product-data-report";
import { StoreComparisonMatrix } from "../src/components/store-comparison-matrix";
import { prisma } from "../src/lib/prisma";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { JsonLd } from "../src/components/json-ld";

const now = new Date();
const old = new Date(now.getTime() - 30 * 24 * 60 * 60_000);
const product = {
  id: 900001, name: "Cabo Gear Heavy", normalizedName: "cabo gear heavy", brand: "Cabo", brandKey: "cabo",
  modelKey: "gear-heavy", modelSlug: "gear-heavy", category: "Bongs", imageUrl: null,
  shortDescription: null, createdAt: old, updatedAt: now,
};
const stores = [1, 2].map((id) => ({
  id, name: `QA tienda ${id}`, slug: `qa-store-${id}`, enabled: true, baseUrl: `https://store${id}.example.test`,
  platform: "Fixture", shareToken: null, createdAt: old, updatedAt: now,
}));
const offer = (index: number, variant: string, price: number, seenAt: Date, productId = product.id) => ({
  id: index, storeId: index, productId, title: `Cabo Gear Heavy ${variant}`, normalizedTitle: `cabo gear heavy ${variant}`,
  brand: "Cabo", brandKey: "cabo", modelKey: "gear-heavy", category: "Bongs", sourceCategory: null,
  description: null, imageUrl: null, price, originalPrice: null, currency: "CLP", inStock: true, availability: null,
  enabled: 0, lastSeenAt: seenAt, createdAt: old, updatedAt: now, sourceId: null, sku: null, ean: null,
  url: `https://store${index}.example.test/gear-heavy?variant=${variant}`, store: stores[index - 1], product: null, histories: [],
});
let availableOffers = [offer(1, "Pink", 1000, old), offer(2, "Purple", 2000, now)];
let aliasOffers: typeof availableOffers = [];
let checkedRelatedQueries = 0;
const originalMethods = {
  findFirst: prisma.product.findFirst,
  findMany: prisma.product.findMany,
  stores: prisma.store.findMany,
  queryRaw: prisma.$queryRaw,
  priceHistory: prisma.priceHistory.findMany,
};

function requireActiveOfferQuery(include: Prisma.ProductInclude | null | undefined) {
  assert.ok(include && typeof include.offers === "object", "the product query must load offers");
  assert.deepEqual(include.offers.where, { store: { enabled: true } }, "disabled stores must be excluded before computing metadata or rendering");
}

function props(variant?: string) {
  return { params: Promise.resolve({ slug: ["cabo", "gear-heavy"] }), searchParams: Promise.resolve(variant ? { v: variant } : {}) };
}

function collectElements(node: ReactNode): Array<{ type: unknown; props: Record<string, unknown> }> {
  if (Array.isArray(node)) return node.flatMap(collectElements);
  if (!isValidElement<{ children?: ReactNode }>(node)) return [];
  return [{ type: node.type, props: node.props as Record<string, unknown> }, ...collectElements(node.props.children)];
}

describe("product detail queries and selected comparison (synthetic Prisma)", () => {
  before(() => {
    // Prisma delegates are proxies without own method descriptors. Assign the
    // synthetic functions through their setters instead of mock.method().
    Object.assign(prisma.product, { findFirst: mock.fn(async (args: Prisma.ProductFindFirstArgs) => {
      requireActiveOfferQuery(args.include);
      return { ...product, offers: availableOffers };
    }), findMany: mock.fn(async (args: Prisma.ProductFindManyArgs) => {
      requireActiveOfferQuery(args.include);
      return aliasOffers.length ? [{ ...product, id: 900002, modelSlug: "clear-gear-heavy", offers: aliasOffers }] : [];
    }) });
    Object.assign(prisma.store, { findMany: mock.fn(async () => stores) });
    Object.assign(prisma, { $queryRaw: mock.fn(async (query: Prisma.Sql | TemplateStringsArray) => {
      const sql = "sql" in query ? query.sql : (Array.isArray(query) ? query.join("?") : String(query));
      if (sql.includes("window_histories") || sql.includes("PriceHistory")) {
        return [];
      }
      assert.match(sql, /INNER JOIN "Store" s ON s\."id" = o\."storeId" AND s\."enabled" = true/);
      checkedRelatedQueries += 1;
      return [];
    }) });
    Object.assign(prisma.priceHistory, { findMany: mock.fn(async () => []) });
  });
  after(() => {
    Object.assign(prisma.product, { findFirst: originalMethods.findFirst, findMany: originalMethods.findMany });
    Object.assign(prisma.store, { findMany: originalMethods.stores });
    Object.assign(prisma, { $queryRaw: originalMethods.queryRaw });
    Object.assign(prisma.priceHistory, { findMany: originalMethods.priceHistory });
  });

  it("uses active-store queries for both the canonical product and its aliases in metadata", async () => {
    const metadata = await generateMetadata(props());
    assert.ok(String(metadata.description).includes("desde $1.000 en 2 tiendas"));
    assert.equal(metadata.alternates?.canonical, "/productos/cabo/gear-heavy");
  });

  it("keeps a malicious product name inside the structured-data script", async () => {
    const originalName = product.name;
    product.name = '</script><img src=x onerror="alert(1)">';
    try {
      const elements = collectElements(await ProductDetail(props()));
      const json = elements.find((element) => element.type === JsonLd)!;
      assert.ok(json);
      const $ = load(renderToStaticMarkup(JsonLd({ data: json.props.data as Record<string, unknown> })));
      assert.equal($("script[type='application/ld+json']").length, 1);
      assert.equal($("img").length, 0);
      assert.equal(JSON.parse($("script").text()).name, product.name);
    } finally { product.name = originalName; }
  });

  it("ties verification and report context to the selected variant", async () => {
    const elements = collectElements(await ProductDetail(props("Pink")));
    const report = elements.find((element) => element.type === ProductDataReport)!;
    const body = new URL(String(report.props.href)).searchParams.get("body")!;
    assert.ok(body.includes("Variante: Pink"));
    assert.ok(body.includes("?v=Pink"));
    assert.ok(body.includes("QA tienda 1"));
    assert.ok(!body.includes("QA tienda 2"));
    assert.ok(elements.some((element) => element.type === "time" && element.props.dateTime === old.toISOString()));
    assert.ok(checkedRelatedQueries > 0);
  });

  it("keeps the comparison visible with a single active offer", async () => {
    const previous = availableOffers;
    availableOffers = [offer(1, "Pink", 1000, old)];
    try {
      const elements = collectElements(await ProductDetail(props()));
      const matrix = elements.find((element) => element.type === StoreComparisonMatrix)!;
      assert.equal(matrix.props.hasVisibleOffers, true);
      assert.equal(matrix.props.minPrice, 1000);
      const rows = matrix.props.storePrices as Array<{ offer?: unknown }>;
      assert.equal(rows.filter((row) => row.offer).length, 1);
    } finally {
      availableOffers = previous;
    }
  });

  it("includes active alias offers without changing the canonical public URL", async () => {
    aliasOffers = [{ ...offer(2, "Purple", 500, now, 900002), id: 900010 }];
    try {
      const metadata = await generateMetadata(props());
      assert.ok(String(metadata.description).includes("desde $500"));
      assert.equal(metadata.alternates?.canonical, "/productos/cabo/gear-heavy");
    } finally {
      aliasOffers = [];
    }
  });

  it("does not invent a price or hide the report when no active offers remain", async () => {
    const previous = availableOffers;
    availableOffers = [];
    try {
      const metadata = await generateMetadata(props());
      assert.ok(!String(metadata.description).includes("desde $"));
      const elements = collectElements(await ProductDetail(props()));
      const matrix = elements.find((element) => element.type === StoreComparisonMatrix)!;
      assert.equal(matrix.props.hasVisibleOffers, false);
      assert.equal(matrix.props.minPrice, undefined);
      const report = elements.find((element) => element.type === ProductDataReport)!;
      assert.ok(new URL(String(report.props.href)).searchParams.get("body")!.includes("No hay ofertas activas"));
    } finally {
      availableOffers = previous;
    }
  });
});
