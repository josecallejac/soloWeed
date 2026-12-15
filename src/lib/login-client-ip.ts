import { isIP } from "node:net";

export const UNKNOWN_CLIENT_IP = "unknown";

export type HeaderGetter = {
  get(name: string): string | null | undefined;
};

/**
 * Canonicaliza representaciones de direcciones IP (IPv4 e IPv6).
 *
 * Reglas de equivalencia:
 * - IPv6 expandido vs comprimido (ej. 2001:0db8:0:0:0:0:0:1 vs 2001:db8::1)
 *   se canonicalizan a la misma representación RFC 5952 mediante el parser estándar de Node (new URL).
 * - IPv4-mapped IPv6 en formato decimal o hexadecimal (ej. ::ffff:192.0.2.1, ::ffff:c000:0201, ::ffff:c000:201)
 *   se convierten a la forma canónica IPv4 (192.0.2.1) para compartir exactamente el mismo bucket de rate limit.
 */
export function normalizeIp(ip: string): string {
  const trimmed = ip.trim().toLowerCase();
  const version = isIP(trimmed);

  if (version === 4) {
    return trimmed;
  }

  if (version === 6) {
    try {
      const parsedHost = new URL(`http://[${trimmed}]`).hostname.replace(/^\[|\]$/g, "").toLowerCase();

      // Detección de IPv4-mapped IPv6 (prefijo ::ffff:)
      if (parsedHost.startsWith("::ffff:")) {
        const mappedPart = parsedHost.slice(7);

        // Caso 1: Notación decimal con puntos (::ffff:192.0.2.1)
        if (mappedPart.includes(".") && isIP(mappedPart) === 4) {
          return mappedPart;
        }

        // Caso 2: Notación hexadecimal de 32 bits (ej. c000:201 o c000:0201)
        const hexParts = mappedPart.split(":");
        if (hexParts.length === 2) {
          const high = parseInt(hexParts[0], 16);
          const low = parseInt(hexParts[1], 16);
          if (Number.isFinite(high) && Number.isFinite(low)) {
            const b1 = (high >> 8) & 0xff;
            const b2 = high & 0xff;
            const b3 = (low >> 8) & 0xff;
            const b4 = low & 0xff;
            const reconstructed = `${b1}.${b2}.${b3}.${b4}`;
            if (isIP(reconstructed) === 4) {
              return reconstructed;
            }
          }
        }
      }

      return parsedHost;
    } catch {
      return trimmed;
    }
  }

  return trimmed;
}

/**
 * Resuelve la dirección IP del cliente bajo configuración cerrada y explícita.
 *
 * Directrices de seguridad:
 * - AUTH_TRUSTED_IP_HEADER controla el único encabezado en el que se confía.
 * - Valores admitidos: "none" (por defecto), "x-real-ip", "cf-connecting-ip".
 * - Si AUTH_TRUSTED_IP_HEADER es "none", ausente o inválido: ignora TODOS los encabezados
 *   y retorna UNKNOWN_CLIENT_IP ("unknown").
 * - X-Forwarded-For SIEMPRE es ignorado debido al riesgo de spoofing arbitrario.
 * - La cabecera configurada debe contener una única IP literal válida (node:net isIP).
 *   Cualquier valor con listas separadas por coma, puertos o caracteres no válidos
 *   se rechaza devolviendo UNKNOWN_CLIENT_IP.
 */
export function resolveClientIp(
  headers: HeaderGetter,
  trustedHeaderConfig = process.env.AUTH_TRUSTED_IP_HEADER,
): string {
  const configured = (trustedHeaderConfig ?? "none").trim().toLowerCase();

  // Solo se admiten encabezados explícitos conocidos y de fuente única
  if (configured !== "x-real-ip" && configured !== "cf-connecting-ip") {
    return UNKNOWN_CLIENT_IP;
  }

  const rawHeader = headers.get(configured);
  if (typeof rawHeader !== "string") {
    return UNKNOWN_CLIENT_IP;
  }

  const candidate = rawHeader.trim();
  if (!candidate) {
    return UNKNOWN_CLIENT_IP;
  }

  // Si contiene comas o espacios, no es una IP literal única (rechazar listas estilo XFF)
  if (candidate.includes(",") || candidate.includes(" ")) {
    return UNKNOWN_CLIENT_IP;
  }

  // Validar si es una IPv4 o IPv6 sintácticamente válida
  const ipVersion = isIP(candidate);
  if (ipVersion === 0) {
    return UNKNOWN_CLIENT_IP;
  }

  return normalizeIp(candidate);
}
