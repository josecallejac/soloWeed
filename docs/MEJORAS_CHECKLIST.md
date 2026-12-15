# Checklist de mejoras de SoloWeed

Actualizado el 20 de noviembre de 2026. Alcance: checkout local (Seguimiento dev picomatch: bloqueo externo sin parche disponible; parche de seguridad Next.js 16.4.6 y QA funcional local verificada por Codex; candidata con seguimiento de auditoría dev pendiente).

> [!NOTE]
> **Contexto de Orquestacion (11 de noviembre de 2026)**: La referencia historica del 2 de noviembre en la que el usuario autorizo a Codex a implementar directamente fue una excepcion temporal acotada a esa sesion previa y **NO es la regla operativa actual**. Conforme a [AGENTS.md](../AGENTS.md) y [docs/ORQUESTACION.md](ORQUESTACION.md), la regla permanente y vigente es: **Codex orquesta y revisa independientemente; Gemini 3.8 Flash High implementa el codigo y pruebas**. Se conserva el texto historico fechado.

## Prioridades bajas y medias

| ID | Prioridad | Mejora | Estado |
| --- | --- | --- | --- |
| BM01 | Baja | Reportar errores desde la ficha, con producto, variante y ofertas precargados | Implementado y probado localmente. QA visual pendiente. |
| BM02 | Media | Usar tiendas activas en ficha, alias, metadatos y relacionados | Implementado; consultas y comportamiento cubiertos con Prisma sintetico. SQL real y navegador pendientes. |
| BM03 | Media | Informar la vigencia del precio anunciado | Ficha y cobertura del healthcheck implementadas y verificadas localmente. SQL real, QA visual de la ficha y estado productivo pendientes. |
| BM04 | Baja | Actualizar estado y ordenar artefactos | Estado local y este checklist actualizados. Limpieza de artefactos versionados pendiente; se conserva el trabajo previo. |
| BM05 | Media | Ejecutar reintentos Push con la frecuencia correcta y distinguir fallos parciales | Implementado y verificado localmente con dobles y motor desacoplado. Timers productivos y despliegue pendientes de autorizacion. |
| BM06 | Media | Probar la version compilada e incorporar integracion PostgreSQL a CI | Workflow con PostgreSQL efimero, guardas de seguridad y suites opt-in (curacion, catalog SQL, price-history) configurado y validado localmente; ejecucion en CI remoto para cambios locales no ejecutada, pendiente de publicacion. |
| BM07 | Media | Reducir carga y filtrado en memoria del catalogo | Implementado y verificado localmente (pushdown SQL y alias; 8/8 pruebas SQL en PostgreSQL de QA aprobadas). |
| BM08 | Media | Centralizar reglas de matching y marcas | Pendiente. |
| BM09 | Media | Ampliar el historial a ventanas utiles de 30/90 dias | Implementado y validado localmente: 466 unitarias/SQL, graficos SVG 30/90 y suite E2E en 4 navegadores (Chromium, Mobile, Firefox, WebKit) aprobada tras autorizacion de R4 test-only ("Si, corregir solo ese test"). |
| BM10 | Media | Renovar tarjetas y filtros del home con referencias de 21st | Implementacion validada con capturas de pantalla automatizadas y E2E en 4 navegadores; revision manual interactiva en navegador Chrome no realizada por politicas de conector/localhost. |
| BM11 | Media | Migrar la cadena de lint que conserva minimatch 3 y ESLint 9 fuera de soporte | Bloqueo externo documentado con matiz de runtime. Al 18 de noviembre de 2026, 14 paquetes dev afectados por 1 único advisory ReDoS en picomatch <=4.0.7 (GHSA-fc5q-39xc-vjpf), sin parche publicado upstream (latest registry 4.0.7, PR 194 de discusión abierto) ni upgrade compatible en consumidores. Trazas .next contienen 2 entradas de copia compilada interna next/dist/compiled/picomatch (sin versión declarada; probe local sintético positivo ante ReDoS, control <1ms; reachability en remote-patterns acotada a hosts de config sin vector malicioso demostrado). Producción local declara 0 avisos en metadata del árbol de DEPENDENCIAS de producción LOCAL (no seguridad global del sitio desplegado), pero npm audit no analiza código embebido; gate CI total bloqueado (exit 1). Remediación en dos vías: vía A (paquetes dev) mediante override tras release oficial parcheada de picomatch con GHSA actualizado y compatibilidad major 2/4; vía B (copia embebida) no modificable por override, dependiente de release oficial de Next.js con vendor corregido. Detalle en docs/QA_PICOMATCH_20261118.md. Histórico del 2 de noviembre: 15 moderados minimatch y 7 altos resueltos previamente. |
| BM12 | Media | Consolidación SEO de fichas, fallback propio 1200x630 y línea base de rendimiento | Implementado y funcionalmente verificado en QA local por Codex (582 unit, 140 E2E, HTTP/móvil baselines). Parche Next.js 16.4.6 implementado y verificado en QA local (0 vulns prod); CI bloqueado localmente por BM11 picomatch dev. |
| BM13 | Media | Implementación de mejoras SEO on-page y estructuradas con skill seo | Implementado y aprobado en QA local tras R4 extra autorizada (H1 visible en Home, catalog-seo.ts para títulos/descripciones honestos y sin SoloWeed duplicado, BreadcrumbList JSON-LD y UI en fichas y landings, guías SSR sin duplicación en p2, Organization publisher con icon-512, robots max-image-preview: large, scope-preservation en catalog.spec, corrección test-only de localizador accesible en catalog-seo.spec). QA independiente Codex 20-Nov: focused WebKit 10/10 PASS, E2E full 160/160 PASS en 4 navegadores, lint/tsc exit 0, HTTP 8/8 PASS, visual 8/8 PASS, unitarias 595/595 y build Webpack de R3 reutilizados por hashes idénticos de app. Estado: local-qa-approved-r4. |

## Evidencia de Mejoras SEO con Skill (20 de noviembre de 2026 — Cierre R4 Aprobado)

- [x] Encabezado H1 semántico visible en Home: `Compara precios de parafernalia en Chile` en la sección Hero antes del buscador, y subtítulo descriptivo honesto ("...según los últimos registros de cada tienda").
- [x] Helper puro `src/lib/catalog-seo.ts` delegando política robots/canonicals desde `getCatalogRobotsAndCanonical`, con títulos honestos, descripción sin superlativos, y prevención de duplicación de `SoloWeed` por la plantilla del layout.
- [x] Directivas OpenGraph y Twitter en todas las landings principales con fallback `/og-default.png` (1200x630) y URLs coincidentes con la paginación.
- [x] Componente reutilizable `SeoBreadcrumbs` y marcado Schema.org `BreadcrumbList` 1:1 en landings y fichas de producto (usando `canonicalPath` seguro sin inventar taxonomías).
- [x] Contenido visible SSR `CatalogSeoContent` en primera página de categorías y marcas con criterios clave y enlaces a categorías de productos mostrados; supresión automática en `page > 1` contra contenido duplicado.
- [x] Entidad `Organization` publisher en `buildHomeJsonLd` con logo vectorial `/icon-512.svg` e identidad canónica sin datos de contacto inventados.
- [x] Directivas `robots` globales con `max-image-preview: large` en layout raíz y helper público de metadatos.
- [x] Pruebas unitarias en `tests/catalog-seo.test.ts` (13/13 PASS) y suite unitaria completa (595/595 PASS en 126 suites, exit 0; evidencia R3 verificada por hashes de código idénticos).
- [x] Compilación Webpack Next.js 16.4.6 y TypeScript `noEmit` (exit 0).
- [x] Linter ESLint 9 (exit 0, 0 errores, 2 warnings preexistentes en tests de rendimiento).
- [x] Inspección HTTP Googlebot (8/8 PASS) y visual browser (8/8 vistas PASS sin desborde ni errores runtime).
- [x] Scope-preservation cleanup: prefijo de tests de `catalog.spec.ts` restaurado byte por byte desde el baseline previo; selección semántica de un único `@type: Product` JSON-LD en `catalog.spec.ts` y `structured-data.spec.ts`.
- [x] Suite E2E Playwright completa: 160/160 PASS en 4 navegadores (Chromium, Mobile Chromium, Firefox, WebKit, 4.4m, 0 retries) y 10/10 focused WebKit tras corrección test-only en `tests/e2e/catalog-seo.spec.ts` (selección unívoca por rol 'navigation' accesible con nombre 'Migas de pan', autowait toHaveCount(1) y toBeVisible()). Antecedente R3 (159/160) superado en R4 extra autorizada por el usuario. Cero cambios en código de aplicación o helpers.

## Evidencia de la tanda SEO Release y Rendimiento (18 de noviembre de 2026 — Histórico Previo al Parche)

- [x] Constructor puro de metadatos en `src/lib/product-metadata.ts` delegando desde `generateMetadata` en `src/app/productos/[...slug]/page.tsx`. Conserva queries, reglas de tiendas activas y canonicals `/productos/<brandKey>/<modelSlug>`.
- [x] Tarjeta Twitter `summary_large_image` y OpenGraph específicos por producto con títulos, descripciones y canonical URL.
- [x] Fallback de imagen propio 1200x630: vector `public/og-default.svg` y rasterizado PNG `public/og-default.png` con Sharp YA instalado. Layout raíz actualizado con fallback sin alterar iconos existentes.
- [x] Redacción honesta de stock: se sustituye "stock actualizado" por "disponibilidad referencial según último registro".
- [x] Validación estricta de URLs de imagen: rechazo de control chars RAW antes de trim, backslash, protocol-relative, userinfo y esquemas anómalos.
- [x] Rendimiento HTTP ampliado: validación pre-flight pura (`parsePublicPerformanceConfig`), lista blanca de rutas de solo lectura, `redirect: "error"`, `scripts/ops/check-public-performance.mjs` y reporte JSON con p50/p95 (5/6 targets dentro de presupuesto, health 503 esperado por seed histórico).
- [x] Línea base móvil de laboratorio: validación pre-flight pura (`parseBrowserPerformanceConfig`), guardas de red que abortan `/ir`, `/interno`, `/precios`, `/api`, emulación Pixel 7 con `PerformanceObserver` LCP, ventana de 1500 ms tras `fonts.ready`. Métricas de laboratorio sintético (INP y CLS null).
- [x] Verificación independiente por Codex: 582/582 pruebas unitarias PASS (122 suites), lint exit 0 (2 warnings por imports no usados), TypeScript exit 0, build Webpack exit 0 tras reintento normal (recordatorio Next.js superado sin bypass).
- [x] Suite E2E completa en QA por Codex: 140/140 PASS en 4 navegadores (4.3 min; 128 previos + 12 nuevos), contexto con `baseURL`, URLs absolutas exactas y assets PNG/IHDR validados. PostgreSQL de QA detenido; catálogo 42/84/2 intacto.
- [ ] CI remoto, migración `AuthRateLimit` viva y publicación en producción pendientes de autorización.
- [x] Seguimiento de seguridad: actualización acotada de `next` y `eslint-config-next` a 16.4.6 implementada y verificada independientemente por Codex en QA local (582 unit, 140 E2E, Webpack build exit 0, audit producción exit 0 con 0 vulnerabilidades; GHSA-mfr8-8qww-v76h y GHSA-vc7v-qv4w-wrv8 resueltos). Auditoría completa informa 14 altos dev en picomatch GHSA-fc5q-39xc-vjpf bloqueando el gate de CI. Detalle en [docs/QA_NEXT_SECURITY_20261118.md](QA_NEXT_SECURITY_20261118.md).

## Prioridad alta: revision del codigo actual

El usuario autorizo la implementacion directa de A01/A02 y pidio continuar con las siguientes prioridades altas. Esta continuacion implementa A03/A04/A05 localmente, preservando el resto del checkout. Esto no modifica permanentemente los roles de AGENTS.md ni acredita explotacion previa o correccion publicada en produccion.

- [x] A01 (local): componente y serializador comun para JSON-LD de home, landings de categoria/marca y ficha. Escapa los caracteres de HTML y separadores Unicode sin cambiar el contenido al parsear JSON; payloads adversariales no crean elementos fuera del script.
- [x] A02 (local y PostgreSQL QA): guarda comun de URL para seed y Playwright; base y usuario exclusivos `soloweed_e2e`, sin redireccion por parametros. Seed/global setup verifican identidad y permisos reales antes del trabajo de fixtures/pruebas. CI provisiona un rol no administrador y verifica antes de migrar. Rechazos de URLs no autorizadas comprobados antes de crear clientes; permisos, migraciones y seed comprobados tambien en PostgreSQL desechable.
- [x] A03 (local y PostgreSQL QA): persistencia de curacion en transaccion Serializable, con bloqueos y relectura de identidad/ofertas. Nunca mueve ofertas ya vinculadas y el update final exige `productId=null`; un conteo inesperado revierte la transaccion. Productos de cuatro o mas tiendas conservan todos sus campos y ofertas previas. Solo se admite una oferta por tienda nueva con GTIN valido, titulo normalizado exacto y marca/modelo/categoria coincidentes con una oferta existente. Las colisiones y coincidencias ambiguas se omiten. Reintentos acotados para conflictos ORM y SQL reales; cuatro pruebas PostgreSQL pasan, incluida concurrencia con bloqueo verificado.
- [x] A04 (local): `getCurrentUser` no borra filas ni cookies al leer una sesion inexistente o vencida. La revocacion sigue en la Server Action de logout; login reemplaza la cookie desde su propia accion. Ocho pruebas cubren lectura sin token, token desconocido, vencido y valido, redireccion de acceso, regreso al login y limpieza desde logout, con dobles de Prisma y cookies. HTTP/navegador real pendientes.
- [x] A05 (local): dependencias y lockfile actualizados conservando cambios previos: Next/eslint-config-next 16.4.4, sharp 0.35.5, undici 6.29.1, source-map-js 1.2.2 y actualizacion transitiva de baseline-browser-mapping. La continuacion corrige tambien los siete altos de desarrollo; ambos gates de auditoria con umbral alto pasan, produccion informa cero y el arbol completo conserva 15 moderados (BM11). No se declara limpio todo el arbol ni se verifica la version desplegada.

Pendientes operacionales: CI remoto, pruebas HTTP/navegador y publicacion; tambien revisar por separado los avisos de desarrollo. Las correcciones de codigo no autorizan curacion, scraping, limpieza de sesiones o migraciones sobre la base productiva.

### Cierre de avisos altos de desarrollo y paquete aislado para CI

- Parches aplicados: adm-zip 0.6.1, js-yaml 4.3.2, brace-expansion 1.1.21/5.0.12, browserslist 4.29.5, zod 4.6.7 y ESLint 9.39.5 dentro de su rama existente. Solo consumidores modernos de minimatch 10 pasan a 11.0.1 via override. Los consumidores de la API callable 3 conservan esa rama; no se fuerza una API incompatible sobre plugins de React/imports/accesibilidad.
- Auditoria total: cero criticos/altos, 15 moderados derivados del aviso GHSA-g3hv-75wg-m249 de minimatch. Auditoria de produccion: cero vulnerabilidades. No se ocultan los avisos; la migracion de lint queda como BM11. npm tambien informa fin de soporte de ESLint 9.
- Checkout completo: 431/431 pruebas unitarias, lint y build Webpack con una URL QA inalcanzable y static params omitidos. Trabajo previo ajeno conservado por hashes; no se hicieron cambios adicionales de app o curacion en esta tanda.
- Paquete de seguridad de 23 archivos sobre `6181a59`, aislado de otros cambios locales: A01-A05, parches de herramientas, workflow y runbook. Verificado desde instalacion limpia en Node 22.23.4/npm 10.9.9/Linux: `npm ci`, ambos gates de auditoria, rol/base QA, migraciones y seed, lint, 342/342 pruebas unitarias (78 suites), cuatro pruebas PostgreSQL, TypeScript y build Webpack. Despues de integrar, el seed conserva 42 productos, 84 ofertas y 2 tiendas. Sin `.env` ni acceso a PostgreSQL productivo.
- Los modulos y el build de la comprobacion Linux usaron volumenes nativos efimeros; el primer intento sobre la carpeta compartida Windows se detuvo por lentitud y sus logs se conservaron. Contenedores y volumenes efimeros eliminados tras finalizar; los demas contenedores se preservaron.
- Playwright inicia ahora `npm run start`; CI compila antes de los navegadores y aplica auditoria tambien a desarrollo. El paquete aislado enumera 56 casos E2E; el checkout completo conserva los casos adicionales de UI. Enumerar no prueba navegacion. Chrome MCP volvio a bloquear `http://localhost:3000` por allowlist/blocklist y no se uso otra herramienta para eludirlo.
- Evidencia: `scratch/final-qa-review/`. Parche concreto revisable: `security-and-qa.patch` y `manifest.json`. CI remoto y E2E real requieren publicar el paquete; no se hizo commit, push, PR, merge ni deploy.

### Evidencia de la continuacion A03/A04/A05

- 431/431 pruebas unitarias (90 suites), incluyendo 20 nuevas de curacion y sesiones. El comando de integracion rechaza una URL no QA antes de construir Prisma; su prueba elimina el contexto IPC del runner padre para ejecutar realmente un runner hijo independiente.
- Cuatro pruebas reales PostgreSQL 16 con fixtures exclusivos de QA: crecimiento 4->5->6 sin modificar producto/ofertas previas, colisiones y packs ambiguos, dos propuestas simultaneas de la misma tienda, y asignacion concurrente tras esperar un bloqueo real. Los fixtures se limpian y se verifica `0|0|0` en Product/Offer/Store antes de eliminar el contenedor. La primera ejecucion detecto SQLSTATE 40001 envuelto como P2010; la correccion reintenta solo 40001/40P01 y los conflictos ORM previstos.
- Integracion incorporada al workflow con `CURATION_DB_TEST=1`, la base/rol QA de A02 y las mismas guardas. El runner unitario la excluye por defecto. Workflow parseado y diff check aprobados; no se ejecuto CI remoto.
- Lint, TypeScript y build Webpack con dependencias actualizadas aprobados. Build con static params omitidos y URL QA inalcanzable: no certifica datos ni runtime productivo. Auditoria de produccion aprobada; auditoria total de desarrollo pendiente de correccion.
- Evidencia local: `scratch/high-priority-review/`. No se ejecutaron scraping ni el script principal de curacion contra datos vivos; las integraciones solo invocan la persistencia extraida con fixtures. Sin commit, push, PR ni deploy. El parche historico de siete archivos de A02 no incluye estas correcciones posteriores.

### Evidencia A01/A02

- Suite completa: 411/411 pruebas unitarias, 87 suites, incluyendo 15 nuevas. Incluye la salida de la ficha con nombre malicioso, escape de datos de landings y preservacion exacta del JSON/URLs.
- Los comandos reales del seed, verificador y Playwright rechazan una URL de produccion de prueba antes de conectarse; el password ficticio no aparece en los errores. Los dobles de conexion verifican que ningun trabajo de fixtures arranque ante permisos/identidad invalidos y que se cierre el cliente ante fallos.
- Lint y TypeScript sin errores; build Webpack aislado con `SKIP_DATABASE_STATIC_PARAMS=1` y URL de QA inalcanzable aprobado. YAML del workflow parseado, sintaxis Bash de su bootstrap y diff check validados. El build no acredita integridad de datos ni runtime productivo.
- Playwright enumera 64 casos sin abrir servidores ni conexiones. Enumerar no equivale a ejecutar E2E.
- [x] Validacion adicional en PostgreSQL 16.13 desechable: SQL de provisionado extraido del workflow actual, verificador antes de migrar, todas las migraciones y seed correctos con el rol restringido. Dos cargas consecutivas dejan 42 productos, 84 ofertas y 2 tiendas; el global setup real de Playwright tambien pasa, invocado aisladamente sin iniciar navegador ni servidor Next.js.
- [x] Ocho configuraciones inseguras reales (superusuario, CREATEDB, CREATEROLE, replicacion, BYPASSRLS, membresia, propietario y esquema incorrectos) rechazan tanto el verificador como el seed. Conteos y huellas de Product, Offer, Store, PriceHistory, OutboundClick y MatchDecision permanecen iguales en cada rechazo, incluyendo un historial centinela. El rol restaurado tampoco puede crear bases ni roles.
- Evidencia local adicional: `scratch/a02-postgres-review/result.json`, `denied-ddl.json` y `logs/`; el contenedor QA se elimina al terminar. No se consulto ni modifico PostgreSQL productivo; tampoco se ejecutaron scraping ni curacion.
- Pendientes: CI remoto y publicacion del cambio. La corrida local valida PostgreSQL y el bootstrap del workflow, pero no equivale a ejecutar GitHub Actions ni la suite E2E en navegador. El bloqueo de dependencias de produccion del parche inicial se corrige posteriormente en A05, como se documenta arriba.

### Revision del parche A02 por separado

- Copia de los archivos versionados de `6181a59c7b2ab8b0ddcab924b66ba0316ac44fe6`, sin `.env`, con solo siete archivos del parche A02 y dependencias instaladas mediante su propio `npm ci`. La linea de CI de notificaciones Push queda excluida del parche. Contenido contrastado con su manifiesto; aplica limpiamente al baseline.
- Pasan 317/317 pruebas (74 suites), lint, TypeScript y build Webpack aislado en esta copia. El build usa `SKIP_DATABASE_STATIC_PARAMS=1` y una URL QA inalcanzable: comprueba compilacion, no datos productivos. Las 411 pruebas del checkout principal incluyen otras mejoras y no representan el parche aislado.
- PostgreSQL 16 desechable se vuelve a validar desde esta copia: provisionado del workflow, migraciones, seed dos veces, ocho configuraciones inseguras rechazadas sin cambiar las huellas de los fixtures, restauracion de permisos y global setup aislado. Resultado: `scratch/a02-ci-package/validation/result.json`; contenedor eliminado al terminar, con los demas contenedores conservados.
- El gate exacto de auditoria de CI falla con seis paquetes de produccion afectados (uno critico, tres altos y dos moderados). Evidencia local: `scratch/a02-ci-package/clean-audit.json`.
- No se hicieron commit, push, PR ni ejecucion remota de CI durante esta revision. Evidencia adicional en `scratch/a02-ci-package/`.

## Evidencia de reintentos Push y despacho desacoplado (BM05)

- [x] Separacion de despacho/reintentos del refresco diario mediante flag `--deliver-only` en CLI y API programatica con dependencias inyectables. No invoca `runPriceRefresh` ni observa/rearma alertas en ese modo.
- [x] Timer de reintentos frecuentes desacoplado (`soloweed-price-alerts-retry.timer`, cada minuto `OnCalendar=*:*`) con servicio dedicado (`soloweed-price-alerts-retry.service`) y lock propio (`PRICE_ALERT_DISPATCH_LOCK_FILE`), evitando contencion con el lock de scraping semanal y sin comprobaciones costosas de backup en cada tick.
- [x] Claim atomico protegido contra carreras entre runners concurrentes: la clausula `where` exige snapshot exacto (`attempts = candidate.attempts`, `nextAttemptAt <= now` y alertas/suscripciones habilitadas). Un runner concurrente con snapshot desactualizado no incrementa ni envia duplicados.
- [x] Despacho granular de entregas no agrupadas ($\le 3$): un fallo transitorio (503/429/timeout) en una entrega no cancela las entregas restantes de la misma suscripcion. Si cualquier entrega tiene exito, se registra `lastSuccessAt` en la suscripcion.
- [x] Lotes agrupados ($\ge 4$) con soporte de intentos mixtos: ante fallo del lote, cada entrega se clasifica y actualiza por su numero real de intentos (intento 3 pasa a `failed`, intentos 1 y 2 a `pending` con sus respectivos backoffs).
- [x] Limite estricto de 3 intentos totales y backoff progresivo: 1º intento reintenta a 5 min, 2º intento a 30 min, y el 3º fallo transiciona a `status: "failed"` definitivamente (el retardo de 6h no se alcanza operativamente).
- [x] Proteccion contra fuga de secretos en `lastError`: nunca se persiste el mensaje crudo de error push (que puede contener tokens o URLs con firmas); se almacena exclusivamente el codigo HTTP numerico o el mensaje generico seguro `"error de entrega"`.
- [x] Endpoints caducados (HTTP 404/410) eliminan exclusivamente la suscripcion afectada y marcan como fallidas sus entregas asociadas, sin alterar otras suscripciones activas.
- [x] Comprobacion de configuracion VAPID/cifrado previa al reclamo: ante configuracion ausente con entregas pendientes, se reporta estado `failed` (tanto en modo normal como en deliver-only) sin reclamar entregas ni consumir intentos.
- [x] Preservacion de outbox ante caidas de scraping: si el refresco de tiendas falla, el runner no aborta el despacho y procesa las entregas pendientes de la outbox, reportando estado `degraded`.
- [x] Codigo de salida distinguible: 0 para `ok`, 2 para `degraded` y 1 para `failed`. El wrapper bash no reporta `ok` en Telegram ante estados degradados.
- [x] 10/10 pruebas sinteticas con dobles en memoria en `tests/price-alerts-delivery.test.ts` (sin `any`, tipos TypeScript estrictos de Prisma), cubriendo 201+503 simultaneo, reintento tras 503, limite de 3 intentos, 404/410, proteccion de claim obsoleto ante concurrencia, lote $\ge 4$ mixto, modo `--deliver-only`, fallo de refresh, configuracion ausente sin consumo de intentos y fallo en modo normal ante configuracion ausente.
- [x] 8/8 pruebas de contrato en `tests/deploy-contract.test.ts` validadas.
- [x] Verificacion de tipos TypeScript (`npx tsc`) y linter (`npx eslint`) limpios en archivos propios.
- [ ] Despliegue en servidor, activacion de timers de systemd reales y pruebas E2E con endpoint push real pendientes de autorizacion y release.

## Evidencia de la primera tanda

- [x] Reporte contextual con enlace de correo usando el contacto existente. Incluye URL, variante, ofertas mostradas y espacio para explicar el error. El usuario revisa y envia desde su cliente de correo.
- [x] Referencia de UI inspeccionada mediante MCP 21st: [Feedback Widget](https://21st.dev/@starc007/components/feedback-widget). Adaptacion nativa con `details`/`summary`, en el flujo de la ficha y sin dependencias adicionales.
- [x] Fecha de verificacion ligada al minimo disponible de la seleccion actual; una oferta mas cara reciente no rejuvenece un minimo antiguo. Sin stock o fecha elegible, no se anuncia verificacion.
- [x] Filtros de tiendas activas para producto canonico, alias y relacionados, preservando URLs y el comparador con una sola oferta activa.
- [x] Suite completa: `npm run test`, 376/376 pruebas y 82 suites. Incluye 14 pruebas nuevas; no conecta a PostgreSQL productivo.
- [x] `npm run lint`, sin errores.
- [x] `npx tsc --noEmit --incremental false --pretty false`, sin errores.
- [x] Build Webpack aislado con `SKIP_DATABASE_STATIC_PARAMS=1`, sin consultar PostgreSQL productivo. La primera ejecucion fallo por DNS de Google Fonts; el reintento con acceso de red compilo correctamente.
- [ ] QA visual de escritorio/movil, temas y teclado: Chrome tools rechazo por allowlist/blocklist tanto `https://soloweed.store` como `http://localhost:3000`. No se sustituyo esta evidencia por pruebas unitarias.

Los tests de pagina usan dobles de Prisma e inspeccionan las consultas reales emitidas y el arbol de componentes. Cubren producto canonico y alias, variante seleccionada, precio antiguo, una sola oferta activa y ausencia de ofertas activas. No equivalen a ejecutar SQL contra PostgreSQL.

La base para los comandos de validacion se sustituyo temporalmente por una URL de QA inalcanzable. Se conservaron los valores de entorno previos. No se ejecutaron scraping, curacion, migraciones, notificaciones, commit, push ni deploy.

Las mejoras de prioridad alta de la auditoria siguen pendientes y no forman parte de esta tanda.

## Evidencia del healthcheck de cobertura

- [x] Una agregacion SQL de ofertas curadas por tienda habilitada; no carga las ofertas completas ni consulta una vez por tienda.
- [x] `coverage` publica conteos y porcentajes por tienda y globales. La fecha mas reciente ya no acredita por si sola que el catalogo este fresco.
- [x] Cada tienda exige `CATALOG_MIN_FRESH_PERCENT` (90 por defecto), dentro de `CATALOG_FRESHNESS_HOURS` (192 por defecto). La comparacion usa conteos sin redondear.
- [x] Tiendas habilitadas sin ofertas curadas se distinguen como `empty` y hacen fallar readiness; sin catalogo curado, el estado global es `empty`. La base caida informa cobertura desconocida (`null`).
- [x] Suite completa: 388/388 pruebas, 84 suites; incluye 12 pruebas nuevas de cobertura, contrato de consultas y HTTP 200/503, con datos sinteticos.
- [x] Lint y TypeScript sin errores. Cambios previos de la ficha, scraper, esquema, constantes de frescura y dependencias conservados por hashes.
- [x] Build Webpack aislado con `SKIP_DATABASE_STATIC_PARAMS=1` y URL de QA inalcanzable. Tras un primer fallo de permisos en `.next`, el reintento termino correctamente. Valida compilacion y tipos, no datos ni runtime productivo.
- [ ] Validacion SQL con PostgreSQL real y medicion operativa de la cobertura antes de publicar. No se consulto la base activa.

El runbook y las plantillas explican el criterio mas estricto de readiness, que tambien afecta al gate de deploy cuando se publique. No se modifico el entorno del servidor, no se activaron timers ni se publico codigo.

## Tanda visual: tarjetas y filtros

- [x] Referencia de tarjetas inspeccionada mediante MCP 21st: [Product Listing Card](https://21st.dev/@shadcnstore/components/product-card-1). Referencia de filtros consultada: [Filter Toolbar](https://21st.dev/@kuratlielia/components/filter-toolbar).
- [x] Tarjetas verticales con area de imagen propia, titulo enlazado, precio destacado y una accion principal de comparacion. Se simplifican mayusculas, insignias de tiendas, sombras y movimientos al pasar el puntero; se conservan precios, ahorro, stock, cobertura, favoritos y canasta.
- [x] Etiquetas para quitar busqueda, categoria, marca, cada precio y cada tienda individualmente. `Limpiar filtros` conserva el orden; los cambios vuelven a la primera pagina y preservan los demas filtros.
- [x] Ordenar, cambiar precios o seleccionar tiendas conserva ahora la marca. Los campos de precio se sincronizan con la URL al quitar una etiqueta. Se agregan etiquetas explicitas para los controles, estados de foco y tamanos de control previstos para tacto.
- [x] 396/396 pruebas unitarias (85 suites), lint, TypeScript, build Webpack aislado y diff check. Ocho pruebas nuevas cubren navegacion, codificacion de valores, limpieza individual y preservacion de filtros; la prueba anterior de tarjeta ahora verifica su enlace y precio en vez de fijar clases CSS.
- [x] Dos casos E2E nuevos preparados para quitar/limpiar filtros y conservar marca al ordenar. Playwright descubre 64 casos en total; listar casos no equivale a ejecutarlos.
- [x] Vista previa local generada en `scratch/visual-home-review/preview.html`, a partir de los componentes y CSS compilados, con datos e imagenes ficticios y sin scripts externos. Solo el cambio de tema es interactivo; enlaces y acciones del catalogo estan desactivados en ese archivo.
- [ ] Aceptacion visual de escritorio/movil, teclado y E2E. Chrome tools volvio a rechazar `http://localhost:3000` por allowlist/blocklist. No se abrio la app con otro mecanismo para eludir esa restriccion.

La tarjeta compartida tambien se usa en paginas de categoria/marca y scroll infinito; recibe el mismo cambio de presentacion. Los hashes confirman que no se modificaron catalog-data, scroll infinito, ficha de producto, healthcheck, scraper, esquema ni dependencias en esta tanda. No se consulto la base activa ni se publico el cambio.
