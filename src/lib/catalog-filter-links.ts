import { formatPrice } from "./format";

export type CatalogFilterState = {
  query: string;
  category: string;
  brand: string;
  minPrice: string;
  maxPrice: string;
  sort: string;
  stores: readonly string[];
};

export function buildCatalogFilterUrl(filters: CatalogFilterState) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({
    q: filters.query, category: filters.category, brand: filters.brand,
    minPrice: filters.minPrice, maxPrice: filters.maxPrice, sort: filters.sort,
  })) {
    if (value) params.set(key, value);
  }
  for (const store of new Set(filters.stores)) params.append("store", store);
  const query = params.toString();
  // Filter changes always start at page one.
  return query ? `/?${query}` : "/";
}

export function buildActiveCatalogFilters(
  filters: CatalogFilterState,
  labels: { brand?: string; stores?: readonly { slug: string; name: string }[] } = {},
) {
  const chips: Array<{ key: string; label: string; href: string }> = [];
  const add = (key: string, label: string, update: Partial<CatalogFilterState>) => {
    chips.push({ key, label, href: buildCatalogFilterUrl({ ...filters, ...update }) });
  };
  const priceLabel = (value: string) => Number.isFinite(Number(value)) && Number(value) >= 0
    ? formatPrice(Number(value)) : value;

  if (filters.query) add("q", `Búsqueda: ${filters.query}`, { query: "" });
  if (filters.category) add("category", `Categoría: ${filters.category}`, { category: "" });
  if (filters.brand) add("brand", `Marca: ${labels.brand || filters.brand}`, { brand: "" });
  if (filters.minPrice) add("minPrice", `Desde ${priceLabel(filters.minPrice)}`, { minPrice: "" });
  if (filters.maxPrice) add("maxPrice", `Hasta ${priceLabel(filters.maxPrice)}`, { maxPrice: "" });
  for (const slug of new Set(filters.stores)) {
    const name = labels.stores?.find((store) => store.slug === slug)?.name ?? slug;
    add(`store:${slug}`, `Tienda: ${name}`, { stores: filters.stores.filter((store) => store !== slug) });
  }

  return {
    chips,
    clearHref: buildCatalogFilterUrl({ query: "", category: "", brand: "", minPrice: "", maxPrice: "", stores: [], sort: filters.sort }),
  };
}
