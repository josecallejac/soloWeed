import Link from "next/link";
import clsx from "clsx";
import { LinkPendingBadge } from "./filter-pending";

type BrandCount = {
  brand: string;
  brandKey: string;
  count: number;
};

type BrandFiltersProps = {
  brands: BrandCount[];
  category: string;
  maxPrice: string;
  minPrice: string;
  query: string;
  selectedBrand: string;
  sort: string;
  stores: string[];
};

function buildBrandUrl(
  brand: string,
  query: string,
  category: string,
  sort: string,
  minPrice: string,
  maxPrice: string,
  stores: string[],
) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (category) params.set("category", category);
  if (brand) params.set("brand", brand);
  if (sort) params.set("sort", sort);
  if (minPrice) params.set("minPrice", minPrice);
  if (maxPrice) params.set("maxPrice", maxPrice);
  for (const s of stores) params.append("store", s);

  const qs = params.toString();
  return qs ? `/?${qs}` : "/";
}

export function BrandFilters({ brands, category, maxPrice, minPrice, query, selectedBrand, sort, stores }: BrandFiltersProps) {
  // Solicitud del usuario: ocultar completamente el bloque de marcas si no hay categoría seleccionada ("Todas")
  if (!category || brands.length === 0) return null;

  return (
    <div className="rounded-2xl border border-black/10 bg-white p-5 transition-colors dark:border-white/10 dark:bg-[#0c0c10]">
      <h2 className="font-display text-base font-bold tracking-tight text-[#09090b] dark:text-white">Marcas</h2>
      <div className="mt-3.5 flex max-h-80 flex-col gap-1.5 overflow-y-auto pr-1">
        <Link
          aria-current={!selectedBrand ? "page" : undefined}
          className={clsx(
            "group flex items-center justify-between rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors",
            !selectedBrand
              ? "border-accent bg-accent text-accent-foreground"
              : "border-transparent bg-[#f6f6f3] text-zinc-700 hover:border-accent/60 hover:bg-white hover:text-[#09090b] dark:bg-[#14141a] dark:text-white/70 dark:hover:text-white",
          )}
          href={buildBrandUrl("", query, category, sort, minPrice, maxPrice, stores)}
        >
          <span>Todas las marcas</span>
          <LinkPendingBadge>{null}</LinkPendingBadge>
        </Link>

        {brands.map((b) => (
          <Link
            aria-current={selectedBrand === b.brandKey ? "page" : undefined}
            className={clsx(
              "group flex items-center justify-between rounded-xl border px-3.5 py-2 text-xs transition-colors",
              selectedBrand === b.brandKey
                ? "border-accent bg-accent font-bold text-accent-foreground"
                : "border-transparent bg-[#f6f6f3] font-medium text-zinc-700 hover:border-accent/60 hover:bg-white hover:text-[#09090b] dark:bg-[#14141a] dark:text-white/70 dark:hover:text-white",
            )}
            href={buildBrandUrl(selectedBrand === b.brandKey ? "" : b.brandKey, query, category, sort, minPrice, maxPrice, stores)}
            key={b.brandKey}
          >
            <span className="truncate pr-2">{b.brand}</span>
            <LinkPendingBadge>
              <span
                className={clsx(
                  "rounded-md px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums transition-colors",
                  selectedBrand === b.brandKey
                    ? "bg-accent-foreground/15 text-accent-foreground"
                    : "bg-white text-zinc-600 group-hover:bg-accent group-hover:text-accent-foreground dark:bg-[#0c0c10] dark:text-white/50 dark:group-hover:bg-accent dark:group-hover:text-accent-foreground",
                )}
              >
                {b.count}
              </span>
            </LinkPendingBadge>
          </Link>
        ))}
      </div>
    </div>
  );
}
