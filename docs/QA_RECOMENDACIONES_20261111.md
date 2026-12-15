# Informe Maestro de QA y Estado de Cierre (11 de noviembre de 2026)

- **Fecha**: 11 de noviembre de 2026
- **Estado Global de Cierre**: **QA LOCAL APROBADO (84/84 E2E EN 4 NAVEGADORES)**
- **Ejecutor**: Gemini 3.8 Flash High | **Orquestador / Revisor**: Codex
- **Cwd**: `E:/soloWeed`

---

## 0. Resumen Ejecutivo y Metricas Consolidadas (Cierre Local Final)

- **Pruebas Unitarias**: **466/466 pasadas** en 94 suites (0 fallidas, 0 omitidas; `test-final.log`).
- **Linter y Tipos**: ESLint exit 0 (`lint-final.log`, `auth-stream-independent-lint.log`), TypeScript `tsc --noEmit` exit 0 (`typecheck-final.log`).
- **Build de Produccion**: Webpack exit 0 con `SKIP_DATABASE_STATIC_PARAMS=1` en entorno QA explicito (`build-final.log`; no valida integridad en produccion).
- **Integracion PostgreSQL Efimero**:
  - Persistencia de curacion: **4/4 pasadas** (`curation-integration.log`).
  - Consultas SQL catalogo (BM07): **8/8 pasadas** (`catalog-r2-postgres-review.log`).
  - Script historial PostgreSQL (BM09): **PASS** con desempate determinista en IDs empatados (`history-postgres-final.log`).
- **Pruebas E2E (Corrida Completa Unificada)**:
  - Resultado final de suite integral: **84/84 pasadas** en Chromium, Mobile Chromium, Firefox y WebKit (`e2e-closure.log`, duracion 3.1m, reporte `playwright-closure/index.html`).
  - Sin sumas algebraicas de corridas previas: el resultado proviene de la ejecucion unificada completa de la suite.
- **Resolucion de R4 Test-Only y Desbloqueo**:
  - **Autorizacion expresa del usuario**: Tras alcanzar el limite de R3, el usuario autorizo una ronda correctiva excepcional: *"Si, corregir solo ese test"*.
  - **Historial E2E (`price-history.spec.ts`)**: Se sustituyo el supuesto de foco por click por navegacion nativa de teclado (`page.keyboard.press("Tab")` / `Shift+Tab`) con asserts estrictos de `:focus`. Historial paso 4/4 navegadores (incluido WebKit).
  - **Ajustes test-only de streaming**: Se corrigieron selectores en auth y en el selector `Ordenar por` (`catalog.spec.ts:23`) para descartar copias ocultas originadas por el streaming SSR de Next.js, sin ningun cambio en el codigo de la aplicacion.
- **Estado de Bloqueos**: **0 fallos pendientes** (`remainingKnownFailure: null`).
- **Alcance Operativo**: Cierre de QA local verificado; no constituye aprobacion de produccion, CI remoto ni despliegue en servidor.

---

## 1. Diagnostico de Fallos Iniciales de E2E (Historico QA-R1)

A partir del log de ejecución inicial en `scratch/recommendations-20261111/e2e-initial.log`, se identificaron dos fallos específicos en las pruebas E2E y fixtures:

### Fallo 1: `tests/e2e/catalog.spec.ts:141` — `getByText('Con precio', { exact: true })`
- **Error observado**:
  ```
  Error: expect(locator).toBeVisible() failed
  Locator: getByText('Con precio', { exact: true })
  Expected: visible
  Timeout: 5000ms
  ```
- **Causa raíz**:
  El texto `"Con precio"` era una etiqueta visual heredada que en `src/app/productos/[...slug]/page.tsx` está envuelta condicionalmente bajo `if (isDev)`. En el entorno de pruebas compilado (`NODE_ENV === "production"`), ese bloque no se renderiza; en su lugar, se renderizan `"Disponibilidad"`, `"Verificación del precio"` y la sección comparadora `"Visual de precios por tienda"`.
- **Solución aplicada**:
  En `tests/e2e/catalog.spec.ts`, se reemplazó la aserción obsoleta de `"Con precio"` por comprobaciones directas, precisas y no ambiguas del comparador:
  - Verificación del encabezado principal de la matriz comparadora: `getByRole("heading", { name: "Visual de precios por tienda" })`.
  - Verificación de la tarjeta de oferta activa: selector `locator("article").filter({ hasText: "Precio detectado" }).first()`.
  - Verificación de la etiqueta `"Precio detectado"` y del precio formateado en pesos (`/\$\s*[\d.]+/`).
  - Conservación de la verificación del link de salida de rastreo (`IR A TIENDA`, `/ir/\d+`) y de las secciones de cobertura y productos relacionados.

### Fallo 2: `tests/e2e/catalog.spec.ts:155` — Selector de variante "Purple"
- **Error observado**:
  ```
  Test timeout of 60000ms exceeded.
  Error: locator.click: Test timeout of 60000ms exceeded.
  Call log:
    - waiting for getByRole('button', { name: 'Purple', exact: true })
  ```
- **Causa raíz**:
  En `scripts/seed-e2e.ts`, las ofertas del producto destacado (`RAW Classic King Size Slim`) se creaban con `"Pink"` y `"Purple"` únicamente en el título (`RAW Classic King Size Slim Pink` / `Purple`), pero sus URLs eran `${store.baseUrl}/fixture-0-0` y `${store.baseUrl}/fixture-0-1` sin parámetros de búsqueda.
  De acuerdo con la especificación de `src/lib/variant-utils.ts`, la función `getVariantName(title, url)` extrae variantes priorizando el parámetro sintético `?variant=` de la URL o reconociendo palabras clave de sabores (`FLAVOR_KEYWORDS`). Las palabras de color (como *Pink* o *Purple*) no son sabores y por diseño no se extraen del título, resultando en `null`. Al no detectarse al menos 2 variantes, el componente `VariantSelector` no se renderizaba (`variants.length <= 1`), causando el timeout del test E2E.
- **Solución aplicada**:
  En `scripts/seed-e2e.ts`, se corrigió **únicamente** la URL de las ofertas del fixture destacado (`isFeatured`), inyectando el parámetro `?variant=Pink` para la tienda 0 y `?variant=Purple` para la tienda 1:
  ```ts
  url: isFeatured
    ? `${store.baseUrl}/fixture-${index}-${storeIndex}?variant=${storeIndex === 0 ? "Pink" : "Purple"}`
    : `${store.baseUrl}/fixture-${index}-${storeIndex}`
  ```
  - Se conservó la ruta pública canónica (`/productos/raw/classic-king-size-slim`).
  - Se conservaron los precios asignados (1000 para tienda 0, 1100 para tienda 1).
  - Se conservaron los `sourceId` (`e2e-0-0`, `e2e-0-1`).
  - **No se modificaron las reglas de producción** de `src/lib/variant-utils.ts` ni de la aplicación.

---

## 2. Archivos Modificados y Creados

Dentro del alcance estricto de archivos permitidos:
1. `tests/e2e/catalog.spec.ts`: Reemplazo de aserción `"Con precio"` por aserciones de ofertas, precios y comparador.
2. `scripts/seed-e2e.ts`: Inyección de `?variant=Pink/Purple` exclusivamente en las URLs del fixture destacado.
3. `tests/e2e-fixture-variants.test.ts` (Nuevo, ajustado en QA-R2): Suite de comprobación sintética unitaria con 3 pruebas focalizadas que validan estrictamente el contrato de `getVariantName` y `resolveSelectedVariant` (extracción desde `?variant=`, rechazo de colores en títulos sin parámetro y resolución de selecciones). En R2 se eliminó la cuarta prueba que simulaba el filtrado de ofertas del catálogo, reservando dicha validación a las pruebas E2E reales.
4. `docs/QA_RECOMENDACIONES_20261111.md` (Nuevo): Este informe formal de QA.
5. `scratch/recommendations-20261111/qa-r1/synthetic-variants-test.log` (Nuevo): Registro de ejecución de la prueba sintética.

---

## 3. Evidencia de Validación

Se ejecutó la suite de prueba sintética con una cadena `DATABASE_URL` inalcanzable para certificar aislamiento total de datos vivos y red:
```powershell
$env:DATABASE_URL="postgresql://soloweed_e2e_fake:fake@127.0.0.1:55432/unreachable_db"; npx tsx --test tests/e2e-fixture-variants.test.ts
```
**Resultado en QA-R2**:
- 3 pruebas ejecutadas, 3 pasadas, 0 fallidas (duración ~478ms).
- Valida que sin `?variant=` el extractor devuelve `null`.
- Valida que con `?variant=Pink` y `?variant=Purple` se extraen las variantes esperadas.
- Valida la resolución de selección de variante con opciones y valor por defecto.

Asimismo, se verificó la suite existente `tests/variant-utils.test.ts`: 9 pruebas pasadas, 0 fallidas.

---

## 4. Limitaciones Operativas y Siguientes Pasos (Historico Inicial QA-R1)

- **Prohibición de ejecución de E2E / Seed / Build**: Conforme a las reglas de la tarea, no se ejecutó Playwright, ni el seed contra Postgres, ni `npm run build`, ni acceso a red o datos vivos.
- **Estado de E2E**: No se declara la suite E2E ni CI como "verde" hasta que Codex orqueste la ejecución completa contra el clúster efímero de QA (`127.0.0.1:55432`, base `soloweed_e2e`).
- **Aislamiento de tareas**: No se tocaron archivos de alertas, scripts de operaciones compartidos ni configuraciones de entorno.

---

## 5. Integración en CI y Validaciones Locales de QA (SOLOWEED-CI-R1)

- **Ejecución y Verificación de Pruebas SQL y E2E Locales**:
  - Codex ejecutó de forma independiente las consultas SQL del catálogo: **8/8 pruebas pasadas** (`scratch/recommendations-20261111/catalog-r2-postgres-review.log`).
  - QA ejecutó los casos focalizados de catálogo en 4 navegadores (Chromium, Mobile Chrome, Firefox y WebKit): **8/8 casos pasados** (`scratch/recommendations-20261111/e2e-fixture-r3.log`).
  - Línea base de pruebas E2E completa inicial: **72/80 pasadas** en primera pasada (`scratch/recommendations-20261111/e2e-initial.log`).
  - Suite de alertas: **27 pruebas focalizadas y lint pasan** (`scratch/recommendations-20261111/alerts-r2-independent-tests.log`, `scratch/recommendations-20261111/alerts-r2-independent-lint.log`).
- **Alcance y Limitaciones Críticas (No Afirmación Verde Prematura)**:
  - **No es CI remoto ni E2E final del nuevo historial**: Esta integración y validación local no sustituye ni certifica la ejecución en el runner de GitHub Actions ni abarca el E2E final del nuevo historial.
  - **Estado del PR Remoto**: El PR remoto #16 continúa en estado de borrador (*draft*) y la última ejecución registrada en CI remoto (`#41539789578`) falló previamente.
  - **No publicación de afirmación verde**: Queda estrictamente prohibido declarar el build o CI general como "verde" o exitoso en remoto hasta que se ejecute formalmente la publicación autorizada.
- **Preparación del Flujo de Integración Continua**:
  - Se configuró `.github/workflows/ci.yml` incorporando los pasos opt-in de integración sobre el PostgreSQL efímero de QA:
    - `npx tsx --test tests/catalog-query.postgres.ts` con variable `CATALOG_QUERY_DB_TEST=1`.
    - `npx tsx tests/price-history.postgres.ts` con variable `PRICE_HISTORY_DB_TEST=1`.
  - Los flags de prueba permanecen estrictamente acotados a sus pasos respectivos sin activar `INTEGRATION_TESTS` a nivel global.
  - Se preservaron intactos los navegadores Playwright por defecto (Chromium y Mobile Chromium) y los disparadores extendidos vía `workflow_dispatch` (Firefox y WebKit), la compilación Webpack previa, y todas las restricciones de seguridad, concurrencia y permisos.
  - El workflow queda listo y preparado para su publicación autorizada posterior.
