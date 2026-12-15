import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";
import { LogoutButton } from "../logout-button";
import { buildMatchSuggestions } from "@/lib/matching";
import { MatchSuggestionsClient } from "./match-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Revisión de matches",
  robots: { index: false, follow: false },
};

const PAGE_SIZE = 30;

type InternalMatchesProps = {
  searchParams?: Promise<{
    brand?: string;
    category?: string;
    maxScore?: string;
    minScore?: string;
    page?: string;
    q?: string;
    status?: string;
    store?: string;
  }>;
};

type ReviewOffer = {
  brand: string | null;
  brandKey: string | null;
  category: string;
  id: number;
  imageUrl: string | null;
  price: number;
  product: { brandKey: string | null; modelSlug: string | null } | null;
  productId: number | null;
  store: { id: number; name: string };
  storeId: number;
  title: string;
  url: string;
};

export default async function InternalMatches({ searchParams }: InternalMatchesProps) {
  await requireAdmin();

  const params = (await searchParams) ?? {};
  const selectedCategory = typeof params.category === "string" ? params.category : "";
  const selectedStatus = typeof params.status === "string" ? params.status : "pending";
  const selectedBrand = typeof params.brand === "string" ? params.brand : "";
  const selectedStore = typeof params.store === "string" ? params.store : "";
  const query = typeof params.q === "string" ? params.q.trim() : "";
  const minScore = typeof params.minScore === "string" ? Number(params.minScore) / 100 : 0;
  const maxScore = typeof params.maxScore === "string" ? Number(params.maxScore) / 100 : 1;
  const page = Math.max(1, Number(params.page) || 1);
  const data = await getMatchReviewData(selectedCategory, selectedStatus, { brand: selectedBrand, maxScore, minScore, q: query, store: selectedStore });
  const totalCount = data.suggestions.length;
  const pageSuggestions = data.suggestions.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const serializedSuggestions = pageSuggestions.map((suggestion) => ({
    candidate: {
      brand: suggestion.candidate.brand,
      brandKey: suggestion.candidate.brandKey,
      id: suggestion.candidate.id,
      imageUrl: suggestion.candidate.imageUrl,
      modelSlug: suggestion.candidate.product?.modelSlug ?? null,
      price: suggestion.candidate.price,
      productBrandKey: suggestion.candidate.product?.brandKey ?? null,
      productId: suggestion.candidate.productId,
      storeName: suggestion.candidate.store.name,
      title: suggestion.candidate.title,
      url: suggestion.candidate.url,
    },
    reasons: suggestion.reasons,
    score: suggestion.score,
    seed: {
      brand: suggestion.seed.brand,
      brandKey: suggestion.seed.brandKey,
      id: suggestion.seed.id,
      imageUrl: suggestion.seed.imageUrl,
      modelSlug: suggestion.seed.product?.modelSlug ?? null,
      price: suggestion.seed.price,
      productBrandKey: suggestion.seed.product?.brandKey ?? null,
      productId: suggestion.seed.productId,
      storeName: suggestion.seed.store.name,
      title: suggestion.seed.title,
      url: suggestion.seed.url,
    },
  }));

  return (
    <div className="min-h-screen overflow-x-clip bg-[#f6f6f3] text-[#09090b] dark:bg-[#050507] dark:text-[#fafafa]">
      <header className="border-b border-black/10 bg-[#09090d] text-white dark:border-white/10">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-5 py-6 sm:px-8 lg:flex-row lg:items-end lg:justify-between lg:px-10">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <Link className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.2em] text-[#86B874]" href="/">
                <span aria-hidden="true" className="size-2 rounded-full bg-[#74A662]" />
                SoloWeed · Panel interno
              </Link>
              <Link className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white/70 transition-colors hover:text-[#86B874]" href="/interno/reportes">
                Reportes
              </Link>
              <Link className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white/70 transition-colors hover:text-[#86B874]" href="/interno/inteligencia-precios">
                Inteligencia de precios
              </Link>
              <LogoutButton />
            </div>
            <h1 className="mt-4 font-display text-3xl font-extrabold tracking-[-0.035em] text-white sm:text-5xl">Revisión de matches</h1>
            <p className="mt-2.5 max-w-2xl text-sm leading-6 text-white/65">
              Panel interno para aprobar o rechazar coincidencias sugeridas antes de consolidarlas como comparaciones reales.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2.5 text-sm sm:grid-cols-5">
            <Stat label="Pendientes" value={String(data.stats.pending)} highlight />
            <Stat label="Aprobados" value={String(data.stats.approved)} />
            <Stat label="Rechazados" value={String(data.stats.rejected)} />
            <Stat label="Mostrados" value={String(data.stats.shown)} />
            <Stat label="Total parejas" value={String(data.stats.totalPairs)} />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-5 py-8 sm:px-8 lg:px-10" id="main-content">
        <form className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#0c0c10]">
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_1fr]">
            <select aria-label="Filtrar por categoría" className="min-h-11 rounded-xl border border-black/12 bg-[#f6f6f3] px-3.5 text-sm font-semibold dark:border-white/12 dark:bg-[#14141a]" defaultValue={selectedCategory} name="category">
              <option value="">Todas las categorías</option>
              {data.categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
            <select aria-label="Filtrar por marca" className="min-h-11 rounded-xl border border-black/12 bg-[#f6f6f3] px-3.5 text-sm font-semibold dark:border-white/12 dark:bg-[#14141a]" defaultValue={selectedBrand} name="brand">
              <option value="">Todas las marcas</option>
              {data.brands.map((brand) => (
                <option key={brand} value={brand}>
                  {brand}
                </option>
              ))}
            </select>
            <select aria-label="Filtrar por tienda" className="min-h-11 rounded-xl border border-black/12 bg-[#f6f6f3] px-3.5 text-sm font-semibold dark:border-white/12 dark:bg-[#14141a]" defaultValue={selectedStore} name="store">
              <option value="">Todas las tiendas</option>
              {data.stores.map((store) => (
                <option key={store} value={store}>
                  {store}
                </option>
              ))}
            </select>
            <select aria-label="Filtrar por estado" className="min-h-11 rounded-xl border border-black/12 bg-[#f6f6f3] px-3.5 text-sm font-semibold dark:border-white/12 dark:bg-[#14141a]" defaultValue={selectedStatus} name="status">
              <option value="pending">Pendientes</option>
              <option value="approved">Aprobados</option>
              <option value="rejected">Rechazados</option>
            </select>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_92px_92px_auto]">
            <input aria-label="Buscar en títulos" className="min-h-11 rounded-xl border border-black/12 bg-[#f6f6f3] px-3.5 text-sm font-semibold dark:border-white/12 dark:bg-[#14141a]" name="q" placeholder="Buscar en títulos..." defaultValue={query} />
            <input aria-label="Puntaje mínimo (%)" className="min-h-11 rounded-xl border border-black/12 bg-[#f6f6f3] px-3 text-center font-mono text-sm font-semibold dark:border-white/12 dark:bg-[#14141a]" name="minScore" placeholder="Mín %" defaultValue={params.minScore} type="number" min="0" max="100" />
            <input aria-label="Puntaje máximo (%)" className="min-h-11 rounded-xl border border-black/12 bg-[#f6f6f3] px-3 text-center font-mono text-sm font-semibold dark:border-white/12 dark:bg-[#14141a]" name="maxScore" placeholder="Máx %" defaultValue={params.maxScore} type="number" min="0" max="100" />
            <button className="min-h-11 rounded-xl bg-accent px-6 text-xs font-bold text-accent-foreground transition-colors hover:bg-accent-hover" type="submit">Filtrar</button>
          </div>
        </form>

        <div className="mt-4">
          <Suspense fallback={<div className="mt-6 rounded-2xl border border-dashed border-black/15 bg-white p-10 text-center text-sm font-semibold text-zinc-500 dark:border-white/15 dark:bg-[#0c0c10] dark:text-white/55">Cargando sugerencias...</div>}>
            <MatchSuggestionsClient
              page={page}
              pageSize={PAGE_SIZE}
              selectedStatus={selectedStatus}
              suggestions={serializedSuggestions}
              totalCount={totalCount}
            />
          </Suspense>
        </div>
      </main>
    </div>
  );
}

type ReviewFilters = {
  brand?: string;
  maxScore?: number;
  minScore?: number;
  q?: string;
  store?: string;
};

async function getMatchReviewData(selectedCategory: string, selectedStatus: string, filters: ReviewFilters = {}) {
  const where: Prisma.OfferWhereInput = selectedCategory ? { category: selectedCategory } : {};
  const [offers, decisions, categories, brands, stores] = await Promise.all([
    prisma.offer.findMany({
      where,
      select: {
        brand: true,
        brandKey: true,
        category: true,
        id: true,
        imageUrl: true,
        price: true,
        product: { select: { brandKey: true, modelSlug: true } },
        productId: true,
        store: { select: { id: true, name: true } },
        storeId: true,
        title: true,
        url: true,
      },
      orderBy: [{ category: "asc" }, { brand: "asc" }, { price: "asc" }],
    }),
    getMatchDecisions(),
    prisma.offer.findMany({ distinct: ["category"], orderBy: { category: "asc" }, select: { category: true } }),
    prisma.offer.findMany({ distinct: ["brandKey"], orderBy: { brandKey: "asc" }, select: { brandKey: true }, where: { brandKey: { not: null } } }),
    prisma.store.findMany({ orderBy: { name: "asc" }, select: { name: true } }),
  ]);
  let pending = 0;
  let approved = 0;
  let rejected = 0;
  for (const decision of decisions) {
    if (decision.status === "pending") pending += 1;
    else if (decision.status === "approved") approved += 1;
    else if (decision.status === "rejected") rejected += 1;
  }
  const decisionMap = new Map(decisions.map((decision) => [getDecisionKey(decision.seedOfferId, decision.candidateOfferId), decision.status]));
  let suggestions = buildSuggestionsForPage(offers, decisionMap, selectedStatus);

  if (filters.brand) {
    const targetBrand = filters.brand.toLowerCase();

    suggestions = suggestions.filter(
      (suggestion) =>
        suggestion.seed.brandKey === filters.brand ||
        suggestion.candidate.brandKey === filters.brand ||
        suggestion.seed.brandKey?.toLowerCase() === targetBrand ||
        suggestion.candidate.brandKey?.toLowerCase() === targetBrand,
    );
  }

  if (filters.store) {
    suggestions = suggestions.filter(
      (suggestion) =>
        suggestion.seed.store.name === filters.store ||
        suggestion.candidate.store.name === filters.store,
    );
  }

  if (filters.minScore !== undefined && filters.minScore > 0) {
    suggestions = suggestions.filter((suggestion) => suggestion.score >= filters.minScore!);
  }

  if (filters.maxScore !== undefined && filters.maxScore < 1) {
    suggestions = suggestions.filter((suggestion) => suggestion.score <= filters.maxScore!);
  }

  if (filters.q) {
    const normalizedQuery = filters.q.toLowerCase();

    suggestions = suggestions.filter(
      (suggestion) =>
        suggestion.seed.title.toLowerCase().includes(normalizedQuery) ||
        suggestion.candidate.title.toLowerCase().includes(normalizedQuery),
    );
  }

  // Evita sugerencias donde el Product del seed ya tiene una oferta de la tienda de la candidata
  const productStorePairs = new Set(
    offers
      .filter((offer) => offer.productId)
      .map((offer) => `${offer.productId}:${offer.storeId}`),
  );

  suggestions = suggestions.filter(
    (suggestion) => !productStorePairs.has(`${suggestion.seed.productId}:${suggestion.candidate.store.id}`),
  );

  // Evita sugerencias para productos que ya tienen ofertas de todas las tiendas
  const productCoverage = new Map<number, Set<number>>();

  for (const offer of offers) {
    if (!offer.productId) continue;
    const storeSet = productCoverage.get(offer.productId) ?? new Set();
    storeSet.add(offer.storeId);
    productCoverage.set(offer.productId, storeSet);
  }

  const totalStores = new Set(offers.map((offer) => offer.storeId)).size;

  suggestions = suggestions.filter(
    (suggestion) => {
      const covered = productCoverage.get(suggestion.seed.productId ?? 0);
      return !covered || covered.size < totalStores;
    },
  );

  const scoreDistribution = suggestions.length > 0
    ? `min ${Math.round(Math.min(...suggestions.map((suggestion) => suggestion.score)) * 100)}% · max ${Math.round(Math.max(...suggestions.map((suggestion) => suggestion.score)) * 100)}%`
    : "";

  return {
    brands: brands.map((item) => item.brandKey!),
    categories: categories.map((item) => item.category),
    stats: {
      approved,
      pending: suggestions.length + pending,
      rejected,
      scoreDistribution,
      shown: suggestions.length,
      totalPairs: decisions.length,
    },
    stores: stores.map((item) => item.name),
    suggestions,
  };
}

async function getMatchDecisions() {
  return prisma.matchDecision.findMany({
    select: { candidateOfferId: true, seedOfferId: true, status: true },
  });
}

function buildSuggestionsForPage(offers: ReviewOffer[], decisionMap: Map<string, string>, selectedStatus: string) {
  const inputs = offers.map((offer) => ({
    brand: offer.brand,
    brandKey: offer.brandKey,
    category: offer.category,
    id: offer.id,
    price: offer.price,
    productId: offer.productId,
    storeId: offer.storeId,
    title: offer.title,
    url: offer.url,
  }));
  const suggestions = buildMatchSuggestions(inputs, decisionMap, selectedStatus);
  const offerMap = new Map(offers.map((offer) => [offer.id, offer]));

  return suggestions.map((suggestion) => ({
    candidate: offerMap.get(suggestion.candidate.id)!,
    reasons: suggestion.reasons,
    score: suggestion.score,
    seed: offerMap.get(suggestion.seed.id)!,
  }));
}

function getDecisionKey(seedOfferId: number, candidateOfferId: number) {
  return `${seedOfferId}:${candidateOfferId}`;
}

function Stat({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-center">
      <span className={`block font-mono text-2xl font-extrabold tabular-nums ${highlight ? "text-[#86B874]" : "text-white"}`}>{value}</span>
      <span className="text-[11px] font-semibold text-white/60">{label}</span>
    </div>
  );
}
