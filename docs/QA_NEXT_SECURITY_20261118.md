# Informe de QA — Parche Acotado de Seguridad Next.js 16.4.6 (18 de noviembre de 2026)

- **Fecha**: 18 de noviembre de 2026
- **Tarea**: SOLOWEED_NEXT_SECURITY_R3 (Cierre documental final tras QA independiente de Codex)
- **Estado de Cierre**: **PARCHE LOCAL IMPLEMENTADO Y QA FUNCIONAL VERIFICADA POR CODEX — CANDIDATA CON SEGUIMIENTO DE AUDITORÍA DEV PENDIENTE (NO RELEASE APROBADA CI/PROD)**
- **Orquestador / Revisor**: Codex | **Ejecutor**: Gemini 3.8 Flash High
- **Directorio de trabajo (`cwd`)**: `E:/soloWeed`
- **Modelo utilizado**: `gemini-3.8-flash-high`
- **Alcance de archivos**:
  - `package.json` (modificado: pin exacto de `next` y `eslint-config-next` a `16.4.6`)
  - `package-lock.json` (modificado: actualización acotada de 12 paquetes Next.js, SWC y ESLint plugin; +48/-48 líneas; congelado por `tested-dependency-hashes.json`)
  - `docs/QA_NEXT_SECURITY_20261118.md` (nuevo informe de cierre)
  - `docs/PROJECT_STATUS.md` (actualizado con estado del parche de seguridad y QA)
  - `docs/MEJORAS_CHECKLIST.md` (actualizado con BM11/BM12)
  - `docs/RUNBOOK.md` (actualizado con estado de dependencias y advertencia resuelta)
- **Baseline de archivos**: 1354 archivos (1349 preservados, 5 existentes modificados autorizados + 1 nuevo, 0 ajenos).
- **Evidencia local autoritativa**: `scratch/next-security-20261118/` (`final-results.json`).

---

## 1. Justificación y Remediación de Seguridad

- **Vulnerabilidades remediadas en dependencias de producción**:
  - [GHSA-mfr8-8qww-v76h](https://github.com/vercel/next.js/security/advisories/GHSA-mfr8-8qww-v76h): Divulgación de información a través de parámetros raíz en `unstable_cache`.
  - [GHSA-vc7v-qv4w-wrv8](https://github.com/vercel/next.js/security/advisories/GHSA-vc7v-qv4w-wrv8): Fuga de caché a través de valores de parámetros raíz en funciones anidadas.
- **Versión anterior**: `16.4.4`
- **Versión objetivo implementada**: `16.4.6` (tanto para `next` en `dependencies` como para `eslint-config-next` en `devDependencies`).

---

## 2. Evidencia de Instalación y Auditorías

- **Entorno de aislamiento**:
  - `DATABASE_URL="postgresql://soloweed_e2e:qa@127.0.0.1:1/soloweed_e2e"`
  - `E2E_DATABASE="1"`
  - `SKIP_DATABASE_STATIC_PARAMS="1"`
- **Resolución de dependencias (`npm.cmd ls next eslint-config-next @next/eslint-plugin-next`)**:
  - Exit code: 0
  - Árbol resuelto:
    ```text
    soloweed@0.1.0 E:\soloWeed
    ├─┬ eslint-config-next@16.4.6
    │ └── @next/eslint-plugin-next@16.4.6
    └── next@16.4.6 overridden
    ```
- **Auditoría de dependencias de producción (`npm.cmd audit --omit=dev --json`)**:
  - Exit code: **0** (`review-audit-production.json`).
  - Resumen: **0 avisos detectados por npm audit en las dependencias de producción del checkout local** (total: 0, critical: 0, high: 0, moderate: 0, low: 0, info: 0); avisos Next remediados localmente. La versión desplegada y la seguridad del sitio en producción no se verificaron.
- **Auditoría completa del árbol (`npm.cmd audit --json`)**:
  - Exit code: **1** (`review-audit-all.json`).
  - Resumen: **14 avisos de severidad alta**, 0 moderados, 0 críticos.
  - Origen: [GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf) (vulnerabilidad ReDoS en `picomatch` `<=4.0.7`, actualizada el 17 de noviembre de 2026, sin parche publicado upstream).
  - Alcance: Afecta estrictamente a la cadena de herramientas de desarrollo (`picomatch` transitivo en `micromatch` → `fast-glob` / `tinyglobby` → `@next/eslint-plugin-next`, `eslint-config-next` y `@typescript-eslint/*`).
  - **Comparación con el baseline previo (`review-audit-baseline.json`)**: El baseline antes del parche ya contenía exactamente los mismos 14 paquetes de desarrollo con severidad alta más el paquete `next` moderado. El parche a Next.js 16.4.6 eliminó localmente los 2 avisos moderados y la auditoría no detecta paquetes afectados adicionales respecto al baseline.
  - **Impacto en CI**: El workflow `.github/workflows/ci.yml` ejecuta `npm audit --audit-level=high`, por lo que este aviso de severidad alta en la cadena dev bloquea localmente ese gate. No se declara el árbol completo limpio ni CI en verde. CI remoto no ha sido ejecutado (no se afirma fallo remoto). No se debe reducir el umbral de auditoría ni forzar downgrades/upgrades desordenados.
- **Generación de cliente Prisma (`prisma generate`)**:
  - Exit code: 0 (Prisma Client v6.19.3 generado exitosamente bajo aislamiento).

---

## 3. Evidencia de Verificación Independiente (Ejecutada por Codex)

Codex ejecutó de forma exhaustiva e independiente la suite completa de verificación:

- **Pruebas unitarias (`npm run test`)**:
  - **582/582 PASS** (122 suites, 0 fallos, 0 omitidos; exit code: 0; `review-unit.log`).
- **Linter (`npm run lint`)**:
  - Exit code: **0**, 0 errores, 2 advertencias preexistentes por imports no usados en `tests/public-performance.test.ts` (`parsePublicPerformanceConfig` y `buildBrowserTargets`; `review-lint.log`).
- **TypeScript (`tsc --noEmit`)**:
  - Exit code: **0** (`review-typecheck.log`).
- **Compilación Webpack (`npm run build`)**:
  - Exit code: **0** en el **primer intento** (1 attempt), sin advertencia nativa de seguridad de Next.js (`securityNudge: false`), con `staticParamsSkipped: true` (`SKIP_DATABASE_STATIC_PARAMS=1`; `review-build.log`). Valida compilación y tipado; se declara explícitamente que no certifica datos ni comportamiento en runtime.
- **Pruebas E2E Playwright (`npm run test:e2e`)**:
  - **140/140 PASS** (0 fallos, 0 omitidos, duración 3.9 min, exit code: 0; `review-e2e.log`).
  - Cobertura completa en los 4 proyectos: `chromium`, `mobile-chromium`, `firefox`, `webkit`.
  - Verifica Next.js compilado, SSR bot/sin JS y flujo de autenticación HTTPS en loopback con cookie segura.
- **Aislamiento de Base de Datos y QA Efímera (Puerto 55436)**:
  - Se aprovisionó un clúster dedicado y desechable en el puerto **55436** (con identidad restringida `soloweed_e2e`).
  - Verificación de permisos e identidad aprobada; migraciones y seed sintético exclusivos para pruebas.
  - Catálogo sintético: 42 Product, 84 Offer, 2 Store con hashes idénticos antes y después; 0 User, 0 Session, 0 AuthRateLimit, 0 Push, 0 metadata fixture stores residuales; 4 clics salientes legítimos de prueba en OutboundClick.
  - El clúster efímero en 55436 fue **completamente detenido y cerrado** tras la verificación (`qa-closure.log`).
  - El servicio PostgreSQL en puerto 5432 (WSL) permaneció online antes y después; se documenta que **no constituye evidencia de producción ni salud productiva**. Cero accesos y cero mutaciones a la base de datos viva de producción.

---

## 4. Estado Final y Limitaciones Operativas

- **Estado de Dependencias**: Parche acotado Next.js 16.4.6 verificado funcionalmente en su totalidad a nivel local. 0 avisos detectados por npm audit en las dependencias de producción del checkout local; avisos Next remediados localmente. La versión desplegada y la seguridad del sitio en producción no se verificaron.
- **Seguimiento de Seguridad Dev (BM11)**: 14 paquetes dev afectados por ReDoS en `picomatch` `<=4.0.7` ([GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)), sin parche disponible upstream al 17 de noviembre de 2026. Bloquea localmente el gate `npm audit --audit-level=high` de CI.
- **Pendientes para Publicación**:
  - Migración viva de `AuthRateLimit` `20261113090000` en PostgreSQL de producción permanece pendiente de autorización y aplicación manual en ventana controlada.
  - CI remoto no ha sido ejecutado.
  - Cero mutaciones en Git (sin commit, push, stage ni worktrees) y cero despliegues ejecutados.
