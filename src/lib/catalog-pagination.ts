export type StrictPageResult =
  | { ok: true; page: number }
  | { ok: false };

/**
 * Parsea y valida de forma estricta el parámetro de página.
 *
 * Reglas:
 * - Ausente, vacío o undefined -> página 1 (válido).
 * - Arrays / parámetros repetidos -> inválido.
 * - Negativos, 0, NaN, decimales, notación científica (1e2), sufijos (2abc), fuera de SafeInteger -> inválido.
 * - Solo se admiten enteros positivos representados por cadenas de dígitos sin ceros a la izquierda (/^[1-9]\d*$/).
 */
export function parseStrictPage(raw: unknown): StrictPageResult {
  if (raw === undefined || raw === null || raw === "") {
    return { ok: true, page: 1 };
  }

  // Parámetros repetidos (?page=2&page=3) se descartan
  if (Array.isArray(raw)) {
    return { ok: false };
  }

  if (typeof raw !== "string") {
    return { ok: false };
  }

  const trimmed = raw.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) {
    return { ok: false };
  }

  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    return { ok: false };
  }

  return { ok: true, page: parsed };
}

export type PaginationUrlOptions = {
  currentParams?: Record<string, string | string[] | undefined>;
  isLanding?: boolean;
};

/**
 * Construye la URL de navegación SSR para una página de destino.
 *
 * Reglas:
 * - Primera página nunca incluye ?page=1; regresa al path base limpio.
 * - En landings canónicas (/categorias/*, /marcas/*), no se filtran parámetros
 *   por defecto (como sort=stores_desc): solo path actual + (?page=N si N > 1).
 * - En Home, conserva todos los filtros activos (q, category, brand, store múltiples, precios, sort).
 */
export function buildPaginationUrl(
  basePath: string,
  targetPage: number,
  options: PaginationUrlOptions = {},
): string {
  const isLanding = options.isLanding ?? false;

  if (isLanding) {
    if (targetPage <= 1) {
      return basePath;
    }
    return `${basePath}?page=${targetPage}`;
  }

  // Home: preservar parámetros de filtrado
  const searchParams = new URLSearchParams();
  const rawParams = options.currentParams ?? {};

  for (const [key, value] of Object.entries(rawParams)) {
    if (!value || key === "page") continue;

    if (Array.isArray(value)) {
      for (const item of value) {
        if (item) searchParams.append(key, item);
      }
    } else if (typeof value === "string" && value.trim()) {
      searchParams.set(key, value.trim());
    }
  }

  if (targetPage > 1) {
    searchParams.set("page", String(targetPage));
  }

  const queryString = searchParams.toString();
  if (!queryString) {
    return basePath;
  }

  const separator = basePath.includes("?") ? "&" : "?";
  return `${basePath}${separator}${queryString}`;
}

export type SeoPolicyOptions = {
  basePath: string;
  hasOtherFilters: boolean;
  isLanding?: boolean;
  page: number;
};

/**
 * Define la política de indexación (robots) y canonicalización según directrices SEO:
 * - Home puro (solo page=N) y landings puras (solo page=N):
 *   index, follow con canonical PROPIA por página (página 1 usa la URL base).
 * - Vistas con filtros activos (búsqueda, orden, precios, tiendas, etc.):
 *   noindex, follow con canonical apuntando a la URL base limpia, evitando indexar combinatorias.
 */
export function getCatalogRobotsAndCanonical({
  basePath,
  hasOtherFilters,
  page,
}: SeoPolicyOptions): {
  alternates: { canonical: string };
  robots: { follow: boolean; index: boolean };
} {
  if (hasOtherFilters) {
    return {
      robots: { index: false, follow: true },
      alternates: { canonical: basePath },
    };
  }

  // Sin otros filtros
  const canonical = page > 1 ? `${basePath}?page=${page}` : basePath;
  return {
    robots: { index: true, follow: true },
    alternates: { canonical },
  };
}
