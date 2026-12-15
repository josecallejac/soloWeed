import { createHash } from "node:crypto";
import { prisma } from "./prisma";

export const ACCOUNT_MAX_ATTEMPTS = 5;
export const IP_MAX_ATTEMPTS = 20;
export const RATE_LIMIT_WINDOW_SECONDS = 900; // 15 minutos

export type RateLimitScope = "account" | "ip";

export type RateLimitReservation = {
  allowed: boolean;
  attempts: number;
  expiresAt?: Date;
  reason?: "account_limit" | "ip_limit" | "db_error";
};

export type RateLimitDb = {
  $queryRaw<T = unknown>(query: TemplateStringsArray | unknown, ...values: unknown[]): Promise<T>;
  $executeRaw?(query: TemplateStringsArray | unknown, ...values: unknown[]): Promise<number>;
};

/**
 * Genera una clave hash determinista SHA-256 para la tabla AuthRateLimit.
 * Previene la persistencia o exposición de correos o IPs en texto plano.
 */
export function hashRateLimitKey(scope: RateLimitScope, identifier: string): string {
  const normalized = identifier.trim().toLowerCase();
  return createHash("sha256").update(`${scope}:${normalized}`).digest("hex");
}

type UpsertResultRow = {
  attempts: number;
  expiresAt: Date;
};

/**
 * Reserva atómicamente un intento en PostgreSQL para una clave dada.
 *
 * Decisiones de diseño y atomicidad:
 * 1. Todos los intentos consumen cupo (incluso exitosos), evitando condiciones de carrera
 *    donde requests paralelas puedan bypassar el contador.
 * 2. Las solicitudes bloqueadas se saturan al límite (maxAttempts + 1) y NO extienden
 *    la ventana de expiración original.
 * 3. Si la ventana expiró, el contador se reinicia a 1 con una nueva ventana de 15 minutos.
 * 4. Fallo cerrado (fail-closed): Si la base falla o la tabla no existe, se rechaza
 *    inmediatamente la operación sin fallback en memoria.
 * 5. Registro de errores estático y sanitizado: nunca se imprime error.message, PII ni detalles de conexión.
 */
export async function reserveScopeAttempt({
  db = prisma,
  identifier,
  maxAttempts,
  scope,
}: {
  db?: RateLimitDb;
  identifier: string;
  maxAttempts: number;
  scope: RateLimitScope;
}): Promise<RateLimitReservation> {
  const key = hashRateLimitKey(scope, identifier);

  try {
    // Consulta atómica con INSERT ... ON CONFLICT DO UPDATE y RETURNING
    const rows = await db.$queryRaw<UpsertResultRow[]>`
      INSERT INTO "AuthRateLimit" ("key", "scope", "attempts", "expiresAt", "createdAt", "updatedAt")
      VALUES (
        ${key},
        ${scope},
        1,
        CURRENT_TIMESTAMP + interval '15 minutes',
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
      )
      ON CONFLICT ("key") DO UPDATE
      SET
        "attempts" = CASE
          WHEN "AuthRateLimit"."expiresAt" <= CURRENT_TIMESTAMP THEN 1
          WHEN "AuthRateLimit"."attempts" <= ${maxAttempts} THEN "AuthRateLimit"."attempts" + 1
          ELSE "AuthRateLimit"."attempts"
        END,
        "expiresAt" = CASE
          WHEN "AuthRateLimit"."expiresAt" <= CURRENT_TIMESTAMP THEN CURRENT_TIMESTAMP + interval '15 minutes'
          ELSE "AuthRateLimit"."expiresAt"
        END,
        "updatedAt" = CURRENT_TIMESTAMP
      RETURNING "attempts", "expiresAt"
    `;

    const row = rows[0];
    if (!row) {
      return { allowed: false, attempts: 0, reason: "db_error" };
    }

    // Si los intentos tras el incremento no superan el máximo permitido, la solicitud tiene cupo
    const allowed = row.attempts <= maxAttempts;
    return {
      allowed,
      attempts: row.attempts,
      expiresAt: row.expiresAt,
      reason: allowed ? undefined : (scope === "account" ? "account_limit" : "ip_limit"),
    };
  } catch {
    // Fail-closed seguro: log estrictamente estático, sin volcar error.message, cadenas de conexión ni PII
    console.error("AuthRateLimit: error en consulta de reserva atómica");
    return { allowed: false, attempts: 0, reason: "db_error" };
  }
}

/**
 * Limpieza acotada de registros vencidos en AuthRateLimit con protección contra carreras.
 *
 * Protección contra borrado de registros activos:
 * 1. La subconsulta selecciona únicamente registros cuya expiración sea menor a CURRENT_TIMESTAMP,
 *    ordenados y acotados con FOR UPDATE SKIP LOCKED para no esperar ni bloquear transacciones activas.
 * 2. La cláusula WHERE exterior revalida de forma independiente `AND "expiresAt" < CURRENT_TIMESTAMP`.
 *    Si un cliente concurrente renovó la expiración de la fila mientras se resolvían locks,
 *    la fila NO se borra.
 */
export async function cleanupExpiredRateLimits(db: RateLimitDb = prisma, limit = 50): Promise<number> {
  try {
    if (typeof db.$queryRaw === "function") {
      const deletedRows = await db.$queryRaw<Array<{ key: string }>>`
        DELETE FROM "AuthRateLimit"
        WHERE "key" IN (
          SELECT "key" FROM "AuthRateLimit"
          WHERE "expiresAt" < CURRENT_TIMESTAMP
          ORDER BY "expiresAt" ASC
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
        )
        AND "expiresAt" < CURRENT_TIMESTAMP
        RETURNING "key"
      `;
      return deletedRows?.length ?? 0;
    }
    return 0;
  } catch {
    return 0;
  }
}

/**
 * Orquestación de reserva de intentos de login con límites separados:
 * 1. Primero reserva límite por IP (máx 20 intentos en 15 min).
 *    Si la IP está bloqueada, se detiene aquí y NO crea filas ni consume cupos por cuenta.
 * 2. Si la IP tiene cupo, reserva límite por cuenta (máx 5 intentos en 15 min).
 * 3. Ejecuta y espera explícitamente una limpieza acotada de registros expirados para no dejar
 *    promesas pendientes en el ciclo de vida de la petición.
 */
export async function reserveLoginAttempt({
  clientIp,
  db = prisma,
  email,
}: {
  clientIp: string;
  db?: RateLimitDb;
  email: string;
}): Promise<RateLimitReservation> {
  // 1. Límite por IP
  const ipReservation = await reserveScopeAttempt({
    db,
    identifier: clientIp,
    maxAttempts: IP_MAX_ATTEMPTS,
    scope: "ip",
  });

  if (!ipReservation.allowed) {
    return ipReservation;
  }

  // 2. Límite por Cuenta
  const accountReservation = await reserveScopeAttempt({
    db,
    identifier: email,
    maxAttempts: ACCOUNT_MAX_ATTEMPTS,
    scope: "account",
  });

  if (!accountReservation.allowed) {
    return accountReservation;
  }

  // 3. Limpieza acotada esperada explícitamente
  await cleanupExpiredRateLimits(db);

  return { allowed: true, attempts: accountReservation.attempts, expiresAt: accountReservation.expiresAt };
}
