"use client";

import Link from "next/link";
import { LinkPendingBadge } from "./filter-pending";
import { ParaphernaliaIcon } from "@/components/paraphernalia-icons";
import { categoryLandingPath, formatCategoryDisplayName } from "@/lib/catalog-landing";

type CategoryFilter = {
  category: string;
  count: number;
};

type CategoryFiltersProps = {
  categories: CategoryFilter[];
  query: string;
  selectedCategory: string;
  sort: string;
  minPrice: string;
  maxPrice: string;
  stores: string[];
};

function buildCategoryUrl(
  category: string,
  query: string,
  sort: string,
  minPrice: string,
  maxPrice: string,
  stores: string[],
) {
  // La marca se suelta a propósito al cambiar de categoría: su lista depende
  // de la búsqueda y una combinación marca+categoría ajena daría 0 resultados.
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (category) params.set("category", category);
  if (sort) params.set("sort", sort);
  if (minPrice) params.set("minPrice", minPrice);
  if (maxPrice) params.set("maxPrice", maxPrice);
  for (const s of stores) params.append("store", s);
  const qs = params.toString();
  return qs ? `/?${qs}` : "/";
}

export function CategoryFilters({ categories, query, selectedCategory, sort, minPrice, maxPrice, stores }: CategoryFiltersProps) {
  const canUseLandingLinks = !query && !sort && !minPrice && !maxPrice && stores.length === 0;

  return (
    <div className="rounded-2xl border border-black/10 bg-white p-5 transition-colors dark:border-white/10 dark:bg-[#0c0c10]">
      <h2 className="font-display text-base font-bold tracking-tight text-[#09090b] dark:text-white">Categorías</h2>
      <div className="mt-3.5 flex flex-col gap-1.5">
        <FilterLink active={!selectedCategory} href={buildCategoryUrl("", query, sort, minPrice, maxPrice, stores)}>
          <ParaphernaliaIcon category="todas" className="size-4 shrink-0 opacity-80" />
          <span className="truncate">Todas</span>
          <LinkPendingBadge>{null}</LinkPendingBadge>
        </FilterLink>
        {categories.map((cat) => {
          const href = canUseLandingLinks
            ? categoryLandingPath(cat.category)
            : buildCategoryUrl(cat.category, query, sort, minPrice, maxPrice, stores);

          return (
            <FilterLink active={selectedCategory === cat.category} href={href} key={cat.category}>
              <ParaphernaliaIcon category={cat.category} className="size-4 shrink-0 opacity-80" />
              <span className="truncate">{formatCategoryDisplayName(cat.category)}</span>
              <LinkPendingBadge>
                <span
                  className={`ml-auto shrink-0 rounded-md px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums transition-colors ${
                    selectedCategory === cat.category
                      ? "bg-accent-foreground/15 text-accent-foreground"
                      : "bg-[#f6f6f3] text-zinc-600 group-hover:bg-accent group-hover:text-accent-foreground dark:bg-[#14141a] dark:text-white/55 dark:group-hover:bg-accent dark:group-hover:text-accent-foreground"
                  }`}
                >
                  {cat.count}
                </span>
              </LinkPendingBadge>
            </FilterLink>
          );
        })}
      </div>
    </div>
  );
}

function FilterLink({ active, children, href }: { active: boolean; children: React.ReactNode; href: string }) {
  return (
    <Link
      aria-current={active ? "page" : undefined}
      className={`group flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition-colors duration-200 ${
        active
          ? "border-accent bg-accent text-accent-foreground"
          : "border-transparent bg-[#f6f6f3] text-zinc-700 hover:border-accent/60 hover:bg-white hover:text-[#09090b] dark:bg-[#14141a] dark:text-white/75 dark:hover:border-accent/60 dark:hover:bg-[#1a1a22] dark:hover:text-white"
      }`}
      href={href}
      scroll={false}
    >
      {children}
    </Link>
  );
}
