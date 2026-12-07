export const RETIRED_STORE_SLUG = "friendlygrow" as const;
export const RETIRED_STORE_SLUGS = [RETIRED_STORE_SLUG] as const;

const RETIRED_STORE_SLUG_SET = new Set<string>(RETIRED_STORE_SLUGS);

export function isRetiredStoreSlug(slug: string | null | undefined): boolean {
  if (!slug) return false;
  return RETIRED_STORE_SLUG_SET.has(slug.trim().toLowerCase());
}
