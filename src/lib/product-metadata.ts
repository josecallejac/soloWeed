import type { Metadata } from "next";
import { SITE_NAME, productPath } from "./site";

export const DEFAULT_OG_IMAGE_PATH = "/og-default.png";
export const DEFAULT_OG_IMAGE_ALT = "SoloWeed - Comparador de precios de parafernalia en Chile";
export const DEFAULT_OG_IMAGE_WIDTH = 1200;
export const DEFAULT_OG_IMAGE_HEIGHT = 630;

export type MetadataOffer = {
  imageUrl?: string | null;
  inStock?: boolean;
  price?: number;
  store?: { enabled: boolean } | null;
  storeId?: number;
  lastSeenAt?: Date;
};

export type ProductMetadataSource = {
  product: {
    name: string;
    imageUrl?: string | null;
  };
  canonical: {
    brandKey: string;
    modelSlug: string;
  };
  offers: ReadonlyArray<MetadataOffer>;
  priceSummary: {
    storeCount: number;
    hasInStockPrice: boolean;
    minPrice?: number;
  };
};

/**
 * Validates whether an image URL is safe and well-formed.
 * Accepts:
 *  - Safe root-relative paths (e.g. /og-default.png, /images/sample.webp) verified against synthetic origin
 *  - Full HTTP/HTTPS URLs (preserving paths, queries, variants, and case-insensitive schemes)
 * Rejects:
 *  - Raw control characters anywhere in the input (before and after trim)
 *  - Backslashes anywhere in the input (prevents backslash authority evasion)
 *  - Whitespace or newline characters
 *  - Protocol-relative URLs (//example.com/bad.png)
 *  - Missing slash schemes (e.g. https:example.com)
 *  - Non-HTTP(S) protocols (javascript:, data:, file:, etc.)
 *  - URLs with embedded credentials (user:pass@) or hidden authority
 */
export function isValidImageUrl(url: string | null | undefined): boolean {
  if (typeof url !== "string") {
    return false;
  }
  // 1. Reject RAW control characters (0x00-0x1F, 0x7F) before any trimming
  if (/[\u0000-\u001F\u007F]/.test(url)) {
    return false;
  }
  // 2. Reject backslashes anywhere in the URL (prevents backslash authority evasion)
  if (url.includes("\\")) {
    return false;
  }
  const trimmed = url.trim();
  if (trimmed.length === 0) {
    return false;
  }
  // 3. Reject whitespace inside trimmed string
  if (/\s/.test(trimmed)) {
    return false;
  }
  // 4. Reject protocol-relative URLs
  if (trimmed.startsWith("//")) {
    return false;
  }
  // 5. Safe root-relative path: must start with single "/" and resolve safely on a synthetic origin
  if (trimmed.startsWith("/")) {
    try {
      const synthetic = new URL(trimmed, "http://127.0.0.1");
      if (synthetic.origin !== "http://127.0.0.1") {
        return false;
      }
      if (!synthetic.pathname.startsWith("/")) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }
  // 6. Absolute URLs: must start with http:// or https:// (case-insensitive)
  if (!/^https?:\/\//i.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    if (parsed.username !== "" || parsed.password !== "") {
      return false;
    }
    if (!parsed.hostname || parsed.hostname.includes("@")) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves the primary metadata image following the priority chain:
 * 1. Usable product.imageUrl
 * 2. First usable offer.imageUrl from an active store
 * 3. Own-origin fallback (/og-default.png)
 */
export function resolveProductMetadataImage(
  productImageUrl: string | null | undefined,
  offers: ReadonlyArray<MetadataOffer>,
): { url: string; isFallback: boolean } {
  if (isValidImageUrl(productImageUrl)) {
    return { url: productImageUrl!.trim(), isFallback: false };
  }

  for (const offer of offers) {
    if (offer.store && offer.store.enabled === false) {
      continue;
    }
    if (isValidImageUrl(offer.imageUrl)) {
      return { url: offer.imageUrl!.trim(), isFallback: false };
    }
  }

  return { url: DEFAULT_OG_IMAGE_PATH, isFallback: true };
}

export function buildProductTitle(name: string, storeCount: number): string {
  const storeText = storeCount > 1 ? ` en ${storeCount} tiendas` : "";
  return `${name}: precio${storeText}`;
}

export function buildProductDescription(
  name: string,
  priceSummary: { storeCount: number; hasInStockPrice: boolean; minPrice?: number },
): string {
  const { storeCount, hasInStockPrice, minPrice } = priceSummary;
  const priceText = hasInStockPrice && typeof minPrice === "number" ? ` desde $${minPrice.toLocaleString("es-CL")}` : "";
  const storeText = storeCount > 1 ? ` en ${storeCount} tiendas` : "";
  return `Compara el precio de ${name}${priceText}${storeText} de Chile. Historial de precios y disponibilidad referencial según último registro.`;
}

/**
 * Pure metadata constructor for product detail pages.
 * Enforces:
 * - Product-specific title and description for both OpenGraph and Twitter
 * - twitter:card = summary_large_image
 * - Honest stock wording ("disponibilidad referencial según último registro")
 * - Invariant canonical URL (/productos/<brandKey>/<modelSlug>)
 * - Own-origin 1200x630 fallback with alt when product/offer image is absent
 * - Preserves original product image without forcing artificial dimensions
 */
export function buildProductMetadata(params: ProductMetadataSource): Metadata {
  const { product, canonical, offers, priceSummary } = params;
  const title = buildProductTitle(product.name, priceSummary.storeCount);
  const description = buildProductDescription(product.name, priceSummary);
  const canonicalUrl = productPath(canonical.brandKey, canonical.modelSlug);

  const resolvedImage = resolveProductMetadataImage(product.imageUrl, offers);

  const ogImages = resolvedImage.isFallback
    ? [
        {
          url: resolvedImage.url,
          width: DEFAULT_OG_IMAGE_WIDTH,
          height: DEFAULT_OG_IMAGE_HEIGHT,
          alt: `${product.name} | ${DEFAULT_OG_IMAGE_ALT}`,
          type: "image/png" as const,
        },
      ]
    : [
        {
          url: resolvedImage.url,
        },
      ];

  const twitterImages = resolvedImage.isFallback
    ? [
        {
          url: resolvedImage.url,
          alt: `${product.name} | ${DEFAULT_OG_IMAGE_ALT}`,
        },
      ]
    : [resolvedImage.url];

  return {
    title,
    description,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: "es_CL",
      title,
      description,
      url: canonicalUrl,
      images: ogImages,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: twitterImages,
    },
  };
}
