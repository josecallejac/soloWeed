import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { SITE_URL, productPath } from "@/lib/site";
import { isProductAlias, productSlugKey, resolveProductSlug } from "@/lib/product-aliases";
import { brandLandingPath, categoryLandingPath, catalogSegmentSlug, isPublicCatalogCategory } from "@/lib/catalog-landing";
import { VISIBLE_OFFER_WHERE, visibleStoreSql } from "@/lib/store-visibility";

// El sitemap depende del catalogo vivo. No debe conectarse a la base durante
// el build: en produccion se genera bajo demanda y, ante una caida puntual,
// al menos conserva la entrada principal del sitio.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const homeEntry: MetadataRoute.Sitemap[number] = {
    url: SITE_URL,
    lastModified: new Date(),
    changeFrequency: "daily",
    priority: 1,
  };

  try {
    const [products, landingRows] = await Promise.all([
      prisma.product.findMany({
        where: {
          brandKey: { not: null },
          modelSlug: { not: null },
          offers: { some: VISIBLE_OFFER_WHERE },
        },
        select: {
          brandKey: true,
          modelSlug: true,
          updatedAt: true,
          offers: {
            where: VISIBLE_OFFER_WHERE,
            select: { lastSeenAt: true },
            orderBy: { lastSeenAt: "desc" },
            take: 1,
          },
        },
        orderBy: { id: "asc" },
      }),
      // Keep the regular product URL query small (`take: 1`) while using one
      // aggregate for landing-page eligibility and last-modified timestamps.
      prisma.$queryRaw<Array<{ brand: string | null; brandKey: string | null; category: string; lastModified: Date }>>`
        SELECT p."brand", p."brandKey", p."category", MAX(o."lastSeenAt") AS "lastModified"
        FROM "Product" p
        INNER JOIN "Offer" o ON o."productId" = p."id"
        INNER JOIN "Store" s ON s."id" = o."storeId" AND ${visibleStoreSql("s")}
        GROUP BY p."id", p."brand", p."brandKey", p."category"
        HAVING COUNT(DISTINCT o."storeId") > 1
      `,
    ]);

    const categories = new Map<string, { category: string; lastModified: Date }>();
    const brands = new Map<string, Date>();
    for (const row of landingRows) {
      if (!isPublicCatalogCategory(row.category)) continue;

      const lastModified = row.lastModified;
      const categorySlug = catalogSegmentSlug(row.category);
      if (categorySlug) {
        const current = categories.get(categorySlug);
        if (!current || lastModified > current.lastModified) {
          categories.set(categorySlug, { category: row.category, lastModified });
        }
      }
      if (row.brand?.trim() && row.brandKey) {
        const current = brands.get(row.brandKey);
        if (!current || lastModified > current) brands.set(row.brandKey, lastModified);
      }
    }

    const productEntries = new Map<string, { brandKey: string; modelSlug: string; lastModified: Date }>();
    const pendingCanonicalAliases = new Map<string, { brandKey: string; modelSlug: string; lastModified: Date }>();

    for (const product of products) {
      const brandKey = product.brandKey!;
      const modelSlug = product.modelSlug!;
      const lastModified = product.offers[0]?.lastSeenAt ?? product.updatedAt;
      if (!isProductAlias(brandKey, modelSlug)) {
        const key = productSlugKey(brandKey, modelSlug);
        const pending = pendingCanonicalAliases.get(key);
        const mergedLastModified =
          pending && pending.lastModified > lastModified ? pending.lastModified : lastModified;
        if (pending) pendingCanonicalAliases.delete(key);
        const existing = productEntries.get(key);
        if (!existing || mergedLastModified > existing.lastModified) {
          productEntries.set(key, { brandKey, modelSlug, lastModified: mergedLastModified });
        }
      } else {
        const canonical = resolveProductSlug(brandKey, modelSlug);
        const key = productSlugKey(canonical.brandKey, canonical.modelSlug);
        const existing = productEntries.get(key);
        if (existing) {
          if (lastModified > existing.lastModified) existing.lastModified = lastModified;
        } else {
          const pending = pendingCanonicalAliases.get(key);
          if (!pending || lastModified > pending.lastModified) {
            pendingCanonicalAliases.set(key, {
              brandKey: canonical.brandKey,
              modelSlug: canonical.modelSlug,
              lastModified,
            });
          }
        }
      }
    }

    if (pendingCanonicalAliases.size > 0) {
      const canonicalProducts = await prisma.product.findMany({
        where: {
          OR: [...pendingCanonicalAliases.values()].map((entry) => ({
            brandKey: entry.brandKey,
            modelSlug: entry.modelSlug,
          })),
        },
        select: { brandKey: true, modelSlug: true },
      });
      for (const canonical of canonicalProducts) {
        if (!canonical.brandKey || !canonical.modelSlug) continue;
        const key = productSlugKey(canonical.brandKey, canonical.modelSlug);
        const pending = pendingCanonicalAliases.get(key);
        if (!pending) continue;
        const existing = productEntries.get(key);
        if (!existing || pending.lastModified > existing.lastModified) {
          productEntries.set(key, pending);
        }
      }
    }

    return [
      homeEntry,
      {
        url: `${SITE_URL}/oportunidades`,
        lastModified: new Date(),
        changeFrequency: "daily" as const,
        priority: 0.8,
      },
      {
        url: `${SITE_URL}/metodologia`,
        lastModified: new Date(),
        changeFrequency: "monthly" as const,
        priority: 0.5,
      },
      ...[...categories.values()].map(({ category, lastModified }) => ({
        url: `${SITE_URL}${categoryLandingPath(category)}`,
        lastModified,
        changeFrequency: "daily" as const,
        priority: 0.7,
      })),
      ...[...brands.entries()].map(([brandKey, lastModified]) => ({
        url: `${SITE_URL}${brandLandingPath(brandKey)}`,
        lastModified,
        changeFrequency: "daily" as const,
        priority: 0.6,
      })),
      ...[...productEntries.values()].map((product) => ({
        url: `${SITE_URL}${productPath(product.brandKey, product.modelSlug)}`,
        lastModified: product.lastModified,
        changeFrequency: "daily" as const,
        priority: 0.8,
      })),
    ];
  } catch (error) {
    console.warn("No se pudo generar el sitemap completo:", error);
    return [homeEntry];
  }
}
