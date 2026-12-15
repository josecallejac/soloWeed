"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { buildCatalogFilterUrl } from "@/lib/catalog-filter-links";

type StoreFiltersProps = {
  stores: Array<{ slug: string; name: string }>;
  selectedStores: string[];
  query: string;
  category: string;
  sort: string;
  minPrice: string;
  maxPrice: string;
  brand?: string;
};

export function StoreFilters({ stores, selectedStores, query, category, sort, minPrice, maxPrice, brand = "" }: StoreFiltersProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  // El checkbox refleja el nuevo estado al instante; React lo revierte solo si
  // la navegación falla, y lo confirma cuando llega el render del servidor.
  const [optimisticStores, setOptimisticStores] = useOptimistic(selectedStores);

  function navigateWith(newSelected: string[]) {
    startTransition(() => {
      setOptimisticStores(newSelected);
      router.push(buildCatalogFilterUrl({ query, category, brand, sort, minPrice, maxPrice, stores: newSelected }), { scroll: false });
    });
  }

  function toggleStore(slug: string) {
    navigateWith(
      optimisticStores.includes(slug)
        ? optimisticStores.filter((s) => s !== slug)
        : [...optimisticStores, slug],
    );
  }

  return (
    <div className="rounded-2xl border border-black/10 bg-white p-5 transition-colors dark:border-white/10 dark:bg-[#0c0c10]">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-base font-bold tracking-tight text-[#09090b] dark:text-white">Tiendas</h2>
        {isPending ? (
          <span aria-label="Cargando" className="size-4 animate-spin rounded-full border-2 border-accent/30 border-t-accent" role="status" />
        ) : null}
      </div>
      <div className="mt-3.5 space-y-1.5">
        {stores.map((store) => {
          const checked = optimisticStores.includes(store.slug);
          return (
            <label
              key={store.slug}
              className={`group flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition-colors duration-200 focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-white dark:focus-within:ring-offset-[#0c0c10] ${
                checked
                  ? "border-accent bg-accent text-accent-foreground"
                  : "border-transparent bg-[#f6f6f3] text-zinc-700 hover:border-accent/60 hover:bg-white hover:text-[#09090b] dark:bg-[#14141a] dark:text-white/75 dark:hover:border-accent/60 dark:hover:bg-[#1a1a22] dark:hover:text-white"
              }`}
            >
              <input
                checked={checked}
                className="sr-only"
                onChange={() => toggleStore(store.slug)}
                type="checkbox"
              />
              <span
                className={`grid size-4 shrink-0 place-items-center rounded border text-[11px] font-bold transition-colors ${
                  checked
                    ? "border-[#050507] bg-[#050507] text-accent-text"
                    : "border-black/20 bg-white dark:border-white/25 dark:bg-[#0c0c10]"
                }`}
              >
                {checked ? "✓" : ""}
              </span>
              <span className="truncate">{store.name}</span>
            </label>
          );
        })}
      </div>
      {optimisticStores.length > 0 ? (
        <button
          className="mt-3.5 w-full rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-500/20 dark:text-red-300"
          onClick={() => navigateWith([])}
          type="button"
        >
          Limpiar filtro
        </button>
      ) : null}
    </div>
  );
}
