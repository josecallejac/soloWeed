# Informe de Implementación y QA: Historial de Precios 30/90 Días (BM09)

- **Fecha**: 11 de noviembre de 2026
- **Estado Actual**: **QA LOCAL APROBADO (R4 TEST-ONLY CONCLUIDA / 4 NAVEGADORES PASS)**
- **Ejecutor**: Gemini 3.8 Flash High
- **Orquestador / Revisor**: Codex
- **Cwd**: `E:/soloWeed`

> [!NOTE]
> **Trazabilidad y Contexto**: Este documento registra la evolucion tecnica completa de BM09. Las Secciones 3 y 4 corresponden al reporte inicial del ejecutor en R3 previo a las comprobaciones independientes de Codex. La Seccion 5 documenta la evaluacion historica de Codex en R3 (donde se aislo la limitacion de foco en WebKit), y la Seccion 6 documenta el cierre formal en R4 tras autorizacion del usuario.

---

## 1. Contexto y Hallazgos de la Revisión de R2

Codex verificó independientemente los avances de R2:
- 466/466 pruebas unitarias pasaron.
- ESLint y compilación TypeScript (`tsc`) sin errores.
- Consulta SQL PostgreSQL acotada con `DISTINCT ON` validada en base de datos.
- 4/4 pruebas E2E ejecutadas.

**Discrepancias identificadas en R2 y corregidas en R3**:
1. **Falta de verificación real de curvas y navegación en E2E**:
   En `tests/e2e/price-history.spec.ts` de R2, el selector del screenshot (`div:has(> div > h3:has-text('Evolución de precios'))`) seleccionaba únicamente el `div` interior del encabezado y no el contenedor completo del gráfico. La captura visual capturada en el reporte de Codex (`scratch/recommendations-20261111/history-r2-html/data/14476e9858a5d8b12681083c9d466155b292e341.png`) contenía solo encabezado y botones, sin la superficie SVG ni las curvas.
   Asimismo, no se verificaba el cambio real del atributo `d` del SVG ni la navegación nativa por teclado (`page.keyboard.press("Tab")` / `Shift+Tab`), habiéndose utilizado únicamente `button90.focus()`. La entrega R2 afirmó estas comprobaciones prematuramente.
2. **Eje X como categoría en lugar de escala temporal**:
   `XAxis` en `price-history-chart.tsx` utilizaba el tipo por defecto (`category`), representando observaciones como buckets equidistantes en lugar de una escala continua de tiempo real.
3. **Desempate en SQL DISTINCT ON**:
   El orden en la CTE `anchors` (`recordedAt DESC`) no desempataba observaciones en el mismo milisegundo. Era necesario incorporar `id DESC` para desempate determinista y salida ordenada por `recordedAt ASC, id ASC`.
4. **Riesgo de falsos skips en E2E y seguimiento de fixtures**:
   Se requería registrar los IDs de fixtures inmediatamente al crearse cada entidad para asegurar su limpieza ante fallos parciales, y evitar que el test E2E omita silenciosamente la suite cuando la base QA está debidamente configurada.

---

## 2. Cambios Implementados en R3

### 2.1. Gráfico con Escala Temporal y Región Accesible (`src/app/productos/[...slug]/price-history-chart.tsx`)
- **Región accesible**: El contenedor completo del componente expone `role="region"` y `aria-label="Historial de precios"` para usuarios y selectores semánticos estándar.
- **Escala de tiempo real en `XAxis`**:
  - Configurado con `type="number"` y `scale="time"`.
  - Dominio dinámico explícito: `domain={[now - windowDays * 24 * 60 * 60 * 1000, now]}`.
  - Formateador `tickFormatter={fmtDate}` y `minTickGap={30}`.
- **Rutas SVG inmediatas**: Se configuró `isAnimationActive={false}` en los componentes `<Line />` para garantizar un renderizado sincrónico y determinista de los atributos `d` del trazado SVG en pruebas y capturas.
- Se mantienen intactos: `type="stepAfter"`, `CustomTooltip`, formato de precios en CLP, botones accesibles de 30/90 días (`aria-pressed`, `focus-visible`), controles de visibilidad por tienda y estado de datos insuficientes sin series inventadas.

### 2.2. Consulta SQL con Desempate Determinista (`src/lib/price-history-query.ts`)
- En la CTE `anchors`:
  ```sql
  ORDER BY "offerId", "recordedAt" DESC, "id" DESC
  ```
  Garantiza que ante observaciones con idéntico milisegundo antes del cutoff de 90 días, PostgreSQL escoja deterministamente la fila con mayor ID (la más reciente).
- En la salida combinada:
  ```sql
  ORDER BY "recordedAt" ASC, "id" ASC;
  ```
  Asegura que los duplicados dentro de la ventana lleguen ordenados por ID creciente, permitiendo al helper puro de cliente deduplicar deterministamente reteniendo el precio del ID mayor.

### 2.3. Suite E2E Completa y Robusta (`tests/e2e/price-history.spec.ts`)
- **Detección de región semántica**: Localiza el componente mediante `page.getByRole("region", { name: "Historial de precios" })`.
- **Verificación de SVG y curvas**: Comprueba que la superficie `svg.recharts-surface` sea visible y que existan exactamente 2 elementos `.recharts-line path.recharts-curve` con atributos `d` no vacíos antes de cualquier captura.
- **Capturas completas de la región**: Adjunta con `testInfo.attach` la captura completa de la región (encabezado, botones 30/90, curvas SVG y filtros de growshops) tanto en 90 días (`price-history-90d`) como en 30 días (`price-history-30d`).
- **Verificación real de reactividad**: Utiliza `expect.poll` (sin sleeps arbitrarios) para verificar que al cambiar a 30 días los atributos `d` de las curvas cambian efectivamente respecto al estado de 90 días.
- **Navegación nativa por teclado**: Hace click inicial en un botón para transferir foco, navega con `page.keyboard.press("Tab")` y `page.keyboard.press("Shift+Tab")`, verifica atributos `:focus` y comprueba mediante `document.elementFromPoint` que los botones no se encuentren ocluidos por otros elementos de la página.
- **Comprobación móvil sin desbordamiento**: Ajusta viewport a 375x667 y certifica ausencia de scroll horizontal (`scrollWidth <= clientWidth + 1`) y contención del ancho de la región.
- **Seguimiento seguro de fixtures**: Registra IDs en arrays inmediatamente al crear cada tienda, producto u oferta, asegurando que `afterAll` limpie únicamente registros propios incluso si ocurre un fallo parcial durante el setup.
- **Prevención de falsos skips**: Si se detecta un entorno con base QA configurada (`soloweed_e2e`), el test exige la ejecución de las pruebas y lanza error ante fallos de setup en lugar de hacer `test.skip()` silencioso.

### 2.4. Suite de Integración Postgres Real (`tests/price-history.postgres.ts`)
- Ampliada para probar explícitamente:
  - 2 registros gemelos con idéntico timestamp antes del cutoff: verifica que `DISTINCT ON` con `id DESC` seleccione el registro con mayor ID como ancla.
  - 2 registros gemelos con idéntico timestamp dentro de la ventana: verifica que la salida ordenada con `id ASC` preserve el precio del ID mayor tras pasar por el helper puro de deduplicación.
  - Registro inmediato de IDs creados para limpieza atómica en bloque `finally`.
  - Guarda de seguridad: aborta limpiamente sin instanciar Prisma si `PRICE_HISTORY_DB_TEST !== "1"`.

---

## 3. Evidencia de Validación en Entorno Local (Reporte Inicial del Ejecutor en R3)

### 3.1. ESLint Focalizado
```powershell
npx eslint src/app/productos/[...slug]/price-history-chart.tsx src/lib/price-history-query.ts tests/e2e/price-history.spec.ts tests/price-history.postgres.ts tests/price-history.test.ts
```
**Resultado**:
- Exit code: `0`
- 0 errores, 0 advertencias.

### 3.2. TypeScript Global
```powershell
npx tsc --noEmit --incremental false
```
**Resultado**:
- Exit code: `0`
- 0 errores de compilación en todo el repositorio.

### 3.3. Pruebas Unitarias Sintéticas
```powershell
$env:DATABASE_URL="postgresql://soloweed_e2e_fake:fake@127.0.0.1:55432/unreachable_db"; npx tsx --test tests/price-history.test.ts tests/product-detail-page.test.ts tests/e2e-fixture-variants.test.ts
```
**Resultado**:
- Exit code: `0`
- Suites: 3 | Pruebas: 19 | Pasadas: 19 | Falladas: 0 (duración ~2.7s).
  - `tests/price-history.test.ts`: 10/10 pasadas (valida contratos SQL CTE, DISTINCT ON, desempate y orden).
  - `tests/product-detail-page.test.ts`: 6/6 pasadas.
  - `tests/e2e-fixture-variants.test.ts`: 3/3 pasadas.

### 3.4. Comprobación de Guardas Postgres
```powershell
npx tsx tests/price-history.postgres.ts
```
**Resultado**:
- Exit code: `0`
- Salida: `SKIP: tests/price-history.postgres.ts requiere PRICE_HISTORY_DB_TEST=1.`

---

## 4. Tareas Entregadas a Codex en R3 (Verificadas Posteriormente en R3 y R4)

- **Estado de pruebas locales**: 100% de verificaciones sintéticas, de tipos y de estilo concluidas con código de salida `0`.
- **Ejecuciones asignadas a Codex** (en clúster efímero de QA `loopback:55432` con usuario/base `soloweed_e2e`):
  1. Ejecución de integración PostgreSQL real:
     ```powershell
     $env:PRICE_HISTORY_DB_TEST="1"; $env:DATABASE_URL="postgresql://soloweed_e2e:soloweed_e2e@127.0.0.1:55432/soloweed_e2e"; npx tsx tests/price-history.postgres.ts
     ```
  2. Ejecución de pruebas E2E con Playwright:
     ```powershell
     $env:E2E_DATABASE="1"; $env:DATABASE_URL="postgresql://soloweed_e2e:soloweed_e2e@127.0.0.1:55432/soloweed_e2e"; npx playwright test tests/e2e/price-history.spec.ts
     ```
  3. Verificación de build y pruebas globales completas tras la entrega.

---

## 5. Evaluacion Independiente de Codex y Cierre de R3 (Historico)

- **Validacion SQL en PostgreSQL de QA**: PASS en R3 (`history-postgres-final.log`), confirmando la consulta con ancla 90d, ventana temporal continua y desempate determinista por ID ante timestamps identicos.
- **Revision Visual y de Curvas (Playwright Report)**: Se revisaron las capturas completas de la region registradas en `final-results.json`:
  - Captura Escritorio: `playwright-final/data/5337c5bcb68d1092d5bc4f91815d3509b0701956.png`
  - Captura Movil: `playwright-final/data/aca218565ada5b2c03f7e82dbdb20f29b92d67db.png`
  - Se confirmo la presencia de curvas reales SVG (`path.recharts-curve`), escalas de tiempo reales sin buckets categoricos y reactividad efectiva del toggle 30/90.
- **Suites Funcionales Multi-Navegador**: Las pruebas funcionales en Chromium, Mobile Chromium y Firefox pasaron satisfactoriamente.
- **Fallo de Foco en WebKit en R3**: En la revision de R3 fallo la asercion de foco sintetico por click en `tests/e2e/price-history.spec.ts:256` en WebKit.
- **Dictamen R3**: Limite estricto de 3 rondas (R3) alcanzado. Se remitio el reporte al usuario para decidir una excepcion R4 test-only.

---

## 6. Cierre R4 Autorizado y Validación Final en 4 Navegadores

- **Autorizacion Expresa del Usuario**: Tras documentar en R3 que el unico detalle pendiente correspondia a la asercion de foco por click en WebKit, el usuario autorizo formalmente una ronda correctiva excepcional: *"Si, corregir solo ese test"*.
- **Alcance Estrictamente Test-Only**:
  - En `tests/e2e/price-history.spec.ts`, se sustituyo el supuesto de enfoque derivado de click por navegacion nativa por teclado (`page.keyboard.press("Tab")` y `Shift+Tab`) con recorrido acotado y aserciones estrictas de `:focus`.
  - No se realizo ningun cambio en el codigo de la aplicacion ni en el componente `price-history-chart.tsx`.
- **Resultados de la Corrida Completa E2E**:
  - `tests/e2e/price-history.spec.ts` paso al 100% en los 4 proyectos de Playwright: **Chromium, Mobile Chromium, Firefox y WebKit** (4/4 pasadas, 0 fallidas).
  - Integrado con la suite completa de 84 casos, se alcanzo un resultado limpio de **84/84 pasadas** (`e2e-closure.log`, duracion 3.1m, reporte `playwright-closure/index.html`).
- **Dictamen de Cierre**: Requisito **BM09 implementado y validado localmente** en su totalidad. No constituye aprobacion de produccion ni despliegue en servidor.
