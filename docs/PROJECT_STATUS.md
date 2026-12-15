# Estado Operativo Del Proyecto

Ultima revision de codigo local: 20 de noviembre de 2026 (Mejoras SEO on-page y estructuradas con skill seo: QA funcional local aprobada en R4 autorizada; suite E2E 160/160 PASS en 4 proyectos; suites unitarias, linter, build Webpack, TypeScript y Googlebot HTML aprobados; 0 mutaciones en base de datos productiva).

## Estado Actual Del 20 De Noviembre (Mejoras SEO On-Page y Estructuradas con Skill seo — Cierre R4 Aprobado)

- **Estado de la Prioridad**: **QA LOCAL APROBADO TRAS R4 AUTORIZADA (local-qa-approved-r4) — VERIFICACIÓN INDEPENDIENTE POR CODEX: E2E 160/160 PASS (0 RETRIES EN 4 PROYECTOS), FOCUSED WEBKIT 10/10 PASS, LINT Y TYPESCRIPT EXIT 0, HTTP GOOGLEBOT 8/8 Y VISUAL 8/8 PASS; UNITARIAS 595/595 Y BUILD WEBPACK VERIFICADOS POR HASHES R3 REUTILIZADOS**.
- **Resumen Técnico**:
  - Implementación técnica guiada por la skill `seo` v2.0 (commit `afa8da942115f2961fdbfa80807ea0b232ff6c00`, `addyosmani/web-quality-skills`), sin auditorías repetitivas ni afirmaciones no verificables de ranking o indexación.
  - **Autorización de ronda extra R4**: El usuario autorizó explícitamente una única ronda extra limitada (*"Vamos x esa ronda extra limitada"*), acotada exclusivamente a la corrección del localizador del test E2E en WebKit, sin cambios de código en la aplicación ni en helpers.
  - **Encabezado H1 visible en Home**: Añadido en la sección Hero (`Compara precios de parafernalia en Chile`) antes del buscador, conservando diseño responsive y el encabezado `<h2>Comparaciones encontradas` para retrocompatibilidad. Subtítulo ajustado a "...según los últimos registros de cada tienda".
  - **Helper puro de metadatos `src/lib/catalog-seo.ts`**: Títulos honestos, descripciones sin superlativos (`El mejor` / `siempre`), eliminación de duplicación de `SoloWeed` por plantilla de layout, y canonicals/robots delegados de `getCatalogRobotsAndCanonical`.
  - **Navegación y Schema BreadcrumbList**: Componente Server Component `SeoBreadcrumbs` y helper `buildBreadcrumbsJsonLd` desplegados en detalle de producto (usando `canonicalPath` resuelto) y landings de categoría/marca, asegurando coincidencia 1:1 entre navegación visual y microdatos.
  - **Contenido visible SSR `CatalogSeoContent`**: Guías contextuales en primera página con criterios de comparación de especificaciones declaradas por fabricantes y enlaces a categorías presentes en marcas; suprimidas automáticamente en `page > 1` para prevenir contenido duplicado.
  - **Colecciones paginadas coherentes**: `CollectionPage` JSON-LD actualizado para usar la URL paginada (`...?page=2`) en `url` y `@id`.
  - **Identidad del Sitio**: Entidad `Organization` publisher añadida a `buildHomeJsonLd` con logo vectorial `/icon-512.svg` sin datos de contacto inventados.
  - **Directivas Robots**: Permiso explícito `max-image-preview: large` en layout raíz y helper público de metadatos.
  - **Corrección Test-Only en R4 (`tests/e2e/catalog-seo.spec.ts`)**: Localizador semántico accesible `page.getByRole("navigation", { name: "Migas de pan" })` con aserción explícita de autowait `toHaveCount(1)` y `toBeVisible()`, descartando elementos de navegación ocultos durante transiciones Next.js en WebKit.
  - **Histórico Previo R3**: En R3 la suite E2E finalizó con 159/160 PASS (1 fallo en WebKit por colisión de localizador CSS). La ronda extra R4 superó esta limitación alcanzando 160/160 PASS.
  - **Evidencia Independiente Verificada por Codex (20 de noviembre, R4)**:
    - E2E Playwright completo: 160/160 PASS en 4.4m (`r4/e2e.log`, exit 0, 0 retries) en Chromium, Mobile Chromium, Firefox y WebKit.
    - E2E Playwright focalizado WebKit: 10/10 PASS en 33.3s (`r4/focused-webkit.log`, exit 0, 0 retries).
    - Linter: exit 0, 0 errores, 2 warnings preexistentes en `tests/public-performance.test.ts` (`r4/lint.log`).
    - TypeScript noEmit: exit 0 (`r4/typecheck.log`).
    - HTTP SEO (Googlebot): 8/8 PASS (`r4/http-seo-results.json`).
    - Visual Browser: 8/8 vistas PASS (`overflow: false`, 0 errores runtime; `r4/review-browser-results.json`, imagen `visual-category-mobile.png`).
    - Pruebas unitarias (595/595, 126 suites) y build Webpack Next.js 16.4.6: Evidencia R3 reutilizada (`rerunR4: false`) por hashes de código de app idénticos.
    - Base de datos de QA (puerto 55437): 42 productos, 84 ofertas, 2 tiendas intactos; 0 residuos de usuarios, sesiones, rate limit ni push; 4 clics salientes de prueba; base detenida. Cero accesos a producción (`productionAccess: false`).
  - **Alcance**: 4 archivos en R4 frente a baseline de 1362 (1358 preservados). Alcance global SEO: 17 archivos frente a baseline 1356 (1345 preservados, 0 ajenos).
  - **Estado Operativo**: Cierre formal aprobado en QA local (`local-qa-approved-r4`). Tarea completada sin rondas adicionales.
  - Informe técnico detallado: [docs/QA_SEO_MEJORAS_20261119.md](QA_SEO_MEJORAS_20261119.md).

## Estado Actual Del 18 De Noviembre (Seguimiento Dev picomatch — Bloqueo Externo Sin Parche Upstream)

- **Estado de la Prioridad**: **Investigación local verificada; remediación pendiente de parche upstream; auditoría completa bloqueada.**
- **Resumen Técnico**:
  - Se investigó la cadena de desarrollo afectada por el advisory [GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf) (ReDoS en `picomatch <=4.0.7`, CVSS 7.5).
  - La última versión publicada en el registro de npm es `4.0.7`; el PR upstream micromatch/picomatch#194 (*fix: treat a leading ? in an extglob body as a wildcard*) permanece abierto como discusión técnica abierta y no es un parche de seguridad oficial. No existe versión corregida en registry ni upgrade upstream en consumidores.
  - Los 14 paquetes de severidad alta reportados en `npm audit` corresponden a un único advisory propagado por dependencias de desarrollo (`micromatch` / `fast-glob` / `tinyglobby` bajo `eslint-config-next` y `@typescript-eslint/*`). El gate completo de CI (`npm audit --audit-level=high`) bloquea localmente con exit code 1; se mantiene el gate sin relajar y no se declara CI en verde.
  - **Instalación y Runtime Limpios**: Una instalación limpia de producción (`npm ci --omit=dev --ignore-scripts --no-audit --no-fund`) añade 145 paquetes y `npm ls --omit=dev --all` confirma la exclusión total de paquetes de desarrollo independientes. `npm audit --omit=dev --audit-level=high` da 0 avisos en la metadata local de dependencias declaradas (no constituye certificación del sitio desplegado).
  - **Copia interna compilada en Next.js 16.4.6**: La copia interna compilada `next/dist/compiled/picomatch` (sin campo `version`, SHA-256 idéntico en root y fresh: `607dc79784c1161c33076903769dba23e63d9d9ccfe3c4695a32ebe3a5ab892d`) está presente en la instalación LOCAL limpia de dependencias de producción examinada; el análisis de 29 archivos nft (5260 entradas) detectó 2 entradas en `.next/next-server.js.nft.json` (sin inspección del sitio desplegado). `npm audit` no analiza código embebido; 0 avisos en dependencias no prueba ausencia de código en runtime.
  - **Probe sintético acotado en aislamiento**: Pruebas locales de Codex en subprocesos aislados (sin HTTP/DB/red/modificaciones de app) en standalone v2, standalone v4 y la copia interna de Next confirmaron que el caso control `*.ts` pasa en <1 ms, mientras que el patrón ReDoS `+(*a)` superó el timeout de 1000 ms (terminación por `SIGTERM` / `ETIMEDOUT` tras emitir marcador `ready`). Representa evaluación sintética local compatible con el comportamiento ReDoS descrito; no demuestra explotabilidad HTTP ni asigna versión al módulo interno.
  - **Alcanzabilidad (Reachability)**: Next.js usa picomatch en `match-remote-pattern.js` con hosts literales de `next.config.ts`; la URL aporta el texto a comparar y no el patrón. No se demostró entrada HTTP que permita elegir un glob malicioso en el flujo revisado de imágenes (análisis acotado a remote patterns; no auditoría exhaustiva del framework ni inspección de producción).
  - La sugerencia automática de npm de degradar a `eslint-config-next@14.2.35` está expresamente rechazada por incompatibilidad con Next.js 16.4.6 y React 19.
  - No se declara cambiada la app, no se resuelve la prioridad de forma cosmética ni se declara una nueva QA funcional aprobada (las 582 unitarias y 140 E2E son histórico previo).
  - **Remediación en dos vías**: Un override de `picomatch` en `package.json` no modifica `next/dist/compiled/picomatch`. La vía A (paquetes dev independientes) requiere release oficial parcheada de picomatch con GHSA actualizado, compatibilidad major 2/4 y lockfile mínimo; la vía B (copia interna embebida) depende de una release oficial de Next.js con vendor corregido o mitigación upstream verificable (prohibidos parches en node_modules), revalidando módulo, hash y probe en instalación limpia.
  - Informe técnico detallado: [docs/QA_PICOMATCH_20261118.md](QA_PICOMATCH_20261118.md).

## Revision Local Del 18 De Noviembre (Parche Acotado de Seguridad Next.js 16.4.6 — Cierre R3 Verificado)

- **Estado de Cierre**: **PARCHE LOCAL IMPLEMENTADO Y QA FUNCIONAL VERIFICADA POR CODEX — CANDIDATA CON SEGUIMIENTO DE AUDITORÍA DEV PENDIENTE (NO RELEASE APROBADA CI/PRODUCCIÓN)**.
- **Evidencia Independiente Verificada por Codex (`final-results.json`)**:
  - Pruebas unitarias: 582/582 PASS (122 suites, 0 fallos, 0 omitidos; exit 0; `review-unit.log`).
  - Linter: exit 0, 0 errores, 2 warnings preexistentes por imports no usados en `tests/public-performance.test.ts` (`parsePublicPerformanceConfig` y `buildBrowserTargets`; `review-lint.log`).
  - TypeScript noEmit: exit 0 (`review-typecheck.log`).
  - Build Webpack: exit 0 en el primer intento sin recordatorio de seguridad nativo (security nudge: false), con `SKIP_DATABASE_STATIC_PARAMS=1` (`review-build.log`; validación de compilación y tipos, no demuestra datos ni comportamiento en runtime).
  - E2E Playwright: 140/140 PASS (0 fallos, 0 omitidos, 3.9 min, exit 0; `review-e2e.log`) en Chromium, Mobile Chromium, Firefox y WebKit con Next.js compilado y transporte HTTPS efímero en login.
  - Auditoría de dependencias de producción (`npm audit --omit=dev --json`): exit 0, **0 avisos detectados por npm audit en las dependencias de producción del checkout local** (`review-audit-production.json`); avisos moderados [GHSA-mfr8-8qww-v76h](https://github.com/vercel/next.js/security/advisories/GHSA-mfr8-8qww-v76h) y [GHSA-vc7v-qv4w-wrv8](https://github.com/vercel/next.js/security/advisories/GHSA-vc7v-qv4w-wrv8) remediados localmente. La versión desplegada y la seguridad del sitio en producción no se verificaron.
  - Auditoría completa del árbol (`npm audit --json`): exit 1, 14 avisos de severidad alta, 0 moderados, 0 críticos (`review-audit-all.json`). Origen: [GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf) (`picomatch` `<=4.0.7`, ReDoS, actualizado el 17 de noviembre, sin parche disponible upstream) en la cadena de devDependencies. El baseline previo (`review-audit-baseline.json`) ya contenía exactamente los mismos 14 paquetes dev altos; la auditoría no detecta paquetes afectados adicionales respecto al baseline y se eliminó el paquete Next moderado. Como `.github/workflows/ci.yml` ejecuta `npm audit --audit-level=high`, el resultado local bloquea ese gate de CI. No se declara el árbol completo limpio ni CI en verde; CI remoto no se ha ejecutado.
  - Base de datos QA efímera (puerto 55436): clúster dedicado temporal con rol restringido `soloweed_e2e`, detenido (`qa-closure.log`). Catálogo de 42 Product, 84 Offer, 2 Store con hashes idénticos before/after; 0 User/Session/AuthRateLimit/Push/metadata fixtures residuales; 4 clics salientes legítimos de prueba en OutboundClick preservados. Servicio PostgreSQL 5432 (WSL) online antes y después (se documenta explícitamente que no constituye evidencia de producción ni salud productiva). Cero accesos/mutaciones a producción.
  - Alcance: 6 archivos (5 existentes modificados autorizados + 1 nuevo); baseline de 1354 archivos (1349 preservados, 0 ajenos). Lockfile: 12 paquetes de Next.js + raíz modificados (+48/-48 líneas). Código de app congelado en `scratch/seo-release-20261118/tested-source-hashes.json` y dependencias congeladas en `scratch/next-security-20261118/tested-dependency-hashes.json`. HEAD main `6181a59`, sin mutaciones Git ni deploy.
- **Seguimiento y Pendientes Operativos**:
  - BM11: seguimiento de los 14 paquetes dev afectados por picomatch hasta disponibilidad de parche upstream.
  - Migración viva `AuthRateLimit` `20261113090000`, CI remoto y despliegue a producción permanecen pendientes de autorización.
- **Informes Técnicos**: Detalle del parche en [docs/QA_NEXT_SECURITY_20261118.md](QA_NEXT_SECURITY_20261118.md). Cierre funcional SEO previo en [docs/QA_SEO_RELEASE_20261118.md](QA_SEO_RELEASE_20261118.md).

## Revision Local Del 18 De Noviembre (SEO Release, Fallback y Rendimiento — Histórico Previo al Parche)

- **Estado de Cierre**: **QA FUNCIONAL LOCAL APROBADA — CANDIDATA CON SEGUIMIENTO DE SEGURIDAD PENDIENTE ANTES DE PUBLICAR (NO RELEASE APROBADA CI/PRODUCCIÓN)**.
- **Evidencia Independiente Verificada por Codex**:
  - Pruebas unitarias: 582/582 PASS (122 suites, 0 fallos, 0 omitidos; `review-unit.log` [local no versionado], exit 0).
  - Linter: exit 0, 0 errores, 2 warnings por imports no usados en `tests/public-performance.test.ts` (`parsePublicPerformanceConfig` y `buildBrowserTargets`; `review-lint.log` [local no versionado]).
  - TypeScript noEmit: exit 0 (`review-typecheck.log` [local no versionado] limpio).
  - Build Webpack: primera compilación exitosa con exit 1 por recordatorio nativo de seguridad Next.js; reintento normal con el mismo comando exacto (sin alterar versiones ni flags) exit 0 (`review-build-retry.log` [local no versionado]).
  - E2E Playwright: 140/140 PASS (0 fallos, 0 omitidos, 4.3 min; 1 corrida completa en chromium, mobile-chromium, firefox, webkit; `review-e2e.log` [local no versionado]). Verifica SSR bot/sin JS: OG/Twitter propios, canonical estable, imagen propia local con query preservada, fallback PNG (8 bytes + IHDR 1200x630 legible) y redacción honesta de stock ("disponibilidad referencial según último registro").
  - Línea base HTTP: 6 rutas x 3 muestras = 18; 5 dentro de presupuesto; `/api/health` 503 fuera de presupuesto debido al seed sintético histórico de agosto (estado esperado del fixture, BD ok; no hay salud de producción verificada). p50 (ms): home 31, sitemap 12, health 15, product 29, category 16, brand 19.
  - Línea base móvil de laboratorio: 4 rutas x 3 = 12 navegaciones emulando Google Pixel 7 (412x839), `clientCache: freshContextPerSample`, `serverCache: unreset`, sin throttling, red externa bloqueada, ventana de 1500 ms tras `fonts.ready`. p50 TTFB/FCP/LCP/Load (ms): home 11/476/476/538, product 5/500/500/546, category 12/456/456/507, brand 11/452/452/507. Métricas de laboratorio sintético; INP y CLS null (no medidos). No se afirma mejora comparativa (nueva línea base).
  - Base de datos QA efímera (puerto 55435): detenida (`qa-closure.log` [local no versionado]). Catálogo 42 Product, 84 Offer, 2 Store con hashes idénticos before/after; 0 fixtures residuales. Servicio PostgreSQL 5432 online antes y después (no se afirma producción ni salud de producción). Cero accesos/mutaciones a producción.
  - Alcance: 14 archivos (6 existentes modificados + 8 nuevos); baseline de 1346 archivos (1340 preservados, 6 autorizados modificados, 0 ajenos). HEAD main `6181a59`, sin mutaciones Git ni deploy. Código congelado en `tested-source-hashes.json`.
- **Seguimiento de Seguridad Pendiente (18 de noviembre)**:
  - `npm audit --omit=dev --json` informa 1 paquete afectado (`next` 16.4.4) con 2 avisos moderados (0 altos, 0 críticos): [GHSA-mfr8-8qww-v76h](https://github.com/vercel/next.js/security/advisories/GHSA-mfr8-8qww-v76h) y [GHSA-vc7v-qv4w-wrv8](https://github.com/vercel/next.js/security/advisories/GHSA-vc7v-qv4w-wrv8) (publicados el 3 de noviembre; afectan `<=16.4.4`; parche vendor 16.4.5; sugerencia npm 16.4.6).
  - La app usa `unstable_cache`, pero no tiene `'use cache'`, `next/root-params` ni `cacheComponents`. Explotabilidad no demostrada (no es incidente), pero se registra como pendiente de seguridad obligatorio antes de publicar: actualización acotada de `next`/`eslint-config-next`/lock a versión corregida en otra tanda autorizada. No ejecutar `next upgrade`.
  - Migración viva `AuthRateLimit` `20261113090000`, CI remoto y publicación siguen pendientes de autorización y ejecución.
- **Informe Tecnico de QA**: Detalle exhaustivo en [docs/QA_SEO_RELEASE_20261118.md](QA_SEO_RELEASE_20261118.md). Historico previo en [docs/QA_RECOMENDACIONES_20261111.md](QA_RECOMENDACIONES_20261111.md).

## Revision Local Del 11 De Noviembre (Historico QA Recomendaciones)

- **Alertas (BM05)**: Motor desacoplado web-push con VAPID, endpoints seguros y retry systemd validado con dobles sinteticos.
- **Consultas de Catalogo (BM07)**: Pushdown SQL con soporte de alias y variantes; 8/8 pruebas PostgreSQL en QA aprobadas.
- **Historial de Precios (BM09)**: Consultas SQL de ventana 90d + ancla previa, graficos SVG de 30/90 dias e integracion (466 pruebas unitarias pasan). Suite E2E aprobada en los 4 navegadores tras autorizacion de R4 test-only por el usuario.
- **CI Preparado (BM06)**: Workflow `.github/workflows/ci.yml` configurado con PostgreSQL efimero y pasos opt-in para catalogo e historial; ejecucion en CI remoto para cambios locales no ejecutada, pendiente de publicacion.
- **Estado de Cierre**: **QA LOCAL APROBADO** (84/84 E2E en Chromium, Mobile Chromium, Firefox y WebKit; 466/466 unitarias, lint/tsc/build exit 0, Postgres catalogo 8/8, curacion 4/4 e historial PASS). El bloqueo previo de WebKit en R3 fue superado en R4 (ajuste test-only a Tab nativo autorizado por el usuario: *"Si, corregir solo ese test"*). No constituye aprobacion de produccion, CI remoto ni despliegue.
- **Informe Maestro de QA**: Detalle exhaustivo en [docs/QA_RECOMENDACIONES_20261111.md](QA_RECOMENDACIONES_20261111.md).

## Revision Local Del 2 De Noviembre (Historico)

La continuacion de QA corrige los siete avisos altos de herramientas de
desarrollo: auditoria total sin altos/criticos, 15 moderados derivados de
minimatch antiguo; auditoria de produccion en cero. La migracion de la cadena
ESLint/plugins queda como BM11. El checkout conserva 431 pruebas aprobadas,
lint y build Webpack aislado.

Se preparo un paquete revisable de 23 archivos sobre `6181a59` con A01-A05,
dependencias, CI y runbook. En una instalacion limpia Node 22.23.4/Linux pasan
342 pruebas (78 suites), cuatro pruebas PostgreSQL, lint, TypeScript, build,
auditorias y provisionado/migraciones/seed sobre una base desechable. Los conteos
del seed quedan en 42 productos/84 ofertas/2 tiendas. Los contenedores y sus
volumenes efimeros se eliminaron. Evidencia y parche: `scratch/final-qa-review/`.

Playwright prueba el build mediante `npm run start`. El paquete enumera 56 casos
E2E, pero no los ejecuta: Chrome MCP sigue bloqueando localhost por su politica
de URLs. CI remoto y navegacion real siguen pendientes de publicacion aprobada.
No se hizo commit, push, PR ni deploy; el trabajo local previo sigue intacto.

El historial siguiente describe las tandas anteriores a este cierre de QA.

La continuacion de altas A03/A04/A05 esta implementada localmente. La curacion
revalida ofertas y productos bajo bloqueos en una transaccion Serializable;
protege todos los campos/ofertas de productos de cuatro o mas tiendas y solo
suma tiendas nuevas con identidad exacta y GTIN/titulo coincidentes. No mueve
ofertas vinculadas y revierte escrituras parciales o conflictos, con reintentos
acotados. Cuatro pruebas PostgreSQL reales de colisiones, packs y concurrencia
pasan en una instancia desechable; fixtures y contenedor eliminados al terminar.
El workflow incorpora estas pruebas opt-in con las guardas QA de A02.

La consulta de sesion es de solo lectura: las sesiones invalidas regresan null
sin borrar cookies ni filas al renderizar. Logout conserva la revocacion en su
Server Action; ocho pruebas verifican sesiones, redirecciones y regreso al login.
No se hicieron pruebas HTTP/navegador con cookies reales.

Next/eslint-config-next 16.4.4, sharp 0.35.5, undici 6.29.1, source-map-js 1.2.2
y baseline-browser-mapping actualizado resuelven el bloqueo de auditoria de
produccion: cero avisos en `npm audit --omit=dev --audit-level=high`. El arbol
completo aun informa 7 altos y 16 moderados en herramientas de desarrollo.
Pasan 431 pruebas unitarias (90 suites), lint, TypeScript y build Webpack aislado
sin consultar PostgreSQL productivo. Evidencia: `scratch/high-priority-review/`.
Estos resultados corresponden al checkout actual con trabajo previo conservado;
no equivalen a CI remoto, E2E ni publicacion. No hubo commit, push ni deploy.

Los parrafos siguientes conservan el historial de las tandas anteriores.

La tanda de seguridad A01/A02 centraliza la serializacion segura de JSON-LD en
home, landings y ficha, y restringe el seed/Playwright a base y usuario
`soloweed_e2e` en loopback. El seed verifica identidad y permisos reales antes
de borrar; CI provisiona el rol de QA sin privilegios administrativos y verifica
la conexion antes de las migraciones. El runbook documenta el nuevo flujo.

Pasan 411/411 pruebas (87 suites), lint, TypeScript, build Webpack aislado y las
verificaciones de YAML/Bash. Las pruebas de seguridad usan datos
y clientes sinteticos y verifican los rechazos de URLs no autorizadas sin
conectarse. La validacion posterior de A02 tambien pasa en PostgreSQL 16.13
desechable: SQL de provisionado del workflow, verificador, migraciones, dos
seeds (42 productos, 84 ofertas y 2 tiendas) y global setup de Playwright aislado.
Ocho configuraciones inseguras reales rechazan verificador/seed sin cambiar
conteos ni huellas de los fixtures, incluido un historial centinela. El rol de
QA no puede crear bases ni roles. La instancia de prueba se elimina al terminar;
la base productiva no se consulto. Evidencia: `scratch/a02-postgres-review/`.
Quedan pendientes CI remoto, E2E en navegador y publicacion. A03/A04 siguen
pendientes; no se modifico su codigo en esta validacion.

La revision adicional del parche A02 por separado usa una copia limpia de
`6181a59` mas siete archivos y su propio `npm ci`. Pasan 317 pruebas (74 suites),
lint, TypeScript y build Webpack aislado sin consultas productivas. La misma
copia pasa de nuevo provisionado, migraciones, seed, ocho rechazos de seguridad
sin alterar fixtures y global setup contra otro PostgreSQL desechable, eliminado
al terminar. El gate `npm audit --omit=dev --audit-level=high` falla por
dependencias del baseline: un paquete critico, tres altos y dos moderados.
Se registra A05 como prioridad alta y bloqueo de CI pendiente de correccion;
no se actualizaron dependencias ni se publico el parche. Evidencia local:
`scratch/a02-ci-package/clean-audit.json`. No acredita explotacion ni estado
de la version desplegada.

La tanda visual del home adapta referencias de 21st para tarjetas y filtros:
imagen, titulo, precio y comparacion tienen una jerarquia mas simple; las etiquetas
de filtros permiten quitar selecciones individuales y limpiar sin perder el orden.
Los controles de orden/precio y tiendas conservan la marca seleccionada. El cambio
de la tarjeta compartida tambien alcanza landings y scroll infinito.

Esta tanda pasa 396/396 pruebas unitarias (85 suites), lint, TypeScript y build
Webpack aislado sin base productiva. Dos casos E2E nuevos estan preparados;
Playwright lista 64 casos, que no se ejecutaron. Hay una vista previa con datos
ficticios en `scratch/visual-home-review/preview.html`, sin que esto acredite QA
visual de la app. Chrome tools sigue rechazando localhost por allowlist/blocklist.
Quedan pendientes navegador de escritorio/movil, teclado y ejecucion E2E.

La continuacion incorpora cobertura de frescura por tienda al healthcheck. Ahora
exige por defecto un 90% de ofertas curadas recientes en cada tienda habilitada,
con ventana de 192 horas. `coverage` informa conteos y porcentajes; una sola oferta
reciente ya no alcanza para declarar fresca una tienda. Las tiendas sin ofertas
curadas se distinguen como `empty`, y los errores de base como cobertura desconocida.

Esta continuacion pasa 388/388 pruebas (84 suites), lint y TypeScript; las 12
pruebas nuevas usan agregados sinteticos y verifican tambien el contrato HTTP.
El build Webpack aislado tambien paso tras reintentar un fallo de permisos al
escribir `.next`. No se verifico SQL contra el motor real ni cobertura productiva.
El nuevo umbral de readiness debe evaluarse operativamente antes de publicar.

La primera tanda de mejoras bajas/medias incorpora reporte contextual desde la
ficha, verificacion ligada al precio minimo disponible y filtros de tiendas
activas en producto, alias, metadatos y relacionados. Se conserva la forma de las
URLs y el detalle con una sola oferta activa. El seguimiento esta en
[MEJORAS_CHECKLIST.md](MEJORAS_CHECKLIST.md).

Esta revision pasa `npm run test` (376/376 pruebas, 82 suites), `npm run lint` y
`npx tsc --noEmit --incremental false --pretty false`. Las 14 pruebas nuevas usan
datos sinteticos; no se consulto la base activa. El build Webpack aislado con
`SKIP_DATABASE_STATIC_PARAMS=1` tambien paso: el primer intento fallo al resolver
Google Fonts y el reintento con acceso de red termino correctamente. Este build
valida compilacion y tipos; no certifica datos ni comportamiento en runtime.

La comprobacion visual sigue pendiente: Chrome tools rechazo las direcciones
publica y local por reglas de allowlist/blocklist. Tampoco se comprobo SQL real,
CI remoto ni produccion en esta tanda. Los resultados operativos que siguen son
el corte historico revisado el 1 de septiembre de 2026, no una confirmacion del
estado publicado actual.

## Fuentes De Verdad

- La SHA efectiva no se mantiene como dato manual en este documento. Para
  comprobarla, usa `git rev-parse HEAD`, `git ls-remote origin refs/heads/main`
  y la SHA reportada por `GET /api/health`; así se distinguen checkout, remoto
  y producción aunque el repositorio avance.
- El estado descrito aquí es un corte de auditoría, no un monitor. La release de
  Canasta inteligente fue validada antes de su publicación; su estado posterior
  debe comprobarse con Git, CI, el host y `/api/health`.
- `estado-catalogo.md` y `category_deep_dive.md` son snapshots históricos. Sus
  cifras no deben usarse como métricas actuales sin regenerar una auditoría
  autorizada contra PostgreSQL.
- Los archivos `.db` bajo `prisma/` son respaldos históricos de solo lectura.
  No se consultan ni se eliminan como parte de un deploy normal.

## Gates Locales

La release candidata local pasa `npm run lint`, `npm test` (324 pruebas), `npx tsc
--noEmit`, `npm run build` con `SKIP_DATABASE_STATIC_PARAMS=1` y `git diff --check`.
El audit de dependencias se intentó, pero el endpoint de seguridad de npm no
respondió en este entorno. Los scripts Bash pasan `bash -n` con Git Bash local
y también quedan cubiertos por el check de sintaxis de CI; WSL devolvió
`E_ACCESSDENIED`, pero no fue necesario para esta comprobación. El verificador funcional de release
también está preparado para exigir las landings públicas y el límite de 50 IDs.

La suite Playwright actual lista 56 pruebas en Chromium, móvil Chromium, Firefox y
WebKit. El 31 de agosto pasó 56/56 contra una PostgreSQL efímera creada en WSL y
expuesta únicamente como `127.0.0.1:55990`; se aplicaron las migraciones y el seed
E2E antes de la corrida. Nunca se usó el `.env` productivo. La Canasta y Mi lista
conservan sus enlaces por fragmento con vista previa antes de reemplazar o mezclar
el estado local.

La candidata local también incorpora páginas SEO dinámicas por categoría y marca,
enlaces internos desde los filtros y entradas condicionadas en el sitemap. Estas
rutas requieren la base viva al solicitarse y no inventan categorías cuando el
catálogo está desconectado.

## CI Y Producción

El workflow publicado usa únicamente runners estándar, no tiene ejecución
programada, limita cada job a 20 minutos y retiene reportes solo en fallos o
ejecuciones manuales para reducir el consumo de GitHub Free. La corrección se
publicó en `23a2f20` después de que CI remoto 33415375037 pasara lint, tests,
TypeScript, build, validación Bash y E2E Chromium/móvil. El push y el deploy se
consideran gates distintos: la SHA efectiva se comprobó también desde el host.

El 31 de agosto se verificaron desde esta estación los puertos `22`, `5435` y `8093`.
En el host, el checkout y `/api/health` coinciden en la release publicada
`23a2f202bddf073c8d0a3f2461cc3d4add85973d`; `soloweed-db` y
`soloweed-soloweed-1` están `running/healthy`. El health público informa
`database=ok`, `catalog=fresh` y `staleStores=[]`. El verificador funcional
encontró 14 landings de categorías y 65 de marcas en el sitemap, HTTP 200 para
`/categorias/papelillos` y `/marcas/raw`, y procesamiento de 50 IDs en
`/api/canasta`.

El deploy creó el backup
`/mnt/ollama_models/backups/soloweed/soloweed-20260831T164819Z.sql.gz`. `gzip -t` y
el checksum SHA-256
`1ae361af850be9c9b52c02eb0dddd41643fc50584833492a2f7792780457dfb7` pasaron.
Además, el backup anterior `soloweed-20260831T152458Z.sql.gz` se conservó.

La publicación correctiva pasó backup, swap, health y
`scripts/ops/verify-release.sh` para su SHA concreta. Después se instalaron y
activaron los timers systemd versionados: backup diario, refresco semanal con
reintento, healthcheck cada 15 minutos y alertas Telegram opcionales.

La implementacion local del MVP de Web Push esta preparada en este checkout:
migracion aditiva, suscripciones anonimas por dispositivo, PWA para iOS/iPadOS,
outbox con reintentos y timer diario a las 09:00 de America/Santiago. Aun no se ha aplicado la
migracion ni publicado esta candidata en el servidor; la activacion productiva
requiere primero backup verificable, `npx prisma migrate deploy`, variables VAPID
y una prueba real en Chrome y en un iPhone instalado como PWA.
Se hizo una comprobacion visual aislada de `/alertas` en Chrome local contra la
instancia candidata, sin activar Push ni consultar la base productiva; la prueba
real de suscripcion y entrega sigue pendiente.

El `.env` ignorado de este checkout apunta al PostgreSQL del servidor casero;
las credenciales permanecen fuera de Git. `prebuild` bloquea URLs externas
heredadas de Railway para evitar consultas accidentales. No se modificó la base
productiva ni se ejecutó una migración sobre ella.

## Regeneración

`npm run ops:reports` audita el peso y los archivos históricos rastreados sin
modificar el árbol. Usa `--strict` solo después de respaldar y aprobar una
limpieza.

`npm run ops:performance` mide tres muestras de la portada, sitemap y health sin
escribir datos. `--strict` aplica los objetivos de 300 KB/800 ms y está pensado
para CI o una revisión posterior al despliegue; una medición pública aislada no
debe confundirse con un benchmark sostenido.

Para actualizar métricas, usa `npm run catalog:audit:export` y conserva el
resultado en el volumen `catalog-audit-data`. La restauración debe probarse con
`scripts/ops/restore-postgres-test.sh`; nunca se ejecuta una migración o una
curación productiva como parte de esta documentación.

## Medición Pública Reciente

El 31 de agosto, después del deploy correctivo, la ruta pública respondió HTTP 200
para `/`, `/api/health`, `/sitemap.xml`, `/categorias/papelillos` y `/marcas/raw`.
`npm run ops:performance -- --strict` pasó sus tres muestras por ruta: portada
265.750 bytes/p50 241 ms, sitemap 176.448 bytes/p50 305 ms y health 219 bytes/p50
241 ms. Es una medición puntual desde esta estación, no monitoreo sostenido.
