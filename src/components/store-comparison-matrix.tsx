"use client";

import { useState } from "react";
import { StorePriceCard } from "./store-price-card";

type StorePriceCardOffer = {
  id: number;
  availability: string | null;
  histories: Array<{ id: number; price: number; recordedAt: Date }>;
  imageUrl: string | null;
  inStock: boolean;
  lastSeenAt: Date;
  originalPrice: number | null;
  price: number;
  productId: number | null;
  sourceCategory: string | null;
  title: string;
  url: string;
};

type StorePriceCardStore = {
  baseUrl: string;
  id: number;
  name: string;
  platform: string;
};

type StorePriceRow = {
  offer?: StorePriceCardOffer;
  offers: StorePriceCardOffer[];
  store: StorePriceCardStore;
};

type StoreComparisonMatrixProps = {
  storePrices: StorePriceRow[];
  minPrice?: number;
  maxPrice?: number;
  productId: number;
  hasVisibleOffers: boolean;
};

export function StoreComparisonMatrix({
  storePrices,
  minPrice,
  maxPrice,
  productId,
  hasVisibleOffers,
}: StoreComparisonMatrixProps) {
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");

  // Strict 3-Tier Sort:
  // Tier 1: Active in-stock offers, lowest price first
  // Tier 2: Active out-of-stock offers, lowest price first
  // Tier 3: Stores without detected offer
  const sortedStorePrices = [...storePrices].sort((a, b) => {
    const aTier = a.offer?.inStock ? 1 : a.offer ? 2 : 3;
    const bTier = b.offer?.inStock ? 1 : b.offer ? 2 : 3;
    if (aTier !== bTier) return aTier - bTier;

    if (a.offer && b.offer) {
      if (a.offer.price !== b.offer.price) return a.offer.price - b.offer.price;
    }
    return a.store.name.localeCompare(b.store.name);
  });

  const displayPrices = onlyInStock
    ? sortedStorePrices.filter((row) => row.offer?.inStock)
    : sortedStorePrices;

  const totalWithOffer = storePrices.filter((row) => row.offer).length;
  const totalInStock = storePrices.filter((row) => row.offer?.inStock).length;

  return (
    <div>
      {/* Matrix Header Toolbar */}
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-xs font-semibold text-accent-text">
              Growshops incorporados
            </span>
            <span className="rounded-md border border-black/10 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-zinc-700 dark:border-white/10 dark:bg-[#14141a] dark:text-accent-text">
              {totalWithOffer} activas
            </span>
          </div>
          <h2 className="mt-1 font-display text-2xl font-extrabold tracking-[-0.03em] text-[#09090b] sm:text-3xl dark:text-white">
            Visual de precios por tienda
          </h2>
        </div>

        {/* Control Buttons (Filter & Layout View Toggle) */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Stock Filter Buttons */}
          <div aria-label="Filtrar tiendas por stock" className="flex items-center gap-1 rounded-xl border border-black/10 bg-white p-1 dark:border-white/10 dark:bg-[#0c0c10]" role="group">
            <button
              aria-pressed={!onlyInStock}
              type="button"
              onClick={() => setOnlyInStock(false)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                !onlyInStock
                  ? "bg-[#09090b] text-white dark:bg-white dark:text-[#050507]"
                  : "text-zinc-600 hover:text-[#09090b] dark:text-white/60 dark:hover:text-white"
              }`}
            >
              Todas ({storePrices.length})
            </button>
            <button
              aria-pressed={onlyInStock}
              type="button"
              onClick={() => setOnlyInStock(true)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                onlyInStock
                  ? "bg-accent font-bold text-accent-foreground"
                  : "text-zinc-600 hover:text-[#09090b] dark:text-white/60 dark:hover:text-white"
              }`}
            >
              <span aria-hidden="true" className={`size-1.5 rounded-full ${onlyInStock ? "bg-[#050507]" : "bg-emerald-500"}`} />
              Con stock ({totalInStock})
            </button>
          </div>

          {/* Table / Grid Layout Toggle */}
          <div aria-label="Cambiar vista de comparación" className="hidden items-center gap-1 rounded-xl border border-black/10 bg-white p-1 sm:flex dark:border-white/10 dark:bg-[#0c0c10]" role="group">
            <button
              aria-pressed={viewMode === "grid"}
              type="button"
              onClick={() => setViewMode("grid")}
              aria-label="Vista en cuadrícula"
              className={`rounded-lg p-2 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                viewMode === "grid"
                  ? "bg-accent text-accent-foreground"
                  : "text-zinc-500 hover:text-[#09090b] dark:text-white/50 dark:hover:text-white"
              }`}
            >
              <svg aria-hidden="true" className="size-4" fill="currentColor" viewBox="0 0 20 20">
                <path d="M5 3a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2V5a2 2 0 00-2-2H5zM5 11a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2v-2a2 2 0 00-2-2H5zM11 5a2 2 0 002-2h2a2 2 0 002 2v2a2 2 0 00-2 2h-2a2 2 0 00-2-2V5zM11 13a2 2 0 002-2h2a2 2 0 002 2v2a2 2 0 00-2 2h-2a2 2 0 00-2-2v-2z" />
              </svg>
            </button>
            <button
              aria-pressed={viewMode === "table"}
              type="button"
              onClick={() => setViewMode("table")}
              aria-label="Vista en lista"
              className={`rounded-lg p-2 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                viewMode === "table"
                  ? "bg-accent text-accent-foreground"
                  : "text-zinc-500 hover:text-[#09090b] dark:text-white/50 dark:hover:text-white"
              }`}
            >
              <svg aria-hidden="true" className="size-4" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M3 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z" clipRule="evenodd" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Grid or Table Display */}
      {hasVisibleOffers && displayPrices.length > 0 ? (
        viewMode === "grid" ? (
          <div className="grid gap-4 xl:grid-cols-2">
            {displayPrices.map((row) => (
              <StorePriceCard
                key={row.store.id}
                minPrice={minPrice}
                maxPrice={maxPrice}
                productId={productId}
                row={row}
                layout="grid"
              />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-black/10 bg-white dark:border-white/10 dark:bg-[#0c0c10]">
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">Comparación de precios por growshop</caption>
              <thead>
                <tr className="border-b border-black/10 bg-[#f6f6f3] text-xs font-semibold text-zinc-600 dark:border-white/10 dark:bg-[#14141a] dark:text-white/55">
                  <th className="p-4" scope="col">Growshop</th>
                  <th className="p-4" scope="col">Oferta</th>
                  <th className="p-4" scope="col">Disponibilidad</th>
                  <th className="p-4" scope="col">Precio</th>
                  <th className="p-4" scope="col">Variación</th>
                  <th className="p-4 text-right" scope="col">Enlace</th>
                </tr>
              </thead>
              <tbody>
                {displayPrices.map((row) => (
                  <StorePriceCard
                    key={row.store.id}
                    minPrice={minPrice}
                    maxPrice={maxPrice}
                    productId={productId}
                    row={row}
                    layout="table"
                  />
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <div className="rounded-2xl border border-dashed border-black/15 bg-white p-10 text-center dark:border-white/15 dark:bg-[#0c0c10]">
          <p className="text-sm font-semibold text-zinc-700 dark:text-white/70">
            {onlyInStock
              ? "No se encontraron ofertas con stock disponible para el filtro seleccionado."
              : "No hay opciones comparables para este producto."}
          </p>
        </div>
      )}
    </div>
  );
}
