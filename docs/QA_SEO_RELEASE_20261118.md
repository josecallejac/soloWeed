# Informe de QA — SEO Release, Fallback y Línea Base de Rendimiento (18 de noviembre de 2026)

- **Fecha**: 18 de noviembre de 2026
- **Estado de Cierre**: **QA FUNCIONAL LOCAL APROBADA — CANDIDATA CON SEGUIMIENTO DE SEGURIDAD PENDIENTE ANTES DE PUBLICAR (NO RELEASE APROBADA CI/PROD)**
- **Orquestador / Revisor**: Codex | **Ejecutor**: Gemini 3.8 Flash High
- **Directorio de trabajo**: `E:/soloWeed` | **HEAD Git**: `6181a59` (0 mutaciones Git, sin commit/stage/push/deploy)
- **Alcance**: 14 archivos (6 existentes modificados + 8 nuevos; 1340 preservados de 1346 baseline, 0 faltantes/ajenos). Código congelado en `tested-source-hashes.json`.

---

## 1. Evidencia de Verificación Independiente (Ejecutada por Codex)

- **Unit**: 582/582 PASS (122 suites, 0 fallos, 0 omitidos; exit 0; `review-unit.log` [local no versionado]).
- **Lint**: Exit 0, 0 errores, 2 warnings por imports no usados (`parsePublicPerformanceConfig` y `buildBrowserTargets` en `tests/public-performance.test.ts`; `review-lint.log` [local no versionado]).
- **TypeScript**: `tsc --noEmit` exit 0 (`review-typecheck.log` [local no versionado]).
- **Webpack Build**: Primera ejecución compiló todo y cerró con exit 1 por recordatorio de seguridad nativo Next.js; reintento normal con el mismo comando exacto (sin cambiar versiones ni desactivar flags) exit 0 (`review-build-retry.log` [local no versionado]).
- **E2E Playwright**: 140/140 PASS (0 fallos, 0 skips, 4.3 min; 1 corrida completa en chromium, mobile-chromium, firefox, webkit; `review-e2e.log` [local no versionado], `playwright-review/index.html` [local no versionado]).
  - 140 casos del proyecto: 128 previos + 12 nuevos (3 por navegador). Verifica SSR bot/sin JS: OG/Twitter propios, canonical estable, imagen propia local con query preservada, fallback PNG (8 bytes + IHDR 1200x630 legible) y redacción honesta de stock.
- **PostgreSQL QA (puerto 55435)**: Detenido (`qa-closure.log` [local no versionado]). Catálogo 42 Product, 84 Offer, 2 Store con hashes idénticos before/after; 0 User/Session/AuthRateLimit/metadata fixture stores; 4 clics salientes sintéticos preservados. Servicio 5432 online antes/después (no se afirma producción ni salud de producción). Cero accesos/mutaciones a producción.

---

## 2. Líneas Base de Rendimiento (Mediciones de Laboratorio Local)

### Rendimiento HTTP (`performance-http.json` [local no versionado])
6 rutas x 3 muestras = 18 mediciones. 5 dentro de presupuesto, health 503 fuera de presupuesto por seed histórico de agosto (estado esperado del fixture, BD ok; NO todo HTTP pass, no hay salud de producción verificada).
- p50 (ms): home: 31 | sitemap: 12 | health: 15 (HTTP 503) | product: 29 | category: 16 | brand: 19.

### Rendimiento Móvil en Navegador (`performance-mobile.json` [local no versionado])
4 rutas x 3 = 12 navegaciones. Google Pixel 7 emulado (412x839), `clientCache: freshContextPerSample`, `serverCache: unreset`, sin throttle CPU/red, tráfico externo bloqueado, ventana fija 1500 ms tras `document.fonts.ready`, LCP vía PerformanceObserver.

| Ruta | Path | TTFB p50 | FCP p50 | LCP p50 | Load p50 | Transfer p50 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **home** | `/` | 11 ms | 476 ms | 476 ms | 538 ms | 16.6 KB |
| **product** | `/productos/raw/classic-king-size-slim` | 5 ms | 500 ms | 500 ms | 546 ms | 24.0 KB |
| **category** | `/categorias/papelillos` | 12 ms | 456 ms | 456 ms | 507 ms | 13.9 KB |
| **brand** | `/marcas/ocb` | 11 ms | 452 ms | 452 ms | 507 ms | 13.5 KB |

- *Límites*: Métricas de laboratorio sintético; no representan dispositivos físicos, condiciones de red real ni percentiles CrUX/campo. INP y CLS null (no medidos; el harness no ejecuta interacciones continuas ni instrumenta CLS; no implica imposibilidad universal de medir INP). No se afirma mejora comparativa (nueva línea base).

---

## 3. Hallazgo de Seguridad Actual (18 Noviembre 2026) y Bloqueo de Publicación

- **Auditoría de Producción**: `npm audit --omit=dev --json` (`audit-production.json` [local no versionado]) exit 1: 1 paquete afectado (`next` 16.4.4) con 2 avisos de severidad moderada (0 altos, 0 críticos):
  - [GHSA-mfr8-8qww-v76h](https://github.com/vercel/next.js/security/advisories/GHSA-mfr8-8qww-v76h): Information disclosure across root params when 'use cache' is called through unstable_cache().
  - [GHSA-vc7v-qv4w-wrv8](https://github.com/vercel/next.js/security/advisories/GHSA-vc7v-qv4w-wrv8): Cache leak across root param values in nested 'use cache' functions via delayed inner stream metadata.
- **Análisis de Impacto**: Publicados el 3 de noviembre de 2026, afectan rango `<=16.4.4`. Parche vendor: 16.4.5; sugerencia npm: 16.4.6. La app usa `unstable_cache`, pero NO se encontró `'use cache'`, `next/root-params` ni `cacheComponents`. La explotabilidad no está demostrada (no constituye prueba de incidente), pero se registra el aviso oficial.
- **Condición para Publicación**: Actualización acotada de `next`/`eslint-config-next` y lockfile a versión corregida en una **nueva tanda autorizada**, con su respectiva QA. Migración viva `AuthRateLimit`, CI remoto y deploy en producción permanecen **pendientes de autorización**.
