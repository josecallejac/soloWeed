"use client";

import { useRouter } from "next/navigation";
import { useId, useOptimistic, useTransition } from "react";
import { buildCatalogFilterUrl, type CatalogFilterState } from "@/lib/catalog-filter-links";

type SortControlsProps = {
  sort: string;
  minPrice: string;
  maxPrice: string;
  category: string;
  query: string;
  stores: string[];
  brand?: string;
};

export function SortControls({ sort, minPrice, maxPrice, category, query, stores, brand = "" }: SortControlsProps) {
  const router = useRouter();
  const controlId = useId();
  const [isPending, startTransition] = useTransition();
  // El select muestra la nueva opción al instante en vez de esperar el render
  // del servidor (se revierte solo si la navegación falla).
  const [optimisticSort, setOptimisticSort] = useOptimistic(sort);

  function buildUrl(overrides: Partial<Pick<CatalogFilterState, "sort" | "minPrice" | "maxPrice">>) {
    return buildCatalogFilterUrl({ query, category, brand, sort, minPrice, maxPrice, stores, ...overrides });
  }

  function handleSortChange(value: string) {
    startTransition(() => {
      setOptimisticSort(value);
      router.push(buildUrl({ sort: value }), { scroll: false });
    });
  }

  function handlePriceSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const min = (form.get("minPrice") as string) || "";
    const max = (form.get("maxPrice") as string) || "";
    startTransition(() => {
      router.push(buildUrl({ minPrice: min, maxPrice: max }), { scroll: false });
    });
  }

  return (
    <div className="flex min-w-0 flex-wrap items-end gap-x-6 gap-y-4">
      <div className="grid w-full min-w-0 gap-1.5 sm:w-auto">
        <label htmlFor={`${controlId}-sort`} className="text-xs font-semibold text-zinc-600 dark:text-white/60">
          Ordenar por
        </label>
        <select
          id={`${controlId}-sort`}
          className="min-h-11 w-full min-w-0 max-w-full rounded-xl border border-black/15 bg-[#f6f6f3] px-3 py-2 text-sm font-medium text-[#09090b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:border-white/15 dark:bg-[#14141a] dark:text-white"
          onChange={(e) => handleSortChange(e.target.value)}
          value={optimisticSort}
        >
          <option value="">Destacados</option>
          <option value="price_asc">Precio: menor a mayor</option>
          <option value="price_desc">Precio: mayor a menor</option>
          <option value="stores_desc">Más tiendas</option>
          <option value="name_asc">Nombre A-Z</option>
        </select>
      </div>
      <form
        aria-label="Filtrar por precio"
        className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2 sm:w-auto"
        key={`${minPrice}|${maxPrice}`}
        onSubmit={handlePriceSubmit}
      >
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor={`${controlId}-min`} className="text-xs font-semibold text-zinc-600 dark:text-white/60">
            Desde (CLP)
          </label>
          <input
            id={`${controlId}-min`}
            className="min-h-11 w-full min-w-0 rounded-xl border border-black/15 bg-[#f6f6f3] px-3 py-2 font-mono text-sm tabular-nums text-[#09090b] placeholder:text-zinc-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:w-28 dark:border-white/15 dark:bg-[#14141a] dark:text-white dark:placeholder:text-white/35"
            defaultValue={minPrice}
            name="minPrice"
            placeholder="Mín $"
            type="number"
            min="0"
          />
        </div>
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor={`${controlId}-max`} className="text-xs font-semibold text-zinc-600 dark:text-white/60">
            Hasta (CLP)
          </label>
          <input
            id={`${controlId}-max`}
            className="min-h-11 w-full min-w-0 rounded-xl border border-black/15 bg-[#f6f6f3] px-3 py-2 font-mono text-sm tabular-nums text-[#09090b] placeholder:text-zinc-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:w-28 dark:border-white/15 dark:bg-[#14141a] dark:text-white dark:placeholder:text-white/35"
            defaultValue={maxPrice}
            name="maxPrice"
            placeholder="Máx $"
            type="number"
            min="0"
          />
        </div>
        <button
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-black/15 bg-[#09090b] px-4 py-2 text-sm font-semibold text-white transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:border-white/15 dark:bg-[#14141a] dark:text-white dark:hover:border-accent dark:hover:bg-accent dark:hover:text-accent-foreground"
          type="submit"
        >
          Aplicar
        </button>
      </form>
      {isPending ? (
        <span aria-label="Cargando" className="size-4 animate-spin rounded-full border-2 border-accent/30 border-t-accent" role="status" />
      ) : null}
    </div>
  );
}
