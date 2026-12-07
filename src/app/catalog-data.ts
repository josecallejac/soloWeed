import { normalizeForSearch } from "@/lib/tokenize";
import { getSearchTerms, matchesCatalogSearch } from "@/lib/catalog-search";
import { prisma } from "@/lib/prisma";
import {
  buildCatalogCoverage,
  catalogItemMatchesStoreFilter,
  type CatalogCoverage,
} from "@/lib/catalog-coverage";
import { Prisma } from "@prisma/client";
import type { Store } from "@prisma/client";
import { unstable_cache } from "next/cache";
import { PRODUCT_ALIASES, productSlugKey } from "@/lib/product-aliases";
import { isPublicCatalogCategory } from "@/lib/catalog-landing";
import {
  RETIRED_STORE_SLUGS,
  VISIBLE_OFFER_WHERE,
  VISIBLE_STORE_WHERE,
  filterVisibleStoreSlugs,
  resolveVisibleProductImageUrls,
  sanitizePublicImageUrl,
  visibleStoreSql,
} from "@/lib/store-visibility";

// Solo las columnas que el catálogo realmente consume: mantener este tipo
// angosto es lo que permite excluir columnas pesadas (description) de las
// queries del Home.
type CatalogProduct = Pick<Prisma.ProductGetPayload<object>, "brandKey" | "category" | "id" | "imageUrl" | "modelSlug" | "name">;

type CatalogOffer = {
  brand: string | null;
  brandKey: string | null;
  category: string;
  id: number;
  imageUrl: string | null;
  inStock: boolean;
  lastSeenAt: Date;
  normalizedTitle: string;
  originalPrice: number | null;
  price: number;
  product?: CatalogProduct | null;
  productId: number | null;
  store: { id: number; name: string; slug: string };
  storeId: number;
  title: string;
  url: string;
};
export type CatalogItem = {
  brand: string | null;
  brandKey: string | null;
  category: string;
  id: number;
  imageUrl: string | null;
  inStock: boolean;
  lastSeenAt: Date;
  maxPrice: number;
  minPrice: number;
  offerCount: number;
  originalPrice: number | null;
  product: CatalogOffer["product"];
  storeCount: number;
  stores: CatalogOffer["store"][];
  title: string;
  totalStores: number;
  url: string;
};
// Nine cards keep the initial home RSC/HTML response comfortably below the
// performance budget while the observer preloads the next page as the user
// scrolls.
export const CATALOG_PAGE_LIMIT = 9;

// El cache usa la búsqueda del usuario como parte de la key, así que sin un
// tope cualquiera puede crecer la memoria sin límite spameando queries únicas.
// Al llegar al tope se desaloja la entrada más antigua (orden de inserción del Map).
function setBounded<V>(cache: Map<string, V>, key: string, value: V, maxEntries: number) {
  if (!cache.has(key) && cache.size >= maxEntries) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

interface PageCacheEntry {
  stores: Store[];
  categories: { category: string; count: number }[];
  brands: { brand: string; brandKey: string; count: number }[];
  catalogItems: CatalogItem[];
  coverage: CatalogCoverage;
  expiresAt: number;
}
const PAGE_CACHE = new Map<string, PageCacheEntry>();
const PAGE_CACHE_TTL_MS = 60 * 1000 * 5; // 5 mins

export async function getCatalogData(
  query: string,
  selectedCategory: string,
  options?: {
    maxPrice?: number;
    minPrice?: number;
    sort?: string;
    storeFilter?: string[];
    page?: number;
    brandFilter?: string;
  },
) {
  try {

    const normalizedQuery = normalizeForSearch(query);
    const queryWhere = buildSearchWhere(normalizedQuery);
    const page = options?.page ?? 1;

    const effectiveStoreFilter = filterVisibleStoreSlugs(options?.storeFilter);
    const normalizedStoreFilter = effectiveStoreFilter.length ? effectiveStoreFilter.slice().sort().join(",") : "";
    const normalizedMinPrice = options?.minPrice !== undefined && !Number.isNaN(options.minPrice) ? options.minPrice : "";
    const normalizedMaxPrice = options?.maxPrice !== undefined && !Number.isNaN(options.maxPrice) ? options.maxPrice : "";
    const normalizedSort = options?.sort ?? "";
    const normalizedBrandFilter = options?.brandFilter ?? "";
    // El tamaño del conjunto de tiendas activas forma parte de la identidad de
    // la caché. Así una nueva tienda invalida las etiquetas 5/6 antes de que
    // expire el TTL de los productos ya agrupados.
    const [activeStoreCount, productAliasLinks] = await Promise.all([
      prisma.store.count({ where: VISIBLE_STORE_WHERE }),
      getCatalogProductAliasLinks(),
    ]);

    const cacheKey = `${normalizedQuery}|${selectedCategory}|${normalizedStoreFilter}|${normalizedMinPrice}|${normalizedMaxPrice}|${normalizedSort}|${normalizedBrandFilter}|stores=${activeStoreCount}`;
    const cached = PAGE_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      const { items: pageItems, totalItems } = selectCatalogPageItems(cached.catalogItems, selectedCategory, options?.sort, page);
      const totalPages = Math.max(1, Math.ceil(totalItems / CATALOG_PAGE_LIMIT));

      return {
        dbReady: true,
        stores: cached.stores,
        offers: pageItems,
        categories: cached.categories,
        brands: cached.brands,
        page,
        totalPages,
        coverage: cached.coverage,
      };
    }

    const categoryFilterSql = selectedCategory ? Prisma.sql`AND "Offer"."category" = ${selectedCategory}` : Prisma.empty;

    const [stores, offersRaw, { categories, brands: brandsGlobal, brandsByCategory }] = await Promise.all([
      prisma.store.findMany({ where: VISIBLE_STORE_WHERE, orderBy: { name: "asc" } }),
      prisma.$queryRaw(Prisma.sql`
         -- Solo las columnas que consume el catálogo: excluir description (texto
         -- largo) reduce el I/O de cada render.
        SELECT "Offer"."id", "Offer"."storeId", "Offer"."productId", "Offer"."url",
               "Offer"."title", "Offer"."normalizedTitle", "Offer"."brand",
               "Offer"."brandKey", "Offer"."category", "Offer"."imageUrl",
               "Offer"."price", "Offer"."originalPrice", "Offer"."inStock",
               "Offer"."lastSeenAt"
        FROM "Offer"
        INNER JOIN "Store" ON "Offer"."storeId" = "Store"."id"
         WHERE ${visibleStoreSql("Store")} ${categoryFilterSql}
         ORDER BY "Offer"."inStock" DESC, "Offer"."price" ASC, "Offer"."updatedAt" DESC
       `),
      getComparableFiltersCounts(normalizedQuery, queryWhere),
    ]);
    // El número de tiendas activas es la fuente de verdad del render. La
    // cobertura de productos permanece cacheada, pero recibe este valor para
    // que habilitar/deshabilitar una tienda no deje etiquetas obsoletas como
    // 5/6 mostrado como 100%.
    const coverage = await getProductCoverage(stores.length);

    // La lista de marcas del sidebar depende de la categoría activa: con categoría
    // seleccionada solo se muestran las marcas que tienen productos en ella (evita
    // combinaciones marca+categoría con 0 resultados). Sin categoría, todas.
    const brands = selectedCategory ? (brandsByCategory[selectedCategory] ?? []) : brandsGlobal;

    // Reconstruct offers from raw query results (bypasses Prisma strict type coercion)
    const storeById = new Map(stores.map((s) => [s.id, s]));

    const rawOffers = offersRaw as Array<Record<string, unknown>>;
    const offersWithStore: CatalogOffer[] = [];
    for (const row of rawOffers) {
      const store = storeById.get(row.storeId as number);
      if (!store) continue;
      offersWithStore.push({
        id: row.id as number,
        storeId: row.storeId as number,
        productId: (row.productId === "null" || row.productId === "" || row.productId === null) ? null : Number(row.productId),
        url: row.url as string,
        title: row.title as string,
        normalizedTitle: row.normalizedTitle as string,
        brand: row.brand as string | null,
        brandKey: row.brandKey as string | null,
        category: row.category as string,
        imageUrl: sanitizePublicImageUrl(row.imageUrl as string | null),
        price: row.price as number,
        originalPrice: row.originalPrice as number | null,
        inStock: Boolean(row.inStock),
        lastSeenAt: row.lastSeenAt as Date,
        store: { id: store.id, name: store.name, slug: store.slug },
      });
    }

    // Los alias editoriales se agrupan en memoria bajo el Product canonico. No
    // se mueven ofertas en la base: esto conserva enlaces protegidos e historial.
    const canonicalOffers = remapCatalogOfferProductIds(offersWithStore, productAliasLinks);

    // Apply where clause filtering in JS
    const initialMatched = canonicalOffers.filter((o) => {
      if (!matchesCatalogSearch(o, normalizedQuery)) return false;
      if (selectedCategory && o.category !== selectedCategory) return false;
      if (options?.brandFilter && o.brandKey !== options.brandFilter) return false;
      return true;
    });

    // Expande el producto completo. Los filtros de tienda y marca seleccionan
    // comparables, no recortan sus ofertas: así una tienda elegida conserva el
    // resto de precios con los que debe compararse.
    const matchedProductIds = new Set(initialMatched.map((o) => o.productId).filter(Boolean));
    const initialMatchedIds = new Set(initialMatched.map((o) => o.id));
    const expandedOffers = canonicalOffers.filter((o) => {
      if (o.productId && matchedProductIds.has(o.productId)) {
        if (selectedCategory && o.category !== selectedCategory) return false;
        return true;
      }
      return initialMatchedIds.has(o.id);
    });

    const filteredOffers = expandedOffers;

    // Batch-fetch products for offers that have productId (workaround for Prisma SQLite bulk include issue)
    const visibleOfferImagesByProductId = new Map<number, Set<string>>();
    for (const offer of filteredOffers) {
      if (!offer.productId || !offer.imageUrl) continue;
      const trimmed = offer.imageUrl.trim();
      if (!trimmed) continue;
      const images = visibleOfferImagesByProductId.get(offer.productId) ?? new Set<string>();
      images.add(trimmed);
      visibleOfferImagesByProductId.set(offer.productId, images);
    }
    const productIds = [...new Set(filteredOffers.map((o) => o.productId).filter(Boolean))] as number[];
    const productMap = new Map<number, CatalogOffer["product"]>();
    if (productIds.length > 0) {
      const products = await prisma.product.findMany({
        where: { id: { in: productIds } },
        select: { brandKey: true, category: true, id: true, imageUrl: true, modelSlug: true, name: true },
      });
      const safeProductImages = await resolveVisibleProductImageUrls(products, {
        visibleOfferImagesByProductId,
        visibleImagesComplete: !selectedCategory,
      });
      for (const p of products) {
        productMap.set(p.id, { ...p, imageUrl: safeProductImages.get(p.id) ?? null });
      }
    }
    const offers = filteredOffers.map((o): CatalogOffer => ({
      ...o,
      product: o.productId ? productMap.get(o.productId) ?? null : null,
    }));

    const totalStores = stores.length;
    let catalogItems = buildCatalogItems(offers)
      .filter(hasCatalogVisibility)
      .filter((item) => catalogItemMatchesStoreFilter(item.stores, effectiveStoreFilter))
      .filter((item) => !options?.brandFilter || item.brandKey === options.brandFilter)
      .map((item) => ({ ...item, totalStores }));

    if (options?.minPrice !== undefined && !Number.isNaN(options.minPrice)) {
      catalogItems = catalogItems.filter((item) => item.minPrice >= options.minPrice!);
    }

    if (options?.maxPrice !== undefined && !Number.isNaN(options.maxPrice)) {
      catalogItems = catalogItems.filter((item) => item.minPrice <= options.maxPrice!);
    }

    if (options?.sort === "price_asc") {
      catalogItems.sort((first, second) => first.minPrice - second.minPrice);
    } else if (options?.sort === "price_desc") {
      catalogItems.sort((first, second) => second.minPrice - first.minPrice);
    } else if (options?.sort === "stores_desc") {
      catalogItems.sort((first, second) => second.storeCount - first.storeCount || first.minPrice - second.minPrice);
    } else if (options?.sort === "name_asc") {
      catalogItems.sort((first, second) => first.title.localeCompare(second.title, "es-CL"));
    }

    // Cada entrada guarda el catálogo completo del filtro: tope bajo a propósito.
    setBounded(PAGE_CACHE, cacheKey, {
      stores,
      categories,
      brands,
      catalogItems,
      coverage,
      expiresAt: Date.now() + PAGE_CACHE_TTL_MS,
    }, 50);

    const { items: pageItems, totalItems } = selectCatalogPageItems(catalogItems, selectedCategory, options?.sort, page);
    const totalPages = Math.max(1, Math.ceil(totalItems / CATALOG_PAGE_LIMIT));

    return {
      dbReady: true,
      stores,
      offers: pageItems,
      categories,
      brands,
      page,
      totalPages,
      coverage,
    };
  } catch (err) {
    console.error("getCatalogData failed:", err);
    return {
      dbReady: false,
      stores: [],
      offers: [],
      categories: [],
      brands: [],
      page: 1,
      totalPages: 1,
      coverage: buildCatalogCoverage([], 0),
    };
  }
}

function safeCache<Args extends unknown[], R>(
  fn: (...args: Args) => Promise<R>,
  keyParts?: string[],
  options?: { revalidate?: number | false; tags?: string[] }
): (...args: Args) => Promise<R> {
  const cached = unstable_cache(fn, keyParts, options);
  return async (...args: Args): Promise<R> => {
    try {
      return await cached(...args);
    } catch {
      return await fn(...args);
    }
  };
}

type CatalogProductAliasLink = {
  aliasId: number;
  canonicalId: number;
};

// Resuelve los alias editoriales contra los IDs vivos de PostgreSQL. El mapa
// queda cacheado como JSON plano para que Next no intente serializar un Map.
const getCatalogProductAliasLinks = safeCache(
  async (): Promise<CatalogProductAliasLink[]> => {
    const lookupKeys = Array.from(
      new Map(
        PRODUCT_ALIASES.flatMap((entry) => [entry.alias, entry.canonical]).map((key) => [
          productSlugKey(key.brandKey, key.modelSlug),
          key,
        ]),
      ).values(),
    );

    if (lookupKeys.length === 0) {
      return [];
    }

    const products = await prisma.product.findMany({
      where: {
        OR: lookupKeys.map((key) => ({ brandKey: key.brandKey, modelSlug: key.modelSlug })),
      },
      select: { id: true, brandKey: true, modelSlug: true },
    });
    const productsBySlug = new Map(
      products
        .filter((product) => product.brandKey && product.modelSlug)
        .map((product) => [productSlugKey(product.brandKey!, product.modelSlug!), product]),
    );

    return PRODUCT_ALIASES.flatMap((entry) => {
      const aliasProduct = productsBySlug.get(productSlugKey(entry.alias.brandKey, entry.alias.modelSlug));
      const canonicalProduct = productsBySlug.get(productSlugKey(entry.canonical.brandKey, entry.canonical.modelSlug));
      if (!aliasProduct || !canonicalProduct || aliasProduct.id === canonicalProduct.id) {
        return [];
      }
      return [{ aliasId: aliasProduct.id, canonicalId: canonicalProduct.id }];
    });
  },
  ["catalog-product-alias-links"],
  { revalidate: 300 },
);

function remapCatalogOfferProductIds(offers: CatalogOffer[], links: CatalogProductAliasLink[]) {
  if (links.length === 0) {
    return offers;
  }

  const canonicalByAliasId = new Map(links.map((link) => [link.aliasId, link.canonicalId]));
  return offers.map((offer) => {
    const canonicalId = offer.productId ? canonicalByAliasId.get(offer.productId) : undefined;
    return canonicalId ? { ...offer, productId: canonicalId } : offer;
  });
}

// Agregado global sobre toda la tabla Offer: cambia solo con scrapes/curación,
// así que se cachea compartido (Next data cache) en vez de recalcularse por render.
const getProductCoverage = safeCache(
  async (totalStores: number) => {
    const aliasLinks = await getCatalogProductAliasLinks();
    const canonicalByAliasId = new Map(aliasLinks.map((link) => [link.aliasId, link.canonicalId]));
    const covRows = await prisma.$queryRaw<Array<{ productId: number | bigint; storeId: number | bigint }>>`
      SELECT "Offer"."productId", "Offer"."storeId"
      FROM "Offer"
      INNER JOIN "Store" ON "Offer"."storeId" = "Store"."id"
      WHERE "Offer"."productId" IS NOT NULL AND ${visibleStoreSql("Store")}
    `;
    const storesByProduct = new Map<number, Set<number>>();
    for (const row of covRows) {
      const productId = Number(row.productId);
      const canonicalId = canonicalByAliasId.get(productId) ?? productId;
      const stores = storesByProduct.get(canonicalId) ?? new Set<number>();
      stores.add(Number(row.storeId));
      storesByProduct.set(canonicalId, stores);
    }
    return buildCatalogCoverage([...storesByProduct.values()].map((stores) => stores.size), totalStores);
  },
  ["home-product-coverage", ...RETIRED_STORE_SLUGS],
  { revalidate: 300 },
);

function selectCatalogPageItems(items: CatalogItem[], selectedCategory: string, sort?: string, page = 1) {
  const getPageSlice = (list: CatalogItem[]) => {
    const start = (page - 1) * CATALOG_PAGE_LIMIT;
    return { items: list.slice(start, start + CATALOG_PAGE_LIMIT), totalItems: list.length };
  };

  if (selectedCategory || sort) {
    return getPageSlice(items);
  }

  const byCategory = new Map<string, CatalogItem[]>();

  for (const item of items) {
    const categoryItems = byCategory.get(item.category) ?? [];
    categoryItems.push(item);
    byCategory.set(item.category, categoryItems);
  }

  for (const [category, categoryItems] of byCategory.entries()) {
    categoryItems.sort((first, second) => second.storeCount - first.storeCount || first.minPrice - second.minPrice);
    byCategory.set(category, categoryItems);
  }

  const categories = [...byCategory.keys()].sort((first, second) => {
    const firstMin = byCategory.get(first)?.[0]?.minPrice ?? Number.MAX_SAFE_INTEGER;
    const secondMin = byCategory.get(second)?.[0]?.minPrice ?? Number.MAX_SAFE_INTEGER;

    return firstMin - secondMin || first.localeCompare(second);
  });

  // Phase 1: prioritize items with 4+ stores
  const selected: CatalogItem[] = [];
  const remaining = new Map<string, CatalogItem[]>();

  for (const [category, categoryItems] of byCategory.entries()) {
    const fourStore = categoryItems.filter((item) => item.storeCount >= 4);
    const other = categoryItems.filter((item) => item.storeCount < 4);
    for (const item of fourStore) selected.push(item);
    remaining.set(category, other);
  }

  // Phase 2: round-robin to fill remaining items (no cap, pagination handles slicing)
  const catList = [...categories];
  while (catList.some((category) => (remaining.get(category)?.length ?? 0) > 0)) {
    for (const category of catList) {
      const next = remaining.get(category)?.shift();
      if (next) selected.push(next);
    }
  }

  return getPageSlice(selected);
}

function buildSearchWhere(normalizedQuery: string): Prisma.OfferWhereInput {
  const terms = getSearchTerms(normalizedQuery);

  if (terms.length === 0) {
    return {};
  }

  return {
    AND: terms.map((term) => ({
      OR: [
        { normalizedTitle: { contains: term, mode: "insensitive" } },
        { brand: { contains: term, mode: "insensitive" } },
        { category: { contains: term, mode: "insensitive" } },
      ],
    })),
  };
}

// Los counts solo dependen de la búsqueda (no de categoría/tienda/orden), y los
// datos cambian con scrapes/curación: cache compartido de Next (la key incluye
// los argumentos) en vez de Maps en memoria por instancia.
const getComparableFiltersCounts = safeCache(
  async (normalizedQuery: string, where: Prisma.OfferWhereInput) => {
  void normalizedQuery;
  const aliasLinks = await getCatalogProductAliasLinks();
  const canonicalByAliasId = new Map(aliasLinks.map((link) => [link.aliasId, link.canonicalId]));
  const canonicalProductId = (productId: number | null) =>
    productId ? canonicalByAliasId.get(productId) ?? productId : null;
  const baseOffers = await prisma.offer.findMany({
    where: { AND: [where, VISIBLE_OFFER_WHERE] },
    select: {
      id: true,
      storeId: true,
      productId: true,
      url: true,
      title: true,
      normalizedTitle: true,
      brand: true,
      brandKey: true,
      category: true,
      imageUrl: true,
      price: true,
      originalPrice: true,
      inStock: true,
      lastSeenAt: true,
      store: { select: { id: true, name: true, slug: true } },
    },
  });

  // Batch-fetch products for offers that have productId (workaround for Prisma SQLite bulk include issue)
  const productIds = [...new Set(baseOffers.map((o) => canonicalProductId(o.productId)).filter(Boolean))] as number[];
  const productMap = new Map<number, CatalogOffer["product"]>();
  if (productIds.length > 0) {
    const products = await prisma.product.findMany({
      where: { id: { in: productIds } },
      select: { brandKey: true, category: true, id: true, imageUrl: true, modelSlug: true, name: true },
    });
    for (const p of products) productMap.set(p.id, p);
  }
  const offers = baseOffers.map((o): CatalogOffer => {
    const productId = canonicalProductId(o.productId);
    return {
      ...o,
      productId,
      product: productId ? productMap.get(productId) ?? null : null,
    };
  });

  const catalogItems = buildCatalogItems(offers).filter(hasCatalogCategoryVisibility);

  const categoriesMap = new Map<string, number>();
  const brandsMap = new Map<string, { brand: string; count: number }>();
  // Marcas agrupadas por categoría para poder scopear la lista del sidebar según la
  // categoría activa (ver getCatalogData). Se acumula en el mismo recorrido.
  const brandsByCategoryMap = new Map<string, Map<string, { brand: string; count: number }>>();

  for (const item of catalogItems) {
    categoriesMap.set(item.category, (categoriesMap.get(item.category) ?? 0) + 1);
    if (item.brandKey && item.brand) {
      const existing = brandsMap.get(item.brandKey);
      if (existing) {
        existing.count++;
      } else {
        brandsMap.set(item.brandKey, { brand: item.brand, count: 1 });
      }

      let byCat = brandsByCategoryMap.get(item.category);
      if (!byCat) {
        byCat = new Map();
        brandsByCategoryMap.set(item.category, byCat);
      }
      const existingInCat = byCat.get(item.brandKey);
      if (existingInCat) {
        existingInCat.count++;
      } else {
        byCat.set(item.brandKey, { brand: item.brand, count: 1 });
      }
    }
  }

  const sortBrands = (map: Map<string, { brand: string; count: number }>) =>
    [...map.entries()]
      .filter(([, data]) => data.count > 0)
      .map(([brandKey, data]) => ({ brandKey, brand: data.brand, count: data.count }))
      .sort((first, second) => first.brand.localeCompare(second.brand));

  const categoryCounts = [...categoriesMap]
    .filter(([, count]) => count > 0)
    .map(([category, count]) => ({ category, count }))
    .sort((first, second) => first.category.localeCompare(second.category));

  const brandCounts = sortBrands(brandsMap);

  // Objeto plano (no Map) porque unstable_cache serializa el resultado a JSON.
  const brandsByCategory: Record<string, ReturnType<typeof sortBrands>> = {};
  for (const [category, map] of brandsByCategoryMap) {
    brandsByCategory[category] = sortBrands(map);
  }

  return { categories: categoryCounts, brands: brandCounts, brandsByCategory };
  },
  ["home-filter-counts", ...RETIRED_STORE_SLUGS],
  { revalidate: 300 },
);


function buildCatalogItems(offers: CatalogOffer[]) {
  const offersByCategory = new Map<string, CatalogOffer[]>();

  for (const offer of offers) {
    const offerCategory = offer.product?.category ?? offer.category;
    const categoryOffers = offersByCategory.get(offerCategory) ?? [];

    categoryOffers.push(offer);
    offersByCategory.set(offerCategory, categoryOffers);
  }

  const items = [...offersByCategory.values()].flatMap(buildCatalogCategoryItems);

  debugCatalogItems(items);

  return sortCatalogItems(items);
}

function debugCatalogItems(items: CatalogItem[]) {
  const category = process.env.CATALOG_DEBUG_CATEGORY;

  if (!category) return;

  for (const item of items.filter((entry) => entry.category === category && entry.storeCount > 1).sort((first, second) => first.title.localeCompare(second.title))) {
    console.log(
      JSON.stringify({
        brand: item.brand,
        hasProduct: Boolean(item.product),
        offerCount: item.offerCount,
        price: [item.minPrice, item.maxPrice],
        stores: item.stores.map((store) => store.name),
        title: item.title,
      }),
    );
  }
}

function buildCatalogCategoryItems(offers: CatalogOffer[]) {
  // Phase 1: pre-group by productId so same-product offers always stay together
  const byProduct = new Map<number, CatalogOffer[]>();
  const noProductOffers: CatalogOffer[] = [];

  for (const offer of offers) {
    if (offer.productId) {
      if (!byProduct.has(offer.productId)) byProduct.set(offer.productId, []);
      byProduct.get(offer.productId)!.push(offer);
    } else {
      noProductOffers.push(offer);
    }
  }

  // Start with one group per productId
  const groups: CatalogOffer[][] = [...byProduct.values()];

  // Uncurated offers are always singletons in the frontend.
  // Fuzzy matching is now strictly delegated to the backend curation scripts.
  for (const offer of noProductOffers) {
    groups.push([offer]);
  }

  return groups.map(buildCatalogItem);
}

function sortCatalogItems(items: CatalogItem[]) {
  return items.sort((first, second) => {
    if (first.inStock !== second.inStock) {
      return first.inStock ? -1 : 1;
    }

    if (first.minPrice !== second.minPrice) {
      return first.minPrice - second.minPrice;
    }

    return second.lastSeenAt.getTime() - first.lastSeenAt.getTime();
  });
}

function buildCatalogItem(offers: CatalogOffer[]): CatalogItem {
  const sortedOffers = [...offers].sort(compareCatalogOffers);
  const representative = sortedOffers[0];
  const productOffer = sortedOffers.find((offer) => offer.product) ?? representative;
  const canonicalProduct = sortedOffers.find((offer) => offer.product?.name?.trim())?.product ?? productOffer.product;
  const stores = Array.from(new Map(offers.map((offer) => [offer.store.id, offer.store])).values()).sort((first, second) =>
    first.name.localeCompare(second.name),
  );
  const prices = offers.filter((offer) => offer.inStock && offer.price > 0).map((offer) => offer.price);
  const lastSeenAt = new Date(Math.max(...offers.map((offer) => offer.lastSeenAt.getTime())));
  // Prefer real product store count over fuzzy grouping
  const productOffers = productOffer.productId
    ? offers.filter((offer) => offer.productId === productOffer.productId)
    : offers;
  const productStores = Array.from(new Map(productOffers.map((offer) => [offer.store.id, offer.store])).values());

  return {
    brand: getCatalogBrand(offers),
    brandKey: getCatalogBrandKey(offers),
    category: representative.category,
    id: representative.id,
    imageUrl:
      sanitizePublicImageUrl(representative.imageUrl) ??
      sanitizePublicImageUrl(productOffer.product?.imageUrl) ??
      offers.map((offer) => sanitizePublicImageUrl(offer.imageUrl)).find(Boolean) ??
      null,
    inStock: offers.some((offer) => offer.inStock),
    lastSeenAt,
    maxPrice: prices.length > 0 ? Math.max(...prices) : 0,
    minPrice: prices.length > 0 ? Math.min(...prices) : 0,
    offerCount: offers.length,
    originalPrice: representative.originalPrice,
    product: canonicalProduct,
    storeCount: productOffer.productId ? productStores.length : stores.length,
    stores,
    title: canonicalProduct?.name?.trim() || getCatalogTitle(offers, representative),
    totalStores: 0,
    url: representative.url,
  };
}

function hasCatalogComparison(item: CatalogItem) {
  return item.storeCount > 1;
}

function hasCatalogVisibility(item: CatalogItem) {
  if (!isPublicCatalogCategory(item.category)) return false;
  return hasCatalogComparison(item);
}

function hasCatalogCategoryVisibility(item: CatalogItem) {
  if (!isPublicCatalogCategory(item.category)) return false;
  return hasCatalogComparison(item);
}

function compareCatalogOffers(first: CatalogOffer, second: CatalogOffer) {
  if (first.inStock !== second.inStock) {
    return first.inStock ? -1 : 1;
  }

  if (first.price !== second.price) {
    return first.price - second.price;
  }

  if (Boolean(first.product) !== Boolean(second.product)) {
    return first.product ? -1 : 1;
  }

  return second.lastSeenAt.getTime() - first.lastSeenAt.getTime();
}

function getCatalogTitle(offers: CatalogOffer[], representative: CatalogOffer) {
  return offers
    .map((offer) => cleanCatalogTitle(offer.title))
    .sort((first, second) => first.length - second.length || first.localeCompare(second))[0] ?? cleanCatalogTitle(representative.title);
}

function cleanCatalogTitle(value: string) {
  return value
    .replace(/&quot;/g, '"')
    .replace(/\s*\|\s*PIRANHA\s*$/i, "")
    .replace(/\s*-\s*GB The Green Brand\s*$/i, "")
    .replace(/\s*[–-]\s*Grow\s*Barato\s*Chile\s*$/i, "")
    .replace(/\s*\((?:color|diseno|diseño)\s+(?:a\s+eleccion|aleatorio)\)\s*/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getCatalogBrand(offers: CatalogOffer[]) {
  const brands = offers.map((offer) => offer.brand).filter(Boolean) as string[];

  if (brands.length === 0) {
    return null;
  }

  return brands.sort((first, second) => first.length - second.length || first.localeCompare(second))[0];
}

function getCatalogBrandKey(offers: CatalogOffer[]) {
  const brandKeys = offers.map((offer) => offer.brandKey).filter(Boolean) as string[];

  if (brandKeys.length === 0) {
    return null;
  }

  return brandKeys.sort((first, second) => first.length - second.length || first.localeCompare(second))[0];
}
