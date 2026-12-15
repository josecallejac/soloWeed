import { SiteHeader, BackLink } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { ParaphernaliaIcon } from "@/components/paraphernalia-icons";
import { StoreStatusRow } from "@/components/store-price-card";
import { SummaryCard } from "@/components/summary-card";
import { cleanDescription, formatDateTime, formatPrice, formatPriceRange, truncateAtBoundary } from "@/lib/format";
import Link from "next/link";
import { brandLandingPath, categoryLandingPath, formatCategoryDisplayName, isPublicCatalogCategory } from "@/lib/catalog-landing";
import { buildStorePrices, compareMatchedOffers } from "@/lib/product-detail-matching";
import { prisma } from "@/lib/prisma";
import { SITE_URL, productPath } from "@/lib/site";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import nextDynamic from "next/dynamic";
import { cache } from "react";
import { VariantSelector } from "@/components/variant-selector";
import { ProductDescription } from "@/components/product-description";
import { getVariantName, resolveSelectedVariant } from "@/lib/variant-utils";
import { ProductImageGallery } from "@/components/product-image-gallery";
import { StoreComparisonMatrix } from "@/components/store-comparison-matrix";
import { RelatedProductsCarousel } from "@/components/related-products-carousel";
import { FavoriteButton } from "@/components/favorite-button";
import { BasketButton } from "@/components/basket-button";
import { PriceAlertButton } from "@/components/price-alert-button";
import { ProductDataReport } from "@/components/product-data-report";
import { JsonLd } from "@/components/json-ld";
import { SeoBreadcrumbs } from "@/components/seo-breadcrumbs";
import { productDataReportUrl } from "@/lib/product-data-report";
import { summarizeProductDetailOffers } from "@/lib/product-detail-summary";
import { buildProductMetadata } from "@/lib/product-metadata";
import { getCatalogFreshnessHours } from "@/lib/health";
import { getCatalogFreshnessLabel, getCatalogFreshnessState } from "@/lib/catalog-freshness";
import {
  getProductAliases,
  isProductAlias,
  resolveProductSlug,
} from "@/lib/product-aliases";
import { fetchOffersPriceHistory90Days } from "@/lib/price-history-query";
import type { PriceHistoryRecord } from "@/lib/price-history";

// Carga diferida: recharts es pesado y el chart muchas veces ni se muestra;
// así queda en un chunk aparte en vez del bundle de cada página de producto.
const PriceHistoryChart = nextDynamic(() =>
  import("./price-history-chart").then((mod) => mod.PriceHistoryChart),
);

// La variante y sus precios dependen de searchParams en cada request. ISR con
// fallback no puede pasar de estatico a dinamico al abrir una ficha compilada.
// El cache de React que sigue comparte lecturas dentro del mismo request.
export const dynamic = "force-dynamic";

// Compartido entre generateMetadata y la página: una sola query por request.
const findProductBySlug = cache(async (brandKey: string, modelSlug: string) => {
  const canonical = resolveProductSlug(brandKey, modelSlug);
  const product = await prisma.product.findFirst({
    where: { brandKey: canonical.brandKey, modelSlug: canonical.modelSlug },
    include: {
      offers: {
        where: { store: { enabled: true } },
        include: {
          store: true,
          product: true,
        },
        orderBy: [{ inStock: "desc" }, { price: "asc" }, { lastSeenAt: "desc" }],
      },
    },
  });

  if (!product) {
    return null;
  }

  const aliases = getProductAliases(canonical.brandKey, canonical.modelSlug);
  const aliasProducts = aliases.length > 0
    ? await prisma.product.findMany({
        where: {
          OR: aliases.map((alias) => ({ brandKey: alias.brandKey, modelSlug: alias.modelSlug })),
        },
        include: {
          offers: {
            where: { store: { enabled: true } },
            include: {
              store: true,
              product: true,
            },
            orderBy: [{ inStock: "desc" }, { price: "asc" }, { lastSeenAt: "desc" }],
          },
        },
      })
    : [];

  const aliasOfferIds = new Set(product.offers.map((offer) => offer.id));
  const aliasOffers = aliasProducts
    .flatMap((aliasProduct) => aliasProduct.offers)
    .filter((offer) => !aliasOfferIds.has(offer.id));

  const allActiveOffers = [...product.offers, ...aliasOffers];
  const allOfferIds = allActiveOffers.map((offer) => offer.id);

  const historiesByOfferId = await fetchOffersPriceHistory90Days(prisma, allOfferIds);

  const attachHistories = <T extends { id: number }>(offer: T): T & { histories: PriceHistoryRecord[] } => ({
    ...offer,
    histories: historiesByOfferId.get(offer.id) ?? [],
  });

  const canonicalOffersWithHistory = product.offers.map(attachHistories);
  const aliasOffersWithHistory = aliasOffers.map(attachHistories);

  const mergedOffers = aliasOffersWithHistory.length > 0
    ? [...canonicalOffersWithHistory, ...aliasOffersWithHistory].sort(compareMatchedOffers)
    : canonicalOffersWithHistory;

  return {
    ...product,
    offers: mergedOffers,
  };
});

export async function generateMetadata(props: ProductDetailProps): Promise<Metadata> {
  const { slug } = await props.params;
  if (slug.length < 2) {
    return { title: "Producto no encontrado", robots: { index: false, follow: false } };
  }
  const [brandKey, ...modelParts] = slug;
  const requestedModelSlug = modelParts.join("/");
  const canonical = resolveProductSlug(brandKey, requestedModelSlug);
  const product = await findProductBySlug(brandKey, requestedModelSlug);
  if (!product) {
    return { title: "Producto no encontrado", robots: { index: false, follow: false } };
  }
  const priceSummary = summarizeProductDetailOffers(product.offers);
  return buildProductMetadata({
    product,
    canonical,
    offers: product.offers,
    priceSummary,
  });
}

type ProductDetailProps = {
  params: Promise<{
    slug: string[];
  }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};



export default async function ProductDetail(props: ProductDetailProps) {
  const { slug } = await props.params;
  const searchParams = await props.searchParams;

  // URLs legacy de un solo segmento (/productos/<slug>): si el segmento coincide
  // con un modelSlug curado, se redirige 308 a la URL canonica estable
  // /productos/<brandKey>/<modelSlug> en vez de responder 404.
  if (slug.length === 1) {
    const legacy = await prisma.product.findFirst({
      where: { modelSlug: slug[0], brandKey: { not: null } },
      select: { brandKey: true, modelSlug: true },
    });
    if (legacy?.brandKey && legacy.modelSlug) {
      permanentRedirect(productPath(legacy.brandKey, legacy.modelSlug));
    }
    notFound();
  }

  const [requestedBrandKey, ...requestedModelParts] = slug;
  const requestedModelSlug = requestedModelParts.join("/");
  if (isProductAlias(requestedBrandKey, requestedModelSlug)) {
    const canonical = resolveProductSlug(requestedBrandKey, requestedModelSlug);
    permanentRedirect(productPath(canonical.brandKey, canonical.modelSlug));
  }

  const data = await getProductData(slug);

  if (!data) {
    notFound();
  }

  const { product, stores, matchedOffers, relatedProducts } = data;
  
  // Extract variants
  const variantsSet = new Set<string>();
  matchedOffers.forEach(o => {
    const v = getVariantName(o.title, o.url);
    if (v) variantsSet.add(v);
  });
  const variants = Array.from(variantsSet).sort();
  
  // Selected variant logic
  const selectedVariantQuery = searchParams?.v as string | undefined;
  const selectedVariant = resolveSelectedVariant(variants, selectedVariantQuery);

  // Filtrar por variante solo cuando hay más de una (mismo umbral con el que se
  // muestra el selector); con 0-1 variantes se comparan todas las ofertas. Las
  // ofertas sin variante detectada se mantienen visibles en todas las variantes
  // para no descontar tiendas de la comparación.
  let visibleOffers = matchedOffers;
  if (variants.length > 1 && selectedVariant) {
    visibleOffers = matchedOffers.filter(o => {
      const variant = getVariantName(o.title, o.url);
      return variant === null || variant === selectedVariant;
    });
  }

  const hasVisibleOffers = visibleOffers.length > 0;
  const storePrices = buildStorePrices(stores, visibleOffers, product.offers);
  const storesWithPrice = storePrices.filter((row) => row.offer);
  const storesInStock = storePrices.filter((row) => row.offer?.inStock);
  const pricedStoreRows = storesWithPrice.filter((row) => row.offer!.price > 0);
  const priceSummary = summarizeProductDetailOffers(pricedStoreRows.map((row) => row.offer!));
  const { hasInStockPrice, maxPrice, minPrice, outOfStockMinPrice, priceLastSeenAt } = priceSummary;
  const priceRows = pricedStoreRows.filter((row) => !hasInStockPrice || row.offer!.inStock);
  const suggestedMatchCount = Math.max(storesWithPrice.length - 1, 0);
  const freshnessLabel = getCatalogFreshnessLabel(
    getCatalogFreshnessState(priceLastSeenAt, new Date(), getCatalogFreshnessHours()),
  );
  const reportUrl = new URL(productPath(requestedBrandKey, requestedModelSlug), SITE_URL);
  if (selectedVariant) reportUrl.searchParams.set("v", selectedVariant);
  const reportHref = productDataReportUrl({
    productId: product.id,
    productName: product.name,
    productUrl: reportUrl.href,
    variant: selectedVariant,
    offers: storesWithPrice.map((row) => ({
      storeName: row.store.name,
      title: row.offer!.title,
      url: row.offer!.url,
      price: row.offer!.price,
      inStock: row.offer!.inStock,
    })),
  });

  // Collect unique image URLs for the thumbnail gallery
  const galleryImages: Array<{ url: string; source: string }> = [];
  const imageSet = new Set<string>();

  if (product.imageUrl) {
    galleryImages.push({ url: product.imageUrl, source: "Original" });
    imageSet.add(product.imageUrl);
  }

  for (const row of storesWithPrice) {
    if (row.offer?.imageUrl && !imageSet.has(row.offer.imageUrl)) {
      imageSet.add(row.offer.imageUrl);
      galleryImages.push({ url: row.offer.imageUrl, source: row.store.name });
    }
  }

  const imageUrl = product.imageUrl ?? product.offers[0]?.imageUrl ?? storesWithPrice[0]?.offer?.imageUrl;
  const rawDescription =
    storesWithPrice.find((row) => row.offer?.description)?.offer?.description ??
    product.offers.find((offer) => offer.description)?.description;
  const fullDescription = cleanDescription(rawDescription);
  // El texto que revela "Ver mas" se recorta a un parrafo (el copy scrapeado
  // llega a >2.000 chars y resulta un muro). El SEO usa el texto completo.
  const displayDescription = truncateAtBoundary(fullDescription, 420);
  const shortDescription = product.shortDescription?.trim() || undefined;
  // Para SEO usamos el resumen si existe (largo ideal); si no, el texto completo limpio.
  const seoDescription = shortDescription ?? (fullDescription || undefined);
  const coverage = stores.length > 0 ? Math.round((storesWithPrice.length / stores.length) * 100) : 0;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    ...(product.brand ? { brand: { "@type": "Brand", name: product.brand } } : {}),
    category: product.category,
    ...(imageUrl ? { image: imageUrl } : {}),
    ...(seoDescription ? { description: seoDescription } : {}),
    ...(product.brandKey && product.modelSlug
      ? { url: `${SITE_URL}${productPath(product.brandKey, product.modelSlug)}` }
      : {}),
    ...(minPrice !== undefined && maxPrice !== undefined
      ? {
          offers: {
            "@type": "AggregateOffer",
            priceCurrency: "CLP",
            lowPrice: minPrice,
            highPrice: maxPrice,
            offerCount: priceRows.length,
            availability:
              storesInStock.length > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
            offers: priceRows.map((row) => ({
              "@type": "Offer",
              price: row.offer!.price,
              priceCurrency: "CLP",
              availability: row.offer!.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
              seller: {
                "@type": "Organization",
                name: row.store.name,
              },
              url: row.offer!.url,
            })),
          },
        }
      : {}),
  };

  const bestPriceStoreName = priceRows.find((r) => r.offer?.price === minPrice)?.store.name;

  return (
    <div className="min-h-screen overflow-x-clip bg-[#f6f6f3] dark:bg-[#050507] text-[#09090b] dark:text-[#fafafa] transition-colors duration-300 font-sans">
      <JsonLd data={jsonLd} />

      <SiteHeader subtitle="Comparador" trailing={<BackLink />} />

      <main id="main-content">
      {/* Product Hero Section (Zero Gradients) */}
      <section className="border-b border-black/10 dark:border-white/10 bg-[#ecece7] dark:bg-[#09090d] text-[#09090b] dark:text-white transition-colors duration-300">
        <div className="mx-auto w-full max-w-7xl px-5 py-8 sm:px-8 lg:px-10 lg:py-12">
          <div className="grid grid-cols-1 gap-8 lg:gap-10 lg:grid-cols-[0.88fr_1.12fr] lg:items-start">
            {/* Gallery Column */}
            <div className="min-w-0">
              <ProductImageGallery images={galleryImages} productName={product.name} />
            </div>

            {/* Product Details & Summary Header */}
            <div className="min-w-0">
              {/* Breadcrumbs */}
              <SeoBreadcrumbs
                items={[
                  { name: "Inicio", href: "/" },
                  ...(isPublicCatalogCategory(product.category)
                    ? [{ name: formatCategoryDisplayName(product.category), href: categoryLandingPath(product.category) }]
                    : []),
                  {
                    name: product.name,
                    href: product.brandKey && product.modelSlug
                      ? productPath(product.brandKey, product.modelSlug)
                      : productPath(
                          resolveProductSlug(requestedBrandKey, requestedModelSlug).brandKey,
                          resolveProductSlug(requestedBrandKey, requestedModelSlug).modelSlug
                        ),
                    current: true,
                  },
                ]}
              />

              {/* Taxonomy Badges & Coverage Pill */}
              <div className="flex flex-wrap items-center gap-2">
                {isPublicCatalogCategory(product.category) ? (
                  <Link
                    href={categoryLandingPath(product.category)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1 text-xs font-bold text-accent-foreground transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <ParaphernaliaIcon category={product.category} className="size-3.5" />
                    {formatCategoryDisplayName(product.category)}
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1 text-xs font-bold text-accent-foreground">
                    <ParaphernaliaIcon category={product.category} className="size-3.5" />
                    {formatCategoryDisplayName(product.category)}
                  </span>
                )}
                {product.brand ? (
                  product.brandKey ? (
                    <Link
                      href={brandLandingPath(product.brandKey)}
                      className="rounded-lg border border-black/10 dark:border-white/15 bg-white dark:bg-[#14141a] px-3 py-1 text-xs font-semibold text-zinc-800 dark:text-white/85 transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      {product.brand}
                    </Link>
                  ) : (
                    <span className="rounded-lg border border-black/10 dark:border-white/15 bg-white dark:bg-[#14141a] px-3 py-1 text-xs font-semibold text-zinc-800 dark:text-white/85">
                      {product.brand}
                    </span>
                  )
                ) : null}
                <span className="rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#14141a] px-3 py-1 text-xs font-semibold font-mono tabular-nums text-zinc-700 dark:text-white/70">
                  Disponible en {storesWithPrice.length} / {stores.length} tiendas
                </span>
              </div>

              {/* Product Title */}
              <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
                <h1 className="max-w-4xl text-3xl sm:text-5xl font-extrabold font-display leading-[1.03] tracking-[-0.03em] text-[#09090b] dark:text-white">
                  {product.name}
                </h1>
                {product.brandKey && product.modelSlug ? (
                  <div className="flex flex-wrap gap-2">
                    <FavoriteButton
                      compact
                      item={{
                        id: product.id,
                        title: product.name,
                        href: productPath(product.brandKey, product.modelSlug),
                        price: minPrice ?? 0,
                        category: product.category,
                        brand: product.brand,
                        storeCount: storesWithPrice.length,
                        imageUrl: imageUrl ?? null,
                      }}
                    />
                    <BasketButton
                      compact
                      item={{
                        id: product.id,
                        title: product.name,
                        href: productPath(product.brandKey, product.modelSlug),
                        price: minPrice ?? 0,
                        category: product.category,
                        brand: product.brand,
                        storeCount: storesWithPrice.length,
                        imageUrl: imageUrl ?? null,
                      }}
                    />
                    <PriceAlertButton
                      compact
                      item={{
                        productId: product.id,
                        title: product.name,
                        href: productPath(product.brandKey, product.modelSlug),
                        targetPrice: minPrice ?? 0,
                        currentPrice: minPrice ?? 0,
                        category: product.category,
                        brand: product.brand,
                        storeCount: storesWithPrice.length,
                        imageUrl: imageUrl ?? null,
                      }}
                    />
                  </div>
                ) : null}
              </div>

              {/* Best Price & Savings Callout Box */}
              {minPrice !== undefined ? (
                <div className="relative overflow-hidden mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-white dark:bg-[#0c0c10] border border-black/12 dark:border-white/12 p-5 pl-6 sm:p-6 sm:pl-7 shadow-[0_20px_44px_-22px_rgba(9,9,11,0.14)] dark:shadow-[0_24px_48px_-20px_rgba(0,0,0,0.75)]">
                  <span aria-hidden="true" className="absolute inset-y-4 left-0 w-1 rounded-r-full bg-accent" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="block text-xs font-semibold text-zinc-500 dark:text-white/55">
                        {hasInStockPrice ? "Mejor precio disponible" : "Menor precio detectado · sin stock"}
                      </span>
                      {bestPriceStoreName && (
                        <span className="rounded-md bg-accent px-2 py-0.5 text-[11px] font-bold text-accent-foreground">
                          en {bestPriceStoreName}
                        </span>
                      )}
                    </div>
                    <span className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight tabular-nums text-[#09090b] dark:text-accent-text font-mono">
                      {formatPrice(minPrice)}
                    </span>
                  </div>

                  {maxPrice !== undefined && maxPrice > minPrice ? (
                    <div className="rounded-xl bg-[#f6f6f3] dark:bg-[#14141a] border border-black/10 dark:border-accent/30 px-4 py-3">
                      <span className="block text-[11px] font-semibold text-zinc-500 dark:text-white/55">
                        Ahorro máximo
                      </span>
                      <span className="mt-0.5 block text-sm font-mono font-bold tabular-nums text-[#09090b] dark:text-accent-text">
                        Ahorras hasta {formatPrice(maxPrice - minPrice)} vs mayor precio
                      </span>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-5 text-zinc-600 dark:text-white/60">
                <span className="font-semibold">Verificación del precio: {freshnessLabel}</span>
                {priceLastSeenAt ? <time className="font-mono" dateTime={priceLastSeenAt.toISOString()}>{formatDateTime(priceLastSeenAt)}</time> : null}
              </p>

              {hasInStockPrice && outOfStockMinPrice !== undefined && minPrice !== undefined && outOfStockMinPrice < minPrice ? (
                <p className="mt-3 text-xs font-mono font-semibold text-orange-700 dark:text-orange-300">
                  Precio más bajo detectado sin stock: {formatPrice(outOfStockMinPrice)}
                </p>
              ) : null}

              {/* Description */}
              {shortDescription || fullDescription ? (
                <ProductDescription short={shortDescription} full={displayDescription} />
              ) : null}

              {/* Variant Selector */}
              {variants.length > 1 && (
                <VariantSelector variants={variants} selectedVariant={selectedVariant} />
              )}

              <ProductDataReport href={reportHref} />

              {/* Metrics Summary Row */}
              {(() => {
                const isDev = process.env.NODE_ENV === "development";
                const hasSavings = minPrice !== undefined && maxPrice !== undefined && maxPrice > minPrice;

                if (isDev) {
                  return (
                    <div className={`mt-7 grid gap-3.5 ${hasSavings ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
                      <SummaryCard label="Con precio" value={`${storesWithPrice.length}/${stores.length}`} />
                      {hasSavings ? (
                        <SummaryCard label="Ahorro Máximo" value={formatPrice(maxPrice - minPrice)} />
                      ) : null}
                      <SummaryCard label="Coincidencias (Dev)" value={String(suggestedMatchCount)} />
                    </div>
                  );
                }

                return (
                  <div className={`mt-7 grid gap-3.5 ${hasSavings ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
                    <SummaryCard label="Disponibilidad" value={`${storesWithPrice.length} de ${stores.length} tiendas`} />
                    {hasSavings ? (
                      <SummaryCard label="Ahorro Máximo" value={formatPrice(maxPrice - minPrice)} />
                    ) : null}
                    <SummaryCard label="Verificación del precio" value={freshnessLabel} />
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      </section>

      {/* Main Section: Sidebar + Comparison Matrix + Price History */}
      <section className="mx-auto grid w-full max-w-7xl gap-8 px-5 py-10 sm:px-8 lg:grid-cols-[312px_1fr] lg:px-10">
        {/* Sidebar Column */}
        <aside className="space-y-5 lg:sticky lg:top-20 lg:self-start">
          {/* Store Coverage List */}
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0c0c10] p-5 transition-colors duration-300">
            <h2 className="text-base font-bold font-display tracking-tight text-[#09090b] dark:text-white">
              Cobertura por growshop
            </h2>
            <div className="mt-4 space-y-2">
              {storePrices.map((row) => (
                <StoreStatusRow key={row.store.id} row={row} />
              ))}
            </div>
          </div>

          {/* Catalog Metadata Panel */}
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0c0c10] p-5 transition-colors duration-300">
            <h2 className="text-base font-bold font-display tracking-tight text-[#09090b] dark:text-white">
              Datos del catálogo
            </h2>
            <dl className="mt-4 space-y-2 text-sm">
              <SummaryCard label="Producto" value={`#${product.id}`} variant="light" />
              <SummaryCard label="Ficha actualizada" value={formatDateTime(product.updatedAt)} variant="light" />
              <SummaryCard label={selectedVariant ? "Cobertura variante" : "Cobertura"} value={`${coverage}%`} variant="light" />
              <SummaryCard label="Con stock" value={`${storesInStock.length}/${stores.length}`} variant="light" />
              <SummaryCard label="Rango" value={formatPriceRange(minPrice, maxPrice)} variant="light" />
            </dl>
          </div>
        </aside>

        {/* Main Content Column */}
        <section className="min-w-0 space-y-8">
          {/* Store Comparison Matrix */}
          <StoreComparisonMatrix
            storePrices={storePrices}
            minPrice={minPrice}
            maxPrice={maxPrice}
            productId={product.id}
            hasVisibleOffers={hasVisibleOffers}
          />

          {/* Price History Chart */}
          {(() => {
            const chartStores = storesWithPrice
              .filter((row) => row.offer)
              .map((row) => ({
                storeName: row.store.name,
                histories: row.offer!.histories.map((h) => ({
                  price: h.price,
                  recordedAt: h.recordedAt,
                })),
                currentPrice: row.offer!.price,
                lastSeenAt: row.offer!.lastSeenAt,
              }));

            const hasChartData = stores.length >= 2;
            return hasChartData ? (
              <div className="mt-8">
                <PriceHistoryChart onlyOnFullCoverage stores={chartStores} totalStores={stores.length} freshnessHours={getCatalogFreshnessHours()} />
              </div>
            ) : null;
          })()}
        </section>
      </section>

      {/* Interactive Related Products Section */}
      <RelatedProductsCarousel category={product.category} products={relatedProducts} />
      </main>

      <SiteFooter />
    </div>
  );
}

async function getProductData(slug: string[]) {
  if (slug.length < 2) {
    return null;
  }

  const [brandKey, ...modelParts] = slug;
  const product = await findProductBySlug(brandKey, modelParts.join("/"));

  if (!product) {
    return null;
  }

  const stores = await prisma.store.findMany({
    where: { enabled: true },
    orderBy: { name: "asc" },
  });

  const matchedOffers = [...product.offers].sort(compareMatchedOffers);

  const relatedProducts = await getRelatedProducts(product.category, product.id);

  return { product, stores, matchedOffers, relatedProducts };
}

async function getRelatedProducts(category: string, excludeId: number) {
  const result = await prisma.$queryRaw<Array<{ id: number; name: string; brandKey: string; modelSlug: string; imageUrl: string | null; storeCount: number; minPrice: number; maxPrice: number }>>`
    SELECT 
      p."id", 
      p."name", 
      p."brandKey", 
      p."modelSlug", 
      COALESCE(p."imageUrl", MAX(o."imageUrl")) as "imageUrl", 
      COUNT(DISTINCT o."storeId") as "storeCount",
      MIN(CASE WHEN o."inStock" AND o."price" > 0 THEN o."price" ELSE NULL END) as "minPrice",
      MAX(CASE WHEN o."inStock" AND o."price" > 0 THEN o."price" ELSE NULL END) as "maxPrice"
    FROM "Product" p
    INNER JOIN "Offer" o ON o."productId" = p."id"
    INNER JOIN "Store" s ON s."id" = o."storeId" AND s."enabled" = true
    WHERE p."category" = ${category}
      AND p."id" != ${excludeId}
      AND p."brandKey" IS NOT NULL
      AND p."modelSlug" IS NOT NULL
    GROUP BY p."id"
    HAVING COUNT(DISTINCT o."storeId") >= 2
    ORDER BY "storeCount" DESC, "minPrice" ASC
    LIMIT 10
  `;

  return result
    .filter((row) => !isProductAlias(row.brandKey, row.modelSlug))
    .map(row => ({
      brandKey: row.brandKey,
      id: row.id,
      imageUrl: row.imageUrl,
      maxPrice: Number(row.maxPrice) || 0,
      minPrice: Number(row.minPrice) || 0,
      modelSlug: row.modelSlug,
      name: row.name,
      storeCount: Number(row.storeCount),
    }));
}

