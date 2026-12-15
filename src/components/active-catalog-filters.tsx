import Link from "next/link";
import { buildActiveCatalogFilters, type CatalogFilterState } from "@/lib/catalog-filter-links";

type ActiveCatalogFiltersProps = {
  filters: CatalogFilterState;
  brandLabel?: string;
  stores: readonly { slug: string; name: string }[];
};

export function ActiveCatalogFilters({ filters, brandLabel, stores }: ActiveCatalogFiltersProps) {
  const { chips, clearHref } = buildActiveCatalogFilters(filters, { brand: brandLabel, stores });
  if (chips.length === 0) return null;

  return (
    <nav
      aria-label="Filtros aplicados"
      className="mb-4 rounded-2xl border border-black/10 bg-[#ecece7] p-3.5 sm:p-4 dark:border-white/10 dark:bg-[#0c0c10]"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-semibold text-zinc-700 dark:text-white/75">
          Tu selección <span className="ml-1 font-mono text-xs text-zinc-500 dark:text-white/45">({chips.length})</span>
        </p>
        <Link
          className="inline-flex min-h-10 items-center rounded-lg px-2 text-xs font-semibold text-zinc-700 underline decoration-black/25 underline-offset-4 transition-colors hover:text-accent-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:text-white/75 dark:decoration-white/30 dark:hover:text-accent-text"
          href={clearHref}
          scroll={false}
        >
          Limpiar filtros
        </Link>
      </div>
      <div className="flex flex-wrap gap-2">
        {chips.map((chip) => (
          <Link
            aria-label={`Quitar ${chip.label}`}
            className="inline-flex min-h-10 min-w-0 max-w-full items-center gap-2 rounded-xl border border-black/12 bg-white px-3 py-1.5 text-sm font-medium text-[#09090b] transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:border-white/15 dark:bg-[#14141a] dark:text-white/85"
            href={chip.href}
            key={chip.key}
            scroll={false}
            title={chip.label}
          >
            <span className="truncate">{chip.label}</span>
            <svg aria-hidden="true" className="size-3.5 shrink-0 opacity-65" fill="none" viewBox="0 0 16 16">
              <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeLinecap="round" strokeWidth="1.6" />
            </svg>
          </Link>
        ))}
      </div>
    </nav>
  );
}
