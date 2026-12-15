import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { OfferCard } from "@/components/offer-card";
import { EmptyState } from "@/components/empty-state";
import { JsonLd } from "@/components/json-ld";
import { ParaphernaliaIcon } from "@/components/paraphernalia-icons";
import { brandLandingPath, categoryLandingPath, formatCategoryDisplayName } from "@/lib/catalog-landing";
import { serializeCatalogCard } from "@/lib/catalog-card";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { InfiniteCatalog } from "./infinite-catalog";
import { CATALOG_PAGE_LIMIT } from "./catalog-data";
import { CatalogPagination } from "@/components/catalog-pagination";
import { SeoBreadcrumbs } from "@/components/seo-breadcrumbs";
import { CatalogSeoContent } from "@/components/catalog-seo-content";
import type { CatalogItem } from "./catalog-data";
import type { LoadMoreInput } from "./load-more-action";

type LandingData = {
  dbReady: boolean;
  offers: CatalogItem[];
  page: number;
  totalPages: number;
  brands: { brand: string; brandKey: string; count: number }[];
  categories: { category: string; count: number }[];
};

type CatalogLandingProps = {
  canonicalPath: string;
  data: LandingData;
  description: string;
  eyebrow: string;
  filters: Omit<LoadMoreInput, "page">;
  relatedBrands?: LandingData["brands"];
  relatedCategories?: LandingData["categories"];
  title: string;
};

export function CatalogLanding({
  canonicalPath,
  data,
  description,
  eyebrow,
  filters,
  relatedBrands = [],
  relatedCategories = [],
  title,
}: CatalogLandingProps) {
  const visibleOffers = data.offers.map(serializeCatalogCard);
  const currentPagePath = data.page > 1 ? `${canonicalPath}?page=${data.page}` : canonicalPath;
  const currentUrl = `${SITE_URL}${currentPagePath}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${currentUrl}#collection`,
    name: title,
    description,
    url: currentUrl,
    isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL },
    mainEntity: {
      "@type": "ItemList",
      itemListElement: visibleOffers
        .filter((offer) => offer.product?.brandKey && offer.product.modelSlug)
        .map((offer, index) => ({
          "@type": "ListItem",
          position: index + 1,
          url: `${SITE_URL}/productos/${offer.product!.brandKey}/${offer.product!.modelSlug}`,
          name: offer.title,
        })),
    },
  };

  const landingKey = `${canonicalPath}|${filters.sort}|${filters.query}|${filters.category}|${filters.brand}`;
  const isCategoryLanding = eyebrow === "Categoría";
  const displayTitle = isCategoryLanding ? formatCategoryDisplayName(title) : title;

  return (
    <div className="min-h-screen overflow-x-clip bg-[#f6f6f3] text-[#09090b] dark:bg-[#050507] dark:text-[#fafafa] transition-colors duration-300">
      <JsonLd data={jsonLd} />
      <SiteHeader subtitle={eyebrow} />

      <main id="main-content">
      <section className="border-b border-black/10 bg-[#ecece7] dark:border-white/10 dark:bg-[#09090d]">
        <div className="mx-auto w-full max-w-7xl px-5 py-8 sm:px-8 sm:py-12 lg:px-10">
          <SeoBreadcrumbs items={[{ name: "Inicio", href: "/" }, { name: displayTitle, href: currentPagePath, current: true }]} eyebrow={eyebrow} />
          <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-start">
            {isCategoryLanding ? (
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-accent text-accent-foreground">
                <ParaphernaliaIcon category={title} className="size-7" />
              </span>
            ) : null}
            <div className="max-w-3xl">
              <p className="font-mono text-xs font-bold uppercase tracking-[0.18em] text-accent-text">{eyebrow}</p>
              <h1 className="mt-2 font-display text-3xl font-extrabold tracking-[-0.035em] sm:text-5xl">{displayTitle}</h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-zinc-600 sm:text-base dark:text-white/60">{description}</p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-2.5 text-xs font-semibold">
            <span className="inline-flex items-center gap-2 rounded-xl border border-black/10 bg-white px-3.5 py-2 text-zinc-800 dark:border-white/10 dark:bg-[#14141a] dark:text-white/80">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
              Comparaciones curadas
            </span>
            <span className="rounded-xl border border-black/10 bg-white px-3.5 py-2 font-mono text-zinc-700 dark:border-white/10 dark:bg-[#14141a] dark:text-white/65">Precios en CLP</span>
            <Link className="rounded-xl border border-black/10 bg-white px-3.5 py-2 text-zinc-700 transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground dark:border-white/10 dark:bg-[#14141a] dark:text-white/70 dark:hover:border-accent dark:hover:bg-accent dark:hover:text-accent-foreground" href="/metodologia">
              Cómo verificamos los datos
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-7xl px-5 py-10 sm:px-8 lg:px-10">
        {relatedBrands.length > 0 ? (
          <div className="mb-8 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#0c0c10]">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="font-display text-base font-bold tracking-tight text-[#09090b] dark:text-white">Marcas en esta categoría</h2>
              <Link className="text-xs font-semibold text-accent-text hover:underline underline-offset-4" href="/">Ver todos los filtros</Link>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {relatedBrands.slice(0, 18).map((brand) => (
                <Link
                  className="inline-flex items-center gap-1.5 rounded-xl border border-black/10 bg-[#f6f6f3] px-3 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground dark:border-white/10 dark:bg-[#14141a] dark:text-white/80 dark:hover:border-accent dark:hover:bg-accent dark:hover:text-accent-foreground"
                  href={brandLandingPath(brand.brandKey)}
                  key={brand.brandKey}
                >
                  <span>{brand.brand}</span>
                  <span className="font-mono text-[11px] opacity-60 tabular-nums">{brand.count}</span>
                </Link>
              ))}
            </div>
          </div>
        ) : null}

        {relatedCategories.length > 0 ? (
          <div className="mb-8 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#0c0c10]">
            <h2 className="font-display text-base font-bold tracking-tight text-[#09090b] dark:text-white">Explorar categorías</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {relatedCategories.slice(0, 18).map((category) => (
                <Link
                  className="inline-flex items-center gap-2 rounded-xl border border-black/10 bg-[#f6f6f3] px-3 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground dark:border-white/10 dark:bg-[#14141a] dark:text-white/80 dark:hover:border-accent dark:hover:bg-accent dark:hover:text-accent-foreground"
                  href={categoryLandingPath(category.category)}
                  key={category.category}
                >
                  <ParaphernaliaIcon category={category.category} className="size-3.5" />
                  <span>{formatCategoryDisplayName(category.category)}</span>
                  <span className="font-mono text-[11px] opacity-60 tabular-nums">{category.count}</span>
                </Link>
              ))}
            </div>
          </div>
        ) : null}

        <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <p className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-accent-text">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
              {data.dbReady ? "Catálogo actualizado" : "Base de datos pendiente"}
            </p>
            <h2 className="mt-1 font-display text-2xl font-extrabold tracking-[-0.03em] sm:text-4xl">Comparaciones en {displayTitle}</h2>
          </div>
          <p className="max-w-md text-sm leading-6 text-zinc-600 dark:text-white/55">Solo mostramos productos curados con ofertas activas en dos o más tiendas. Confirma stock y despacho en la tienda original.</p>
        </div>

        {visibleOffers.length > 0 ? (
          <>
            <div className="grid gap-4 xl:grid-cols-2">
              {visibleOffers.map((offer, index) => <OfferCard analyticsOrigin="landing" key={offer.id} offer={offer} rank={(data.page - 1) * CATALOG_PAGE_LIMIT + index + 1} />)}
            </div>
            <InfiniteCatalog analyticsOrigin="landing" filters={filters} key={landingKey} rankStart={data.page * CATALOG_PAGE_LIMIT + 1} startPage={data.page} totalPages={data.totalPages} />
            <CatalogPagination
              basePath={canonicalPath}
              currentPage={data.page}
              isLanding={true}
              totalPages={data.totalPages}
            />
          </>
        ) : (
          <EmptyState dbReady={data.dbReady} variant="catalog" />
        )}

        <CatalogSeoContent
          type={eyebrow === "Marca" ? "brand" : "category"}
          title={title}
          page={data.page}
          offers={data.offers}
        />
      </section>
      </main>

      <SiteFooter />
    </div>
  );
}
