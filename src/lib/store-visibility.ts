import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  isRetiredStoreSlug,
  RETIRED_STORE_SLUG,
  RETIRED_STORE_SLUGS,
} from "@/lib/retired-stores";

export { isRetiredStoreSlug, RETIRED_STORE_SLUG, RETIRED_STORE_SLUGS };

export const RETIRED_IMAGE_HOSTS = ["friendlygrow.cl"] as const;

// Matches scripts/retire-friendlygrow.sql section 6(a) as fallback when URL parsing fails.
const RETIRED_IMAGE_URL_REGEX =
  /^(?:https?:)?\/\/(?:[^/?#@]*@)?(?:[a-z0-9-]+\.)*friendlygrow\.cl(?::[0-9]+)?(?:[/?#]|$)/i;

const SQL_IDENTIFIER_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;

export const VISIBLE_STORE_WHERE: Prisma.StoreWhereInput = {
  enabled: true,
  slug: { notIn: [...RETIRED_STORE_SLUGS] },
};

export const RETIRED_STORE_WHERE: Prisma.StoreWhereInput = {
  slug: { in: [...RETIRED_STORE_SLUGS] },
};

export const VISIBLE_OFFER_WHERE: Prisma.OfferWhereInput = {
  store: VISIBLE_STORE_WHERE,
};

export function filterVisibleStoreSlugs(slugs: readonly string[] | undefined): string[] {
  if (!slugs?.length) return [];
  return slugs.filter((slug) => !isRetiredStoreSlug(slug));
}

export function visibleStoreSql(tableAlias = "Store"): Prisma.Sql {
  if (!SQL_IDENTIFIER_REGEX.test(tableAlias)) {
    throw new Error(`Invalid SQL table alias: ${tableAlias}`);
  }
  const tableRef = Prisma.raw(`"${tableAlias}"`);
  return Prisma.sql`(${tableRef}."enabled" = true AND ${tableRef}."slug" NOT IN (${Prisma.join([...RETIRED_STORE_SLUGS])}))`;
}

export function isRetiredImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;

  try {
    const normalized = trimmed.startsWith("//") ? `https:${trimmed}` : trimmed;
    const parsed = new URL(normalized);
    const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
    if (
      RETIRED_IMAGE_HOSTS.some(
        (host) => hostname === host || hostname.endsWith(`.${host}`),
      )
    ) {
      return true;
    }
    return false;
  } catch {
    return RETIRED_IMAGE_URL_REGEX.test(trimmed);
  }
}

export function sanitizePublicImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed || isRetiredImageUrl(trimmed)) return null;
  return url;
}

type ProductImageInput = {
  id: number;
  imageUrl: string | null | undefined;
};

type ResolveProductImageOptions = {
  visibleOfferImagesByProductId?: ReadonlyMap<number, ReadonlySet<string>>;
  visibleImagesComplete?: boolean;
};

/**
 * Resolves safe public cover images for a batch of products, mirroring
 * scripts/retire-friendlygrow.sql section 6:
 *  (a) Never render images hosted directly on friendlygrow.cl or a subdomain.
 *  (b) Clear Product.imageUrl if it exactly matches (trimmed) a retired offer's
 *      imageUrl on that same product AND no visible offer on that same product
 *      uses the exact same imageUrl.
 *  Standalone / other-store images are preserved.
 */
export async function resolveVisibleProductImageUrls(
  products: ReadonlyArray<ProductImageInput>,
  options?: ResolveProductImageOptions,
): Promise<Map<number, string | null>> {
  const resolved = new Map<number, string | null>();
  const candidates: Array<{ id: number; imageUrl: string; trimmed: string }> = [];

  for (const product of products) {
    if (resolved.has(product.id)) continue;

    const sanitized = sanitizePublicImageUrl(product.imageUrl);
    if (!sanitized) {
      resolved.set(product.id, null);
      continue;
    }

    const trimmed = sanitized.trim();
    const knownVisible = options?.visibleOfferImagesByProductId?.get(product.id);
    if (knownVisible?.has(trimmed)) {
      resolved.set(product.id, sanitized);
      continue;
    }

    resolved.set(product.id, sanitized);
    candidates.push({ id: product.id, imageUrl: sanitized, trimmed });
  }

  if (candidates.length === 0) {
    return resolved;
  }

  const retiredOffers = await prisma.offer.findMany({
    where: {
      productId: { in: candidates.map((candidate) => candidate.id) },
      store: RETIRED_STORE_WHERE,
      imageUrl: { not: null },
    },
    select: { productId: true, imageUrl: true },
  });

  const retiredImagesByProduct = new Map<number, Set<string>>();
  for (const offer of retiredOffers) {
    if (offer.productId === null || !offer.imageUrl) continue;
    const trimmed = offer.imageUrl.trim();
    if (!trimmed) continue;
    const images = retiredImagesByProduct.get(offer.productId) ?? new Set<string>();
    images.add(trimmed);
    retiredImagesByProduct.set(offer.productId, images);
  }

  const matchedRetired = candidates.filter((candidate) =>
    retiredImagesByProduct.get(candidate.id)?.has(candidate.trimmed),
  );

  if (matchedRetired.length === 0) {
    return resolved;
  }

  if (options?.visibleImagesComplete) {
    for (const candidate of matchedRetired) {
      resolved.set(candidate.id, null);
    }
    return resolved;
  }

  const visibleOffers = await prisma.offer.findMany({
    where: {
      productId: { in: matchedRetired.map((candidate) => candidate.id) },
      ...VISIBLE_OFFER_WHERE,
      imageUrl: { not: null },
    },
    select: { productId: true, imageUrl: true },
  });

  const visibleImagesByProduct = new Map<number, Set<string>>();
  for (const offer of visibleOffers) {
    if (offer.productId === null || !offer.imageUrl) continue;
    const trimmed = offer.imageUrl.trim();
    if (!trimmed) continue;
    const images = visibleImagesByProduct.get(offer.productId) ?? new Set<string>();
    images.add(trimmed);
    visibleImagesByProduct.set(offer.productId, images);
  }

  for (const candidate of matchedRetired) {
    if (!visibleImagesByProduct.get(candidate.id)?.has(candidate.trimmed)) {
      resolved.set(candidate.id, null);
    }
  }

  return resolved;
}
