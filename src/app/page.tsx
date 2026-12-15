import { CategoryFilters } from "./category-filters";
import { FiltersPanel } from "./filters-panel";
import { SearchBox } from "./search-box";
import { BrandFilters } from "./brand-filters";
import { SortControls } from "./sort-controls";
import { StoreFilters } from "./store-filters";
import { InfiniteCatalog } from "./infinite-catalog";
import { OfferCard } from "@/components/offer-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { EmptyState } from "@/components/empty-state";
import { ParaphernaliaIcon, getShortCategoryLabel } from "@/components/paraphernalia-icons";
import { getCatalogData, CATALOG_PAGE_LIMIT } from "./catalog-data";
import type { Metadata } from "next";
import { buildHomeJsonLd } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";
import { serializeCatalogCard } from "@/lib/catalog-card";
import { ActiveCatalogFilters } from "@/components/active-catalog-filters";
import { JsonLd } from "@/components/json-ld";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CatalogPagination } from "@/components/catalog-pagination";
import { parseStrictPage } from "@/lib/catalog-pagination";
import { buildHomeMetadata } from "@/lib/catalog-seo";
import { categoryLandingPath } from "@/lib/catalog-landing";

export const dynamic = "force-dynamic";

export async function generateMetadata(
  { searchParams }: HomeProps
): Promise<Metadata> {
  const params = (await searchParams) ?? {};
  return buildHomeMetadata({ searchParams: params });
}

type HomeProps = {
  searchParams?: Promise<{
    brand?: string;
    category?: string;
    maxPrice?: string;
    minPrice?: string;
    page?: string;
    q?: string;
    sort?: string;
    store?: string | string[];
  }>;
};

export default async function Home({ searchParams }: HomeProps) {
  const params = (await searchParams) ?? {};
  const query = typeof params.q === "string" ? params.q.trim() : "";
  const selectedCategory = typeof params.category === "string" ? params.category.trim() : "";
  const selectedBrand = typeof params.brand === "string" ? params.brand.trim() : "";
  const minPrice = typeof params.minPrice === "string" ? Number(params.minPrice) : undefined;
  const maxPrice = typeof params.maxPrice === "string" ? Number(params.maxPrice) : undefined;
  const sort = typeof params.sort === "string" ? params.sort : "";
  const storeRaw = params.store;
  const selectedStores = storeRaw
    ? (Array.isArray(storeRaw) ? storeRaw : storeRaw.split(",").map((s) => s.trim()).filter(Boolean))
    : [];
  const pageResult = parseStrictPage(params.page);
  if (!pageResult.ok) {
    notFound();
  }
  const page = pageResult.page;
  const data = await getCatalogData(query, selectedCategory, { maxPrice, minPrice, sort, storeFilter: selectedStores, page, brandFilter: selectedBrand });
  if (data.dbReady && data.totalPages > 0 && page > data.totalPages) {
    notFound();
  }
  // La primera página se renderiza en el servidor, pero sus props todavía
  // pueden quedar en el payload RSC. No envíes el Product completo (descripción,
  // claves internas y timestamps) cuando la tarjeta solo necesita dos campos.
  const visibleOffers = data.offers.map(serializeCatalogCard);
  // Las tiendas activas de la consulta actual mandan sobre cualquier entrada
  // de caché de cobertura. Así una tienda nueva no queda invisible bajo un
  // rótulo incorrecto de 100% hasta que expire la caché compartida.
  const totalCoverageStores = data.stores.length || data.coverage.totalStores;
  const fullCoverageLevel = totalCoverageStores;
  const nearFullCoverageLevel = Math.max(1, totalCoverageStores - 1);
  const highCoverageLevel = Math.max(1, totalCoverageStores - 2);
  const mediumCoverageLevel = Math.max(1, totalCoverageStores - 3);

  const coverageRows = [
    {
      level: fullCoverageLevel,
      label: fullCoverageLevel === totalCoverageStores ? "Cobertura total" : `${fullCoverageLevel} growshops`,
      count: data.coverage.full,
      highlight: true,
    },
    {
      level: nearFullCoverageLevel,
      label: `${nearFullCoverageLevel} growshops`,
      count: data.coverage.tiers[nearFullCoverageLevel] ?? 0,
      highlight: false,
    },
    {
      level: highCoverageLevel,
      label: `${highCoverageLevel} growshops`,
      count: data.coverage.tiers[highCoverageLevel] ?? 0,
      highlight: false,
    },
    {
      level: mediumCoverageLevel,
      label: `${mediumCoverageLevel} growshops`,
      count: data.coverage.tiers[mediumCoverageLevel] ?? 0,
      highlight: false,
    },
  ].filter((row, index, list) => row.level >= 2 && list.findIndex((other) => other.level === row.level) === index);

  const maxTierCount = Math.max(1, ...coverageRows.map((row) => row.count));
  const totalComparableProducts = data.categories.reduce((sum, cat) => sum + cat.count, 0);
  const hasCoverageData = data.dbReady && (data.coverage.full > 0 || data.coverage.high > 0 || data.coverage.mid > 0);
  const dockCategories = [...data.categories].sort((a, b) => b.count - a.count);

  const jsonLd = buildHomeJsonLd(SITE_URL);

  const infiniteFilters = {
    query,
    category: selectedCategory,
    brand: selectedBrand,
    sort,
    minPrice: params.minPrice ?? "",
    maxPrice: params.maxPrice ?? "",
    stores: selectedStores,
  };
  const infiniteKey = `${query}|${selectedCategory}|${selectedBrand}|${sort}|${params.minPrice ?? ""}|${params.maxPrice ?? ""}|${selectedStores.join(",")}|${data.page}`;

  return (
    <div className="min-h-screen overflow-x-clip bg-[#f6f6f3] dark:bg-[#050507] text-[#09090b] dark:text-[#fafafa] transition-colors duration-300">
      <JsonLd data={jsonLd} />

      {/* Sticky Header */}
      <SiteHeader subtitle="Parafernalia · Chile" />

      <main id="main-content">
      {/* Asymmetric Editorial Paraphernalia Hero (Zero Gradients) */}
      <section className="border-b border-black/10 dark:border-white/10 bg-[#ecece7] dark:bg-[#09090d] transition-colors duration-300">
        <div className="mx-auto w-full max-w-7xl px-5 py-8 sm:px-8 sm:py-10 lg:px-10 lg:py-12">
          <div className={`grid gap-8 ${hasCoverageData ? "lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.85fr)] lg:items-end" : ""}`}>
            {/* Left: Thesis + Search + Utility Shortcuts */}
            <div className="min-w-0 space-y-6">
              <div className="space-y-3">
                <div className="inline-flex items-center gap-2 rounded-lg border border-black/10 bg-white px-3 py-1 text-xs font-semibold text-zinc-700 dark:border-white/10 dark:bg-[#14141a] dark:text-white/75">
                  <span aria-hidden="true" className="size-2 rounded-full bg-accent" />
                  <span>Índice de parafernalia</span>
                  {totalCoverageStores > 0 ? (
                    <span className="font-mono text-[11px] text-zinc-500 dark:text-white/45">
                      · {totalCoverageStores} growshops
                    </span>
                  ) : null}
                </div>

                <h1 className="max-w-3xl font-display text-3xl font-extrabold leading-[1.03] tracking-[-0.035em] text-[#09090b] sm:text-5xl lg:text-[3.25rem] dark:text-white">
                  Compara precios de parafernalia en Chile
                </h1>
                <p className="max-w-2xl text-sm leading-6 text-zinc-600 sm:text-base dark:text-white/60">
                  Revisa y compara precios de bongs, vaporizadores, papelillos y accesorios en tiendas chilenas según los últimos registros de cada tienda.
                </p>
              </div>

              <div className="w-full max-w-2xl">
                <SearchBox query={query} />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <Link
                  className="inline-flex items-center gap-2 rounded-xl border border-black/10 bg-white px-3.5 py-2 text-zinc-800 transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground dark:border-white/15 dark:bg-[#14141a] dark:text-white/80 dark:hover:border-accent dark:hover:bg-accent dark:hover:text-accent-foreground"
                  href="/oportunidades"
                >
                  Radar de oportunidades
                  <span aria-hidden="true">→</span>
                </Link>
                <Link
                  className="inline-flex items-center gap-2 rounded-xl border border-black/10 bg-white px-3.5 py-2 text-zinc-800 transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground dark:border-white/15 dark:bg-[#14141a] dark:text-white/80 dark:hover:border-accent dark:hover:bg-accent dark:hover:text-accent-foreground"
                  href="/canasta"
                >
                  Armar canasta
                </Link>
                <Link
                  className="inline-flex items-center gap-2 rounded-xl border border-black/10 bg-white px-3.5 py-2 text-zinc-800 transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground dark:border-white/15 dark:bg-[#14141a] dark:text-white/80 dark:hover:border-accent dark:hover:bg-accent dark:hover:text-accent-foreground"
                  href="/lista"
                >
                  Mi lista
                </Link>
              </div>
            </div>

            {/* Right: Compact Coverage Ledger (Replaces bloated rainbow KPI cards) */}
            {hasCoverageData ? (
              <div className="min-w-0 rounded-2xl border border-black/10 bg-white p-5 shadow-[0_20px_44px_-22px_rgba(9,9,11,0.14)] dark:border-white/10 dark:bg-[#0c0c10] dark:shadow-[0_24px_48px_-20px_rgba(0,0,0,0.75)]">
                <div className="flex items-baseline justify-between gap-3 border-b border-black/10 pb-3.5 dark:border-white/10">
                  <div>
                    <p className="text-xs font-semibold text-zinc-500 dark:text-white/50">Cobertura comparada</p>
                    <p className="mt-0.5 font-display text-lg font-bold tracking-tight text-[#09090b] dark:text-white">
                      {totalComparableProducts > 0 ? `${totalComparableProducts} referencias` : "Catálogo multi-tienda"}
                    </p>
                  </div>
                  <span className="rounded-lg bg-accent px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-accent-foreground">
                    {totalCoverageStores} tiendas
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  {coverageRows.map((row) => {
                    const widthPct = row.count > 0 ? Math.max(8, Math.round((row.count / maxTierCount) * 100)) : 0;
                    return (
                      <div key={row.level} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-zinc-700 dark:text-white/75">
                            {row.label}
                            <span className="ml-1.5 font-mono text-[11px] text-zinc-400 dark:text-white/35">
                              ({row.level}/{totalCoverageStores})
                            </span>
                          </span>
                          <span className="font-mono font-bold tabular-nums text-[#09090b] dark:text-white">
                            {row.count > 0 ? row.count : "—"}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10">
                          <div
                            className={`h-full rounded-full ${row.highlight ? "bg-accent" : "bg-zinc-900 dark:bg-white/45"}`}
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {data.stores.length > 0 ? (
                  <p className="mt-4 border-t border-black/10 pt-3 text-[11px] leading-5 text-zinc-500 dark:border-white/10 dark:text-white/45">
                    Tiendas activas:{" "}
                    <span className="text-zinc-700 dark:text-white/70">
                      {data.stores.map((s) => s.name).join(" · ")}
                    </span>
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Signature Element: Paraphernalia Hardware Shelf */}
          {dockCategories.length > 0 ? (
            <div className="mt-8 border-t border-black/10 pt-6 dark:border-white/10">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="text-xs font-semibold text-zinc-600 dark:text-white/55">
                  Explora por tipo de parafernalia
                </p>
                <span className="font-mono text-[11px] text-zinc-500 dark:text-white/40">
                  {dockCategories.length} secciones
                </span>
              </div>
              <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar lg:grid lg:grid-cols-5 lg:overflow-visible">
                {dockCategories.slice(0, 10).map((cat) => {
                  const isActive = selectedCategory === cat.category;
                  return (
                    <Link
                      key={cat.category}
                      href={categoryLandingPath(cat.category)}
                      className={`group flex min-w-[168px] shrink-0 items-center gap-3 rounded-2xl border px-3.5 py-3 transition-all duration-300 ease-out lg:min-w-0 ${
                        isActive
                          ? "border-accent bg-accent text-accent-foreground"
                          : "border-black/10 bg-white text-[#09090b] hover:-translate-y-0.5 hover:border-accent hover:shadow-[0_14px_28px_-14px_rgba(9,9,11,0.18)] dark:border-white/10 dark:bg-[#0c0c10] dark:text-white dark:hover:border-accent dark:hover:shadow-[0_14px_28px_-14px_rgba(0,0,0,0.7)]"
                      }`}
                    >
                      <span
                        className={`grid size-9 shrink-0 place-items-center rounded-xl transition-colors ${
                          isActive
                            ? "bg-accent-foreground/15 text-accent-foreground"
                            : "bg-[#f6f6f3] text-[#09090b] group-hover:bg-accent group-hover:text-accent-foreground dark:bg-[#14141a] dark:text-white/80 dark:group-hover:bg-accent dark:group-hover:text-accent-foreground"
                        }`}
                      >
                        <ParaphernaliaIcon category={cat.category} className="size-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-bold leading-tight">
                          {getShortCategoryLabel(cat.category)}
                        </span>
                        <span
                          className={`mt-0.5 block font-mono text-[11px] tabular-nums ${
                            isActive ? "text-accent-foreground/75" : "text-zinc-500 dark:text-white/45"
                          }`}
                        >
                          {cat.count} {cat.count === 1 ? "producto" : "productos"}
                        </span>
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* Catalog Grid Section */}
      <section className="mx-auto grid w-full max-w-7xl gap-8 px-5 py-10 sm:px-8 lg:grid-cols-[276px_1fr] lg:px-10">
        <aside className="lg:sticky lg:top-20 lg:self-start">
          <FiltersPanel
            activeCount={
              (selectedCategory ? 1 : 0) +
              (selectedBrand ? 1 : 0) +
              selectedStores.length +
              (params.minPrice || params.maxPrice ? 1 : 0)
            }
          >
            <CategoryFilters categories={data.categories} query={query} selectedCategory={selectedCategory} sort={sort} minPrice={params.minPrice ?? ""} maxPrice={params.maxPrice ?? ""} stores={selectedStores} />
            <BrandFilters brands={data.brands} query={query} category={selectedCategory} selectedBrand={selectedBrand} sort={sort} minPrice={params.minPrice ?? ""} maxPrice={params.maxPrice ?? ""} stores={selectedStores} />

            <StoreFilters
              brand={selectedBrand}
              stores={data.stores.map((s) => ({ slug: s.slug, name: s.name }))}
              selectedStores={selectedStores}
              query={query}
              category={selectedCategory}
              sort={sort}
              minPrice={params.minPrice ?? ""}
              maxPrice={params.maxPrice ?? ""}
            />

            <div className="rounded-2xl border border-black/10 bg-white p-5 transition-colors dark:border-white/10 dark:bg-[#0c0c10]">
              <h2 className="font-display text-base font-bold tracking-tight text-[#09090b] dark:text-white">Visitar tiendas</h2>
              <div className="mt-3.5 space-y-2">
                {data.stores.map((store) => (
                  <a
                    className="flex items-center justify-between gap-2 rounded-xl border border-black/8 bg-[#f6f6f3] px-3.5 py-2.5 text-xs font-semibold text-zinc-800 transition-colors hover:border-accent hover:bg-white dark:border-white/8 dark:bg-[#14141a] dark:text-white/85 dark:hover:border-accent"
                    href={store.baseUrl}
                    key={store.slug}
                    rel="noreferrer"
                    target="_blank"
                  >
                    <span className="min-w-0 truncate">
                      <span className="block truncate font-semibold">{store.name}</span>
                      <span className="block font-mono text-[10px] text-zinc-500 dark:text-white/40">{store.platform}</span>
                    </span>
                    <span aria-hidden="true" className="text-zinc-400 dark:text-white/40">↗</span>
                  </a>
                ))}
              </div>
            </div>
          </FiltersPanel>
        </aside>

        <section className="min-w-0">
          <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <p className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-accent-text">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
                {data.dbReady ? "Catálogo actualizado" : "Base de datos pendiente"}
              </p>
              <h2 className="mt-1 font-display text-2xl font-extrabold tracking-[-0.03em] text-[#09090b] sm:text-4xl dark:text-white">
                Comparaciones encontradas
              </h2>
            </div>
            <p className="max-w-md text-sm leading-6 text-zinc-600 dark:text-white/55">
              Solo mostramos productos disponibles en 2 o más tiendas. Confirma stock y despacho en la tienda original.
            </p>
          </div>

          <ActiveCatalogFilters
            filters={{ query, category: selectedCategory, brand: selectedBrand, sort, minPrice: params.minPrice ?? "", maxPrice: params.maxPrice ?? "", stores: selectedStores }}
            brandLabel={data.brands.find((brand) => brand.brandKey === selectedBrand)?.brand}
            stores={data.stores.map((store) => ({ slug: store.slug, name: store.name }))}
          />

          <div className="mb-5 rounded-2xl border border-black/10 bg-white p-4 transition-colors dark:border-white/10 dark:bg-[#0c0c10]">
            <SortControls
              brand={selectedBrand}
              sort={sort}
              minPrice={params.minPrice ?? ""}
              maxPrice={params.maxPrice ?? ""}
              category={selectedCategory}
              query={query}
              stores={selectedStores}
            />
          </div>

          {visibleOffers.length > 0 ? (
            <>
              <div className="grid gap-4 xl:grid-cols-2">
                {visibleOffers.map((offer, index) => (
                  <OfferCard key={offer.id} offer={offer} rank={(data.page - 1) * CATALOG_PAGE_LIMIT + index + 1} />
                ))}
              </div>

              <InfiniteCatalog
                filters={infiniteFilters}
                key={infiniteKey}
                rankStart={data.page * CATALOG_PAGE_LIMIT + 1}
                startPage={data.page}
                totalPages={data.totalPages}
              />

              <CatalogPagination
                basePath="/"
                currentPage={data.page}
                currentParams={params}
                isLanding={false}
                totalPages={data.totalPages}
              />
            </>
          ) : (
            <EmptyState dbReady={data.dbReady} variant="catalog" />
          )}
        </section>
      </section>
      </main>

      <SiteFooter />
    </div>
  );
}
