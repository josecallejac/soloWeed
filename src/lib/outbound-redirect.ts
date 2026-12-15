/**
 * Helper puro de validación y seguridad para redirecciones salientes (/ir).
 * 
 * Reglas de diseño:
 * - Aceptar únicamente URLs absolutas HTTP y HTTPS con hostname no vacío (esquemas case-insensitive).
 * - RECHAZAR (no sanitizar/limpiar) URLs con credenciales embebidas (username/password).
 * - Rechazar esquemas peligrosos (javascript:, data:, file:, etc.), protocol-relative (//) y rutas relativas.
 * - Rechazar caracteres de control (CR, LF, TAB, C0, DEL), backslashes y entradas malformadas.
 * - Rechazar URLs con barras anómalas (https:///path, https:/host, https:host).
 * - Preservar semántica legítima de path, query params y hash (sin allowlists arbitrarias de dominios).
 * - Validar IDs de oferta como enteros decimales positivos seguros para PostgreSQL Int (<= 2147483647).
 */

export const OUTBOUND_SECURITY_HEADERS = {
  "X-Robots-Tag": "noindex, nofollow",
  "Cache-Control": "private, no-store",
} as const;

export const OUTBOUND_FALLBACK_PATH = "/";

/**
 * Límite máximo para el tipo de dato INTEGER firmado de PostgreSQL (Offer.id en Prisma).
 * 2^31 - 1 = 2,147,483,647.
 */
export const MAX_SAFE_OFFER_ID = 2_147_483_647;

/**
 * Valida y extrae un ID de oferta numérico decimal seguro.
 * Rechaza 0, negativos, decimales, notación científica, hex, NaN, Infinity, leading zeros
 * y desbordamientos superiores a MAX_SAFE_OFFER_ID (2147483647).
 */
export function parseSafeOfferId(raw: unknown): number | null {
  if (typeof raw === "number") {
    if (!Number.isSafeInteger(raw) || raw <= 0 || raw > MAX_SAFE_OFFER_ID) {
      return null;
    }
    return raw;
  }

  if (typeof raw !== "string") {
    return null;
  }

  const trimmed = raw.trim();
  if (trimmed !== raw || !/^[1-9]\d*$/.test(raw)) {
    return null;
  }

  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > MAX_SAFE_OFFER_ID) {
    return null;
  }

  return parsed;
}

/**
 * Valida un destino saliente para /ir.
 * Devuelve la URL canónica validada (string) o null si es insegura o inválida.
 */
export function validateOutboundUrl(raw: unknown): string | null {
  if (typeof raw !== "string") {
    return null;
  }

  // Rechazar caracteres de control C0 (0x00-0x1F, incluyendo \r, \n, \t) y DEL (0x7F)
  if (/[\x00-\x1F\x7F]/.test(raw)) {
    return null;
  }

  // Rechazar backslashes
  if (raw.includes("\\")) {
    return null;
  }

  // Exigir esquema case-insensitive http:// o https:// con exactamente dos barras seguidas de un carácter no barra ni espacio
  // Rechaza https:///path (tres barras), https:/host (una barra), https:host (sin barra), relative y protocol-relative
  if (!/^https?:\/\/[^\/\s]/i.test(raw)) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }

  // Aceptar exclusivamente esquemas http: y https:
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  // RECHAZAR terminantemente credenciales embebidas (username / password)
  if (parsed.username !== "" || parsed.password !== "") {
    return null;
  }

  // Exigir hostname no vacío
  if (!parsed.hostname || parsed.hostname.trim() === "") {
    return null;
  }

  return parsed.href;
}
