"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { OfferCard, type OfferCardItem } from "@/components/offer-card";
import { loadMoreCatalog, type LoadMoreInput } from "./load-more-action";

type InfiniteCatalogProps = {
  analyticsOrigin?: "home" | "landing";
  filters: Omit<LoadMoreInput, "page">;
  // Página ya renderizada por el servidor; desde aquí se sigue hacia adelante.
  startPage: number;
  totalPages: number;
  // Ranking continuo con las cards server-rendered que preceden a este bloque.
  rankStart: number;
};

// El padre debe pasar un `key` derivado de los filtros: al cambiar cualquier
// filtro el componente se remonta y descarta las páginas acumuladas.
export function InfiniteCatalog({ analyticsOrigin = "home", filters, startPage, totalPages: initialTotalPages, rankStart }: InfiniteCatalogProps) {
  const [items, setItems] = useState<OfferCardItem[]>([]);
  const [nextPage, setNextPage] = useState(startPage + 1);
  const [totalPages, setTotalPages] = useState(initialTotalPages);
  const [failed, setFailed] = useState(false);
  const [isPending, startTransition] = useTransition();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const loadingRef = useRef(false);

  const hasMore = nextPage <= totalPages;

  function loadNext() {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setFailed(false);
    startTransition(async () => {
      try {
        // `filters` es estable durante la vida del componente: el padre lo
        // remonta con `key` cuando cambia cualquier filtro.
        const res = await loadMoreCatalog({ ...filters, page: nextPage });
        setItems((prev) => [...prev, ...res.items]);
        setTotalPages(res.totalPages);
        setNextPage((p) => p + 1);
      } catch {
        setFailed(true);
      } finally {
        loadingRef.current = false;
      }
    });
  }

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || failed) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadNext();
      },
      // Empieza a cargar antes de que el sentinel entre a la vista para que el
      // scroll no alcance el fondo.
      { rootMargin: "800px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextPage, hasMore, failed]);

  return (
    <>
      {items.length > 0 ? (
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          {items.map((item, index) => (
            <OfferCard analyticsOrigin={analyticsOrigin} key={item.id} offer={item} rank={rankStart + index} />
          ))}
        </div>
      ) : null}

      {hasMore ? (
        <div className="flex items-center justify-center py-10" ref={sentinelRef}>
          {failed ? (
            <button
              className="rounded-xl border border-black/15 bg-white px-6 py-3 text-sm font-semibold text-[#09090b] transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground dark:border-white/15 dark:bg-[#14141a] dark:text-white dark:hover:border-accent dark:hover:bg-accent dark:hover:text-accent-foreground"
              onClick={loadNext}
              type="button"
            >
              Reintentar carga
            </button>
          ) : isPending ? (
            <span aria-label="Cargando más resultados" className="size-7 animate-spin rounded-full border-[3px] border-accent/30 border-t-accent" role="status" />
          ) : (
            // El observer dispara solo; el botón queda como fallback accesible.
            <button
              className="rounded-xl border border-black/15 bg-white px-6 py-3 text-xs font-semibold text-zinc-700 transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground dark:border-white/15 dark:bg-[#0c0c10] dark:text-white/65 dark:hover:border-accent dark:hover:bg-accent dark:hover:text-accent-foreground"
              onClick={loadNext}
              type="button"
            >
              Cargar más
            </button>
          )}
        </div>
      ) : (
        <p className="py-10 text-center font-mono text-xs text-zinc-400 dark:text-white/30">
          Fin del catálogo
        </p>
      )}
    </>
  );
}
