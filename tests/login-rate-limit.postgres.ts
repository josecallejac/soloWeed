/**
 * Prueba de integración opt-in para verificar concurrencia atómica, persistencia
 * entre conexiones independientes y mitigación real de carreras en AuthRateLimit.
 *
 * Requiere:
 *   E2E_DATABASE=1
 *   DATABASE_URL="postgresql://soloweed_e2e:ci@127.0.0.1:5432/soloweed_e2e"
 *   LOGIN_RATE_LIMIT_DB_TEST=1
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { withSafeE2eDatabase } from "../scripts/lib/e2e-database";

async function main() {
  if (process.env.LOGIN_RATE_LIMIT_DB_TEST !== "1") {
    console.log("LOGIN_RATE_LIMIT_DB_TEST!=1: prueba de integracion PostgreSQL omitida.");
    process.exit(0);
  }

  // Las guardas de seguridad de base de datos se ejecutan ANTES de instanciar Prisma
  await withSafeE2eDatabase(
    process.env,
    async (databaseUrl) => {
      const { PrismaClient } = await import("@prisma/client");
      return new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    },
    async (prisma1) => {
      // Importación dinámica dentro del work seguro para garantizar que el singleton no cargue antes
      const {
        ACCOUNT_MAX_ATTEMPTS,
        cleanupExpiredRateLimits,
        hashRateLimitKey,
        IP_MAX_ATTEMPTS,
        reserveLoginAttempt,
      } = await import("../src/lib/login-rate-limit");

      console.log("Iniciando pruebas de concurrencia atómica y persistencia de AuthRateLimit en QA...");

      const createdKeys = new Set<string>();
      const hex = randomBytes(4).toString("hex");
      const h1 = hex.slice(0, 4);
      const h2 = hex.slice(4, 8);
      const ipPrefix = `2001:db8:${h1}:${h2}`;
      assert.equal(isIP(`${ipPrefix}::1`), 6, "El prefijo IPv6 debe formar direcciones IPv6 válidas según RFC");

      const accountEmail = `qa-concurrent-${hex}-${randomUUID()}@example.test`;
      const accountKey = hashRateLimitKey("account", accountEmail);
      createdKeys.add(accountKey);

      let prisma2: import("@prisma/client").PrismaClient | null = null;
      let prisma3: import("@prisma/client").PrismaClient | null = null;
      let cleanupClient: import("@prisma/client").PrismaClient | null = null;

      try {
        // Test 1: 30 solicitudes concurrentes para la misma cuenta desde 30 IPs IPv6 únicas válidas
        const ipBatch = Array.from({ length: 30 }, (_, i) => `${ipPrefix}::${(i + 1).toString(16)}`);
        for (const ip of ipBatch) {
          assert.equal(isIP(ip), 6, `Dirección IP ${ip} debe ser IPv6 válida`);
          createdKeys.add(hashRateLimitKey("ip", ip));
        }

        const accountResults = await Promise.all(
          ipBatch.map((ip) =>
            reserveLoginAttempt({
              clientIp: ip,
              db: prisma1,
              email: accountEmail,
            }),
          ),
        );

        const accountAllowed = accountResults.filter((r) => r.allowed).length;
        const accountBlocked = accountResults.filter((r) => !r.allowed && r.reason === "account_limit").length;

        assert.equal(accountAllowed, ACCOUNT_MAX_ATTEMPTS, `Deben permitirse exactamente ${ACCOUNT_MAX_ATTEMPTS} intentos por cuenta`);
        assert.equal(accountBlocked, 30 - ACCOUNT_MAX_ATTEMPTS, "25 solicitudes deben ser bloqueadas por account_limit");
        console.log(`[PASS] Concurrencia de cuenta: 30 solicitudes concurrentes -> ${accountAllowed} permitidos, ${accountBlocked} bloqueados.`);

        // Test 2: 30 solicitudes concurrentes desde la misma IP hacia 30 cuentas distintas
        const sharedIp = `${ipPrefix}:1::1`;
        assert.equal(isIP(sharedIp), 6, "sharedIp debe ser IPv6 válida");
        const ipKey = hashRateLimitKey("ip", sharedIp);
        createdKeys.add(ipKey);

        const emailBatch = Array.from({ length: 30 }, () => `qa-batch-${hex}-${randomUUID()}@example.test`);
        for (const em of emailBatch) {
          createdKeys.add(hashRateLimitKey("account", em));
        }

        const ipResults = await Promise.all(
          emailBatch.map((email) =>
            reserveLoginAttempt({
              clientIp: sharedIp,
              db: prisma1,
              email,
            }),
          ),
        );

        const ipAllowed = ipResults.filter((r) => r.allowed).length;
        const ipBlocked = ipResults.filter((r) => !r.allowed && r.reason === "ip_limit").length;

        assert.equal(ipAllowed, IP_MAX_ATTEMPTS, `Deben permitirse exactamente ${IP_MAX_ATTEMPTS} intentos por IP`);
        assert.equal(ipBlocked, 30 - IP_MAX_ATTEMPTS, "10 solicitudes deben ser bloqueadas por ip_limit");
        console.log(`[PASS] Concurrencia de IP: 30 solicitudes concurrentes -> ${ipAllowed} permitidos, ${ipBlocked} bloqueados.`);

        // Test 3: Desconexión genuina y recreación de cliente para verificar persistencia real
        console.log("Desconectando prisma1 y recreando prisma2...");
        await prisma1.$disconnect();

        const { PrismaClient } = await import("@prisma/client");
        const databaseUrl = process.env.DATABASE_URL!;
        prisma2 = new PrismaClient({ datasources: { db: { url: databaseUrl } } });

        const persistEmail = `qa-persist-check-${hex}-${randomUUID()}@example.test`;
        createdKeys.add(hashRateLimitKey("account", persistEmail));

        const persistCheck = await reserveLoginAttempt({
          clientIp: sharedIp,
          db: prisma2,
          email: persistEmail,
        });
        assert.equal(persistCheck.allowed, false, "El cliente nuevo debe observar que la IP compartida sigue bloqueada");
        assert.equal(persistCheck.reason, "ip_limit");
        console.log("[PASS] Persistencia entre conexiones independientes comprobada.");

        // Test 4: Expiración con SQL directamente sobre la fila propia del test
        console.log("Simulando expiración de fila de prueba mediante SQL...");
        await prisma2.$executeRaw`
          UPDATE "AuthRateLimit"
          SET "expiresAt" = CURRENT_TIMESTAMP - interval '1 second'
          WHERE "key" = ${accountKey}
        `;

        const resetIp = `${ipPrefix}::999`;
        assert.equal(isIP(resetIp), 6, "resetIp debe ser IPv6 válida");
        createdKeys.add(hashRateLimitKey("ip", resetIp));

        const resetCheck = await reserveLoginAttempt({
          clientIp: resetIp,
          db: prisma2,
          email: accountEmail,
        });
        assert.equal(resetCheck.allowed, true, "Una cuenta expirada debe reiniciar cupo a 1 y ser permitida");
        assert.equal(resetCheck.attempts, 1);
        console.log("[PASS] Expiración y reinicio atómico comprobados.");

        // Test 5: Limpieza acotada respeta contadores activos ajenos
        console.log("Verificando que cleanup respeta contadores activos ajenos...");
        const activeKey = hashRateLimitKey("account", `qa-active-${hex}@example.test`);
        const expiredKey = hashRateLimitKey("account", `qa-expired-${hex}@example.test`);
        createdKeys.add(activeKey);
        createdKeys.add(expiredKey);

        await prisma2.$executeRaw`
          INSERT INTO "AuthRateLimit" ("key", "scope", "attempts", "expiresAt", "createdAt", "updatedAt")
          VALUES
            (${activeKey}, 'account', 3, CURRENT_TIMESTAMP + interval '10 minutes', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
            (${expiredKey}, 'account', 5, CURRENT_TIMESTAMP - interval '5 minutes', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `;

        await cleanupExpiredRateLimits(prisma2, 10);

        const checkRows = await prisma2.$queryRaw<Array<{ key: string }>>`
          SELECT "key" FROM "AuthRateLimit" WHERE "key" IN (${activeKey}, ${expiredKey})
        `;
        const survivingKeys = new Set(checkRows.map((r) => r.key));
        assert.equal(survivingKeys.has(activeKey), true, "El contador activo NO debe ser borrado por cleanup");
        assert.equal(survivingKeys.has(expiredKey), false, "El contador expirado debe ser borrado por cleanup");
        console.log("[PASS] Protección contra borrado de contadores activos comprobada.");

        // Test 6: Regresión real de carrera concurrente entre renovación y cleanup
        console.log("Verificando regresión real de carrera concurrente entre renovación y cleanup...");
        prisma3 = new PrismaClient({ datasources: { db: { url: databaseUrl } } });

        const raceEmail = `qa-cleanup-race-${hex}-${randomUUID()}@example.test`;
        const raceKey = hashRateLimitKey("account", raceEmail);
        createdKeys.add(raceKey);

        await prisma2.$executeRaw`
          INSERT INTO "AuthRateLimit" ("key", "scope", "attempts", "expiresAt", "createdAt", "updatedAt")
          VALUES (${raceKey}, 'account', 5, CURRENT_TIMESTAMP - interval '1 hour', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `;

        let unlock!: () => void;
        let signalReady!: () => void;
        const gate = new Promise<void>((resolve) => {
          unlock = resolve;
        });
        const ready = new Promise<void>((resolve) => {
          signalReady = resolve;
        });

        try {
          const renewal = prisma3.$transaction(
            async (tx) => {
              await tx.$executeRaw`
                UPDATE "AuthRateLimit"
                SET "expiresAt" = CURRENT_TIMESTAMP + interval '15 minutes'
                WHERE "key" = ${raceKey}
              `;
              signalReady();
              await gate;
            },
            { timeout: 10000 },
          );

          await ready;

          // Ejecutar cleanup concurrentemente mientras prisma3 retiene el lock sobre raceKey
          const cleanupPromise = cleanupExpiredRateLimits(prisma2, 10);

          await Promise.race([
            cleanupPromise.then((deleted) => ({ status: "finished", deleted })),
            new Promise<{ status: string }>((resolve) => setTimeout(() => resolve({ status: "waiting-on-row-lock" }), 300)),
          ]);

          unlock();
          await renewal;
          await cleanupPromise;

          const remainingRows = await prisma2.$queryRaw<Array<{ attempts: number }>>`
            SELECT "attempts" FROM "AuthRateLimit" WHERE "key" = ${raceKey}
          `;
          assert.equal(
            remainingRows.length,
            1,
            "Cleanup debe preservar una fila expirada que fue renovada por otra transacción antes de la eliminación",
          );
          assert.equal(remainingRows[0].attempts, 5, "Los intentos deben permanecer intactos");
          console.log("[PASS] Regresión real de carrera concurrente superada: fila renovada preservada.");
        } finally {
          unlock?.();
        }
      } finally {
        const databaseUrl = process.env.DATABASE_URL!;
        const { PrismaClient } = await import("@prisma/client");

        let activeDb: import("@prisma/client").PrismaClient | null = prisma2 ?? prisma3 ?? null;
        if (!activeDb) {
          try {
            cleanupClient = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
            activeDb = cleanupClient;
          } catch (initErr) {
            console.error("No se pudo instanciar cliente de contingencia para cleanup:", initErr);
          }
        }

        try {
          if (activeDb && createdKeys.size > 0) {
            const keyArray = Array.from(createdKeys);
            await activeDb.$executeRaw`
              DELETE FROM "AuthRateLimit" WHERE "key" = ANY(${keyArray})
            `;
            console.log(`Limpieza completada: ${keyArray.length} claves de prueba eliminadas.`);
          }
        } catch (cleanErr) {
          console.error("Error durante eliminación de fixtures en finally:", cleanErr);
        } finally {
          if (prisma3) {
            await prisma3.$disconnect().catch(() => {});
          }
          if (prisma2) {
            await prisma2.$disconnect().catch(() => {});
          }
          if (cleanupClient) {
            await cleanupClient.$disconnect().catch(() => {});
          }
          if (prisma1) {
            await prisma1.$disconnect().catch(() => {});
          }
        }
      }
    },
  );
}

main().catch((err) => {
  console.error("Error en prueba de integracion PostgreSQL AuthRateLimit:", err);
  process.exit(1);
});
