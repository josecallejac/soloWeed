import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_OG_IMAGE_ALT,
  DEFAULT_OG_IMAGE_HEIGHT,
  DEFAULT_OG_IMAGE_PATH,
  DEFAULT_OG_IMAGE_WIDTH,
  buildProductDescription,
  buildProductMetadata,
  buildProductTitle,
  isValidImageUrl,
  resolveProductMetadataImage,
} from "../src/lib/product-metadata";

describe("isValidImageUrl", () => {
  it("accepts valid root-relative image paths and paths with queries", () => {
    assert.equal(isValidImageUrl("/og-default.png"), true);
    assert.equal(isValidImageUrl("/og-default.png?v=20261118"), true);
    assert.equal(isValidImageUrl("/images/products/bong-123.webp"), true);
    assert.equal(isValidImageUrl("/media/test.jpg?v=1.2#tag"), true);
  });

  it("accepts valid http and https URLs while preserving queries, uppercase schemes, and parameters", () => {
    assert.equal(isValidImageUrl("https://astrogrowshop.cl/images/bong.jpg"), true);
    assert.equal(isValidImageUrl("HTTPS://GROWBARATOCHILE.CL/CDN/MOLEDOR.PNG?size=large&v=4"), true);
    assert.equal(isValidImageUrl("http://growbaratochile.cl/cdn/moledor.png?size=large&v=4"), true);
    assert.equal(isValidImageUrl("https://cdn.example.com/item.webp?hash=abc#frag"), true);
  });

  it("rejects protocol-relative URLs and missing slashes", () => {
    assert.equal(isValidImageUrl("//evil.com/image.png"), false);
    assert.equal(isValidImageUrl("//astrogrowshop.cl/pic.jpg"), false);
    assert.equal(isValidImageUrl("https:img.example.test/image.png"), false);
    assert.equal(isValidImageUrl("http:example.com/pic.png"), false);
  });

  it("rejects backslash authority evasion and backslashes anywhere in URL", () => {
    assert.equal(isValidImageUrl("/\\img.example.test/image.png"), false);
    assert.equal(isValidImageUrl("\\\\evil.com/image.png"), false);
    assert.equal(isValidImageUrl("https://example.com/pic\\bad.jpg"), false);
  });

  it("rejects raw control characters even when padded at start or end", () => {
    assert.equal(isValidImageUrl("\nhttps://img.example.test/image.png\n"), false);
    assert.equal(isValidImageUrl("\r/og-default.png"), false);
    assert.equal(isValidImageUrl("\t/media/pic.jpg\t"), false);
    assert.equal(isValidImageUrl("https://example.com/pic\u0000.jpg"), false);
  });

  it("rejects non-http(s) schemes like javascript, data, file, and blob", () => {
    assert.equal(isValidImageUrl("javascript:alert(1)"), false);
    assert.equal(isValidImageUrl("data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=="), false);
    assert.equal(isValidImageUrl("file:///etc/passwd"), false);
    assert.equal(isValidImageUrl("blob:http://localhost:3000/uuid"), false);
  });

  it("rejects URLs with embedded credentials", () => {
    assert.equal(isValidImageUrl("https://user:pass@evil.com/pic.jpg"), false);
    assert.equal(isValidImageUrl("http://admin:@evil.com/pic.jpg"), false);
  });

  it("rejects control characters, newlines, and whitespace", () => {
    assert.equal(isValidImageUrl("https://example.com/pic\n.jpg"), false);
    assert.equal(isValidImageUrl("https://example.com/pic\r.jpg"), false);
    assert.equal(isValidImageUrl("https://example.com/pic\u0000.jpg"), false);
    assert.equal(isValidImageUrl("https://example.com/pic with spaces.jpg"), false);
  });

  it("rejects null, undefined, empty strings, and whitespace-only strings", () => {
    assert.equal(isValidImageUrl(null), false);
    assert.equal(isValidImageUrl(undefined), false);
    assert.equal(isValidImageUrl(""), false);
    assert.equal(isValidImageUrl("   "), false);
  });
});

describe("resolveProductMetadataImage", () => {
  it("prioritizes product.imageUrl when valid", () => {
    const resolved = resolveProductMetadataImage("https://cdn.example.com/product.jpg", [
      { imageUrl: "https://store.example.com/offer.jpg", store: { enabled: true } },
    ]);
    assert.equal(resolved.url, "https://cdn.example.com/product.jpg");
    assert.equal(resolved.isFallback, false);
  });

  it("falls back to the first valid offer from an enabled store when product.imageUrl is absent", () => {
    const resolved = resolveProductMetadataImage(null, [
      { imageUrl: "https://disabled.com/off.jpg", store: { enabled: false } },
      { imageUrl: "   ", store: { enabled: true } },
      { imageUrl: "https://enabled.com/offer1.jpg", store: { enabled: true } },
      { imageUrl: "https://enabled.com/offer2.jpg", store: { enabled: true } },
    ]);
    assert.equal(resolved.url, "https://enabled.com/offer1.jpg");
    assert.equal(resolved.isFallback, false);
  });

  it("falls back to /og-default.png when neither product nor active offers have valid images", () => {
    const resolved = resolveProductMetadataImage("", [
      { imageUrl: "javascript:alert(1)", store: { enabled: true } },
      { imageUrl: "https://disabled.com/pic.jpg", store: { enabled: false } },
      { imageUrl: null, store: { enabled: true } },
    ]);
    assert.equal(resolved.url, DEFAULT_OG_IMAGE_PATH);
    assert.equal(resolved.isFallback, true);
  });
});

describe("buildProductTitle & buildProductDescription", () => {
  it("builds title and honest description for in-stock products with multiple stores", () => {
    const title = buildProductTitle("Bong Lab Matrix 35cm", 3);
    assert.equal(title, "Bong Lab Matrix 35cm: precio en 3 tiendas");

    const description = buildProductDescription("Bong Lab Matrix 35cm", {
      storeCount: 3,
      hasInStockPrice: true,
      minPrice: 34990,
    });
    assert.equal(
      description,
      "Compara el precio de Bong Lab Matrix 35cm desde $34.990 en 3 tiendas de Chile. Historial de precios y disponibilidad referencial según último registro.",
    );
    assert.doesNotMatch(description, /stock actualizado/i);
  });

  it("builds title and honest description for out-of-stock products (no in-stock price)", () => {
    const title = buildProductTitle("Vaporizador Pax Plus", 1);
    assert.equal(title, "Vaporizador Pax Plus: precio");

    const description = buildProductDescription("Vaporizador Pax Plus", {
      storeCount: 1,
      hasInStockPrice: false,
      minPrice: 0,
    });
    assert.equal(
      description,
      "Compara el precio de Vaporizador Pax Plus de Chile. Historial de precios y disponibilidad referencial según último registro.",
    );
    assert.doesNotMatch(description, /desde \$/);
  });
});

describe("buildProductMetadata (pure constructor)", () => {
  it("produces full OpenGraph and Twitter metadata for a product with valid image", () => {
    const metadata = buildProductMetadata({
      product: {
        name: "Moledor Santa Cruz Shredder 4P",
        imageUrl: "https://images.example.com/scs-4p.webp",
      },
      canonical: {
        brandKey: "santa-cruz-shredder",
        modelSlug: "4-partes-medium",
      },
      offers: [
        {
          imageUrl: "https://astrogrow.cl/scs.jpg",
          inStock: true,
          price: 45000,
          store: { enabled: true },
        },
      ],
      priceSummary: {
        storeCount: 2,
        hasInStockPrice: true,
        minPrice: 42990,
      },
    });

    assert.equal(metadata.title, "Moledor Santa Cruz Shredder 4P: precio en 2 tiendas");
    assert.equal(metadata.alternates?.canonical, "/productos/santa-cruz-shredder/4-partes-medium");

    // OpenGraph
    const og = metadata.openGraph as Record<string, unknown>;
    assert.equal(og.type, "website");
    assert.equal(og.title, "Moledor Santa Cruz Shredder 4P: precio en 2 tiendas");
    assert.equal(
      og.description,
      "Compara el precio de Moledor Santa Cruz Shredder 4P desde $42.990 en 2 tiendas de Chile. Historial de precios y disponibilidad referencial según último registro.",
    );
    assert.equal(og.url, "/productos/santa-cruz-shredder/4-partes-medium");
    const ogImages = og.images as Array<{ url: string; width?: number; height?: number }>;
    assert.equal(ogImages.length, 1);
    assert.equal(ogImages[0].url, "https://images.example.com/scs-4p.webp");
    // Original dimensions are preserved without forcing artificial 1200x630
    assert.equal(ogImages[0].width, undefined);

    // Twitter
    const tw = metadata.twitter as Record<string, unknown>;
    assert.equal(tw.card, "summary_large_image");
    assert.equal(tw.title, "Moledor Santa Cruz Shredder 4P: precio en 2 tiendas");
    assert.deepEqual(tw.images, ["https://images.example.com/scs-4p.webp"]);
  });

  it("uses 1200x630 own-origin fallback image with alt when image is missing", () => {
    const metadata = buildProductMetadata({
      product: {
        name: "Pipa de Vidrio Clásica",
        imageUrl: null,
      },
      canonical: {
        brandKey: "generica",
        modelSlug: "pipa-vidrio-clasica",
      },
      offers: [],
      priceSummary: {
        storeCount: 1,
        hasInStockPrice: true,
        minPrice: 5000,
      },
    });

    const og = metadata.openGraph as Record<string, unknown>;
    const ogImages = og.images as Array<{ url: string; width: number; height: number; alt: string; type: string }>;
    assert.equal(ogImages.length, 1);
    assert.equal(ogImages[0].url, DEFAULT_OG_IMAGE_PATH);
    assert.equal(ogImages[0].width, DEFAULT_OG_IMAGE_WIDTH);
    assert.equal(ogImages[0].height, DEFAULT_OG_IMAGE_HEIGHT);
    assert.equal(ogImages[0].type, "image/png");
    assert.equal(ogImages[0].alt, `Pipa de Vidrio Clásica | ${DEFAULT_OG_IMAGE_ALT}`);

    const tw = metadata.twitter as Record<string, unknown>;
    assert.equal(tw.card, "summary_large_image");
    const twImages = tw.images as Array<{ url: string; alt: string }>;
    assert.equal(twImages[0].url, DEFAULT_OG_IMAGE_PATH);
    assert.equal(twImages[0].alt, `Pipa de Vidrio Clásica | ${DEFAULT_OG_IMAGE_ALT}`);
  });

  it("excludes offers from disabled stores from image resolution", () => {
    const metadata = buildProductMetadata({
      product: {
        name: "Bong Silicona",
        imageUrl: null,
      },
      canonical: {
        brandKey: "piecemaker",
        modelSlug: "kali",
      },
      offers: [
        {
          imageUrl: "https://disabled-store.cl/pic.jpg",
          store: { enabled: false },
        },
      ],
      priceSummary: {
        storeCount: 0,
        hasInStockPrice: false,
        minPrice: 0,
      },
    });

    const og = metadata.openGraph as Record<string, unknown>;
    const ogImages = og.images as Array<{ url: string }>;
    assert.equal(ogImages[0].url, DEFAULT_OG_IMAGE_PATH);
  });
});
