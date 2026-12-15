import Link from "next/link";
import { buildPaginationUrl } from "@/lib/catalog-pagination";

export type CatalogPaginationProps = {
  basePath: string;
  currentPage: number;
  currentParams?: Record<string, string | string[] | undefined>;
  isLanding?: boolean;
  totalPages: number;
};

/**
 * Componente Server para paginación SSR rastreable por motores de búsqueda sin JavaScript.
 * Convive armónicamente con InfiniteCatalog (que gestiona scroll dinámico para usuarios interactivos).
 */
export function CatalogPagination({
  basePath,
  currentPage,
  currentParams,
  isLanding = false,
  totalPages,
}: CatalogPaginationProps) {
  if (totalPages <= 1) {
    return null;
  }

  const hasPrev = currentPage > 1;
  const hasNext = currentPage < totalPages;

  const prevHref = hasPrev
    ? buildPaginationUrl(basePath, currentPage - 1, { currentParams, isLanding })
    : null;
  const nextHref = hasNext
    ? buildPaginationUrl(basePath, currentPage + 1, { currentParams, isLanding })
    : null;

  return (
    <nav
      aria-label="Paginación de resultados"
      className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-black/10 py-6 text-xs font-semibold text-zinc-700 transition-colors dark:border-white/10 dark:text-white/70"
    >
      <div className="flex items-center gap-2">
        {hasPrev && prevHref ? (
          <Link
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/15 bg-white px-4 py-2.5 text-[#09090b] transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground dark:border-white/15 dark:bg-[#0c0c10] dark:text-white dark:hover:border-accent dark:hover:bg-accent dark:hover:text-accent-foreground"
            href={prevHref}
            prefetch={false}
            rel="prev"
          >
            <span aria-hidden="true">&larr;</span> Anterior
          </Link>
        ) : (
          <span
            aria-disabled="true"
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/8 bg-[#ecece7] px-4 py-2.5 text-zinc-400 opacity-60 dark:border-white/8 dark:bg-[#0c0c10] dark:text-white/30"
          >
            <span aria-hidden="true">&larr;</span> Anterior
          </span>
        )}
      </div>

      <p className="font-mono text-xs text-zinc-500 dark:text-white/50">
        Página <span className="font-bold text-[#09090b] dark:text-white">{currentPage}</span> de{" "}
        <span className="font-bold text-[#09090b] dark:text-white">{totalPages}</span>
      </p>

      <div className="flex items-center gap-2">
        {hasNext && nextHref ? (
          <Link
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/15 bg-white px-4 py-2.5 text-[#09090b] transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground dark:border-white/15 dark:bg-[#0c0c10] dark:text-white dark:hover:border-accent dark:hover:bg-accent dark:hover:text-accent-foreground"
            href={nextHref}
            prefetch={false}
            rel="next"
          >
            Siguiente <span aria-hidden="true">&rarr;</span>
          </Link>
        ) : (
          <span
            aria-disabled="true"
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/8 bg-[#ecece7] px-4 py-2.5 text-zinc-400 opacity-60 dark:border-white/8 dark:bg-[#0c0c10] dark:text-white/30"
          >
            Siguiente <span aria-hidden="true">&rarr;</span>
          </span>
        )}
      </div>
    </nav>
  );
}
