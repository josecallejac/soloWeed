import { prisma } from "./prisma";
import { verifyPassword } from "./password";
import { createSession } from "./auth";
import { reserveLoginAttempt, type RateLimitDb } from "./login-rate-limit";

export const MAX_EMAIL_LENGTH = 254;
export const MAX_PASSWORD_LENGTH = 1024;
export const LOGIN_GENERIC_ERROR = "Email o password incorrectos.";

// Hash scrypt pre-calculado sintácticamente válido para usuarios inexistentes.
// Mitiga discrepancias de temporización en scrypt ejecutando el cálculo (~100ms)
// de forma uniforme cuando la solicitud tiene cupo en el rate limiter.
export const DUMMY_PASSWORD_HASH =
  "00000000000000000000000000000000:00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000";

export type LoginUserRow = {
  id: number;
  passwordHash: string;
  role: string;
};

export type LoginDependencies = {
  createSession?: (userId: number) => Promise<void>;
  db?: RateLimitDb;
  findUserByEmail?: (email: string, db: RateLimitDb) => Promise<LoginUserRow | null>;
  reserveAttempt?: typeof reserveLoginAttempt;
  verifyPassword?: (password: string, passwordHash: string) => Promise<boolean>;
};

export type AuthenticateResult = {
  error?: string;
  success: boolean;
  userId?: number;
};

/**
 * Busca un usuario por correo normalizado en PostgreSQL.
 */
async function defaultFindUserByEmail(email: string, db: RateLimitDb): Promise<LoginUserRow | null> {
  const users = await db.$queryRaw<LoginUserRow[]>`
    SELECT "id", "passwordHash", "role" FROM "User" WHERE "email" = ${email} LIMIT 1
  `;
  return users[0] ?? null;
}

/**
 * Orquesta el flujo de autenticación de credenciales para usuarios internos.
 *
 * Pasos de seguridad:
 * 1. Sanitización y validación estricta de longitudes (email <= 254, password <= 1024).
 * 2. Reserva atómica en PostgreSQL de cupos por IP (20) y por cuenta (5).
 *    Si no hay cupo o la BD falla, se rechaza inmediatamente SIN ejecutar scrypt.
 * 3. Si hay cupo, se consulta el usuario y se ejecuta verificación de contraseña:
 *    - Si el usuario existe, se verifica contra su passwordHash.
 *    - Si el usuario no existe, se ejecuta verificación con DUMMY_PASSWORD_HASH para mitigar timing.
 * 4. Solo si las credenciales son válidas y el rol es estrictamente ADMIN se crea la sesión.
 * 5. Cualquier fallo o excepción interna devuelve el mismo mensaje de error genérico
 *    y emite logs estáticos sin detalles de conexión, email ni password.
 */
export async function authenticateUser({
  clientIp,
  deps = {},
  emailRaw,
  passwordRaw,
}: {
  clientIp: string;
  deps?: LoginDependencies;
  emailRaw: unknown;
  passwordRaw: unknown;
}): Promise<AuthenticateResult> {
  try {
    const db = deps.db ?? prisma;
    const reserve = deps.reserveAttempt ?? reserveLoginAttempt;
    const verify = deps.verifyPassword ?? verifyPassword;
    const findUser = deps.findUserByEmail ?? defaultFindUserByEmail;
    const sessionCreator = deps.createSession ?? createSession;

    // 1. Validación de tipos y longitudes de entrada
    if (typeof emailRaw !== "string" || typeof passwordRaw !== "string") {
      return { success: false, error: LOGIN_GENERIC_ERROR };
    }

    const email = emailRaw.trim().toLowerCase();
    const password = passwordRaw;

    if (!email || email.length > MAX_EMAIL_LENGTH || !password || password.length > MAX_PASSWORD_LENGTH) {
      return { success: false, error: LOGIN_GENERIC_ERROR };
    }

    // 2. Reserva de intentos en rate limiter (IP primero, luego Cuenta)
    const reservation = await reserve({ clientIp, db, email });
    if (!reservation.allowed) {
      return { success: false, error: LOGIN_GENERIC_ERROR };
    }

    // 3. Consulta de usuario
    const user = await findUser(email, db);

    // 4. Verificación de contraseña uniforme (timing mitigation)
    const targetHash = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
    const isPasswordValid = await verify(password, targetHash);

    // 5. Criterio de aceptación estricto: usuario existe, es ADMIN y contraseña coincide
    if (!user || user.role !== "ADMIN" || !isPasswordValid) {
      return { success: false, error: LOGIN_GENERIC_ERROR };
    }

    // 6. Creación de sesión
    await sessionCreator(user.id);
    return { success: true, userId: user.id };
  } catch {
    // Fail-closed seguro ante cualquier error de reserva, consulta, verificación o creación de sesión
    console.error("Login: fallo en proceso de autenticacion");
    return { success: false, error: LOGIN_GENERIC_ERROR };
  }
}
