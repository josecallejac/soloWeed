# QA y Registro de Mejoras SEO (20 de noviembre de 2026)

Este documento registra la implementación de mejoras SEO on-page y estructuradas en SoloWeed correspondientes a la tarea `SOLOWEED_SEO_MEJORAS_R1`, sus correcciones de ronda `SOLOWEED_SEO_MEJORAS_R2`, el cierre de `SOLOWEED_SEO_MEJORAS_R3` y la ronda extra test-only explícitamente autorizada por el usuario (`SOLOWEED_SEO_MEJORAS_R4`), con verificación independiente de Codex.

---

## 1. Referencia de Guía y Fuente Técnica

- **Skill**: `seo` (versión 2.0).
- **Repositorio origen**: `addyosmani/web-quality-skills`.
- **Commit fijado**: `afa8da942115f2961fdbfa80807ea0b232ff6c00`.
- **Ruta local**: `C:/Users/joseu/.codex/skills/seo/SKILL.md` y `references/STRUCTURED-DATA.md`.
- **Criterio de aplicación**: Utilizado estrictamente como **guía técnica de implementación** para optimización de encabezados, vinculación interna, datos estructurados y directivas de rastreo. No se ejecutaron auditorías repetitivas ni corridas de Lighthouse por solicitud explícita del usuario.
- **Sin promesas de ranking**: La indexación y aparición en resultados enriquecidos dependen exclusivamente de los motores de búsqueda; no se formulan promesas sintéticas de posicionamiento o tráfico.
- **Autorización de ronda extra R4**: El usuario autorizó explícitamente una única ronda extra limitada (*"Vamos x esa ronda extra limitada"*) orientada exclusivamente a la corrección del localizador del test E2E en WebKit, sin cambios de código en la aplicación ni en helpers.

---

## 2. Resumen de Cambios Finales Implementados

### A. Encabezado H1 Semántico y Subtítulo Acreditado en Home
- **Archivo**: `src/app/page.tsx`.
- Se incorporó un `<h1>` visible y descriptivo en la sección Hero inmediatamente antes del buscador: `Compara precios de parafernalia en Chile`.
- En R3 se ajustó el final de la frase del subtítulo a: `...según los últimos registros de cada tienda.` (eliminando afirmaciones no acreditadas de "tiempo real").
- Se conserva intacto el diseño responsivo existente, el comportamiento del buscador, los filtros y el encabezado `<h2>Comparaciones encontradas</h2>` de la grilla de productos (preservando compatibilidad con las pruebas E2E existentes).

### B. Helper Puro de Metadatos (`src/lib/catalog-seo.ts`)
- **Archivo nuevo**: `src/lib/catalog-seo.ts`.
- Centraliza la construcción de metadatos para Home, Categorías y Marcas integrando la política de canonicals y robots de `getCatalogRobotsAndCanonical` sin duplicar lógica.
- **Títulos y descripciones honestas**: Se eliminaron superlativos y afirmaciones no verificables ("El mejor", "siempre").
- **Prevención de duplicación**: Títulos construidos de forma que el nombre del sitio `SoloWeed` aparezca exactamente una vez (sin duplicar el sufijo de la plantilla de layout).
- **Paginación coherente**: Títulos paginados con `(Página N)` cuando `N > 1`. En categorías y marcas se conserva literalmente la frase `Comparar precios` requerida por las suites E2E.
- **Directivas OpenGraph y Twitter**: Tarjetas `summary_large_image` y OpenGraph con URL canónica paginada e imagen de fallback propia `public/og-default.png` (1200x630).
- **Directivas Robots**: Permiso explícito de previsualización enriquecida (`max-image-preview: large`, `max-snippet: -1`, `max-video-preview: -1`) en vistas indexables, preservando `noindex` en vistas con filtros o páginas inválidas.

### C. Navegación por Migas de Pan y Schema `BreadcrumbList`
- **Archivo nuevo**: `src/components/seo-breadcrumbs.tsx`.
- **Helper estructurado**: `buildBreadcrumbsJsonLd` en `src/lib/seo.ts`.
- Componente Server Component reutilizable que genera navegación accesible `<nav aria-label="Migas de pan">` y emite el script JSON-LD `@type: "BreadcrumbList"` coincidente.
- **Landings de Categoría y Marca** (`src/app/catalog-landing.tsx`): Estructura `Inicio` (`/`) > `[Categoría o Marca]` con URL self-paginada.
- **Ficha de Producto** (`src/app/productos/[...slug]/page.tsx`): Estructura segura `Inicio` > `[Producto]` utilizando la URL canónica resuelta (`productPath(canonical.brandKey, canonical.modelSlug)`). Se eliminó cualquier fallback artificial a `/productos/<id>`, garantizando enlaces conformes al routing canónico. Badges de taxonomía y cobertura conservados intactos.

### D. Identidad del Sitio y Schema `Organization` en Home
- **Archivo**: `src/lib/seo.ts`.
- Se actualizó `buildHomeJsonLd` para incorporar en el `@type: "WebSite"` la entidad editora `publisher`:
  - `@type: "Organization"`.
  - `@id`: `${SITE_URL}/#organization`.
  - `name`: `SoloWeed`.
  - `url`: `${SITE_URL}`.
  - `logo`: Imagen vectorial `/icon-512.svg` (512x512).
  - Cero datos de contacto inventados (sin teléfonos, direcciones ficticias ni `sameAs`).

### E. Colecciones Paginadas y Tipos Mínimos (`src/app/catalog-landing.tsx`)
- **Archivo**: `src/app/catalog-landing.tsx`.
- Se corrigió el esquema `CollectionPage` para que en páginas paginadas (`?page=2`) tanto `url` como `@id` utilicen la URL de la página actual en lugar de la URL base incoherente.
- El listado `ItemList` refleja únicamente los productos renderizados por SSR en la página actual con posiciones `1..N`.
- Se restauró el tipo mínimo `LandingData` (`dbReady`, `offers: CatalogItem[]`, `page`, `totalPages`, `brands`, `categories`), resolviendo la compatibilidad de `tsc` con `tests/json-ld.test.ts` sin requerir modificaciones en los tests.

### F. Contenido Visible y Criterios de Comparación SSR (`src/components/catalog-seo-content.tsx`)
- **Archivo nuevo**: `src/components/catalog-seo-content.tsx`.
- Componente Server Component (0 JS de cliente) que despliega una guía accesible (`aria-labelledby="guia-compra-heading"`, `<h2>`, `<h3>`, `<ul>`).
- Textos redactados estrictamente como criterios para comparar especificaciones declaradas por fabricantes (línea, formato, material informado, piezas, junta y accesorios según ficha técnica), eliminando consejos de uso, afirmaciones de superioridad no acreditadas y dimensiones universales. Tono consistente: "revisa / comprueba en la ficha".
- **Sin contenido duplicado**: Se suprime automáticamente en páginas 2 en adelante (`page > 1`).
- **Vinculación interna en marcas**: Despliega enlaces SSR a las categorías públicas efectivamente presentes en los productos mostrados en la primera página (`categoryLandingPath`), sin presentar cifras ficticias como inventario total de la marca.

### G. Directivas de Layout Raíz (`src/app/layout.tsx`)
- **Archivo**: `src/app/layout.tsx`.
- Se removieron las flags `index: true` / `follow: true` del root layout para no sobreescribir ni forzar indexación global. Se mantiene exclusivamente la directiva de previsualización para GoogleBot: `googleBot: { "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 }`.

### H. Limpieza de Linter, Preservación del Alcance y Corrección R4 en Tests E2E
- **Linter**: Remoción del import `Link` no utilizado en `src/app/productos/[...slug]/page.tsx` y de los imports no usados (`isValidElement`, `type ReactNode`, `buildInvalidPageMetadata`, `JsonLd`) en `tests/catalog-seo.test.ts`.
- **Selección semántica en tests E2E existentes**:
  - `tests/e2e/catalog.spec.ts` y `tests/e2e/structured-data.spec.ts`: Ante la presencia legítima de dos scripts JSON-LD en la ficha (`Product` y `BreadcrumbList`), se actualizó la selección para filtrar la entidad `@type: "Product"` exigiendo exactamente 1 ocurrencia, preservando intactos los assertions de precios (Purple 1100/1100/1, Todas 1000/1100/2) y el payload XSS/guardas de seguridad.
  - **Limpieza de preservación de alcance (Scope-preservation cleanup)**: Se restauró byte por byte desde el baseline previo (`before/tests/e2e/catalog.spec.ts`) todo el prefijo original de tests en `tests/e2e/catalog.spec.ts` antes del test de variantes.
- **Corrección Test-Only en R4 (`tests/e2e/catalog-seo.spec.ts`)**:
  - En el último caso de prueba (*Legacy URL navigation*), se sustituyó el localizador CSS `page.locator('nav[aria-label="Migas de pan"]')` por el localizador semántico accesible `page.getByRole("navigation", { name: "Migas de pan" })`.
  - Esta selección descarta por defecto elementos de navegación ocultos durante la transición en streaming del router de Next.js en WebKit.
  - Se agregó la aserción explícita de autowait `await expect(navBreadcrumbs).toHaveCount(1);` junto con `await expect(navBreadcrumbs).toBeVisible();`, resolviendo la colisión de strict mode sin relajar aserciones, sin `first()` ni `nth()`, y sin añadir sleeps arbitrarios.
  - Los 4 casos SSR iniciales sin JavaScript y todo el código de aplicación permanecen 100% idénticos e intactos.

---

## 3. Resultados de QA Independiente Ejecutada por Codex (20 de noviembre de 2026)

Codex ejecutó de forma independiente la validación sobre la base de datos de QA privada (puerto 55437). El reporte final de R4 (`scratch/seo-improvements-20261119/r4/codex-final-qa.json`) arroja los siguientes resultados reales:

| Verificación | Herramienta / Suite | Resultado | Detalle / Log |
| --- | --- | --- | --- |
| **Pruebas E2E Completas** | Playwright (160 tests, 4.4m) | **PASS (160/160)** | Exit 0, 0 fallos, 0 retries (`r4/e2e.log`). Proyectos: Chromium, Mobile Chromium, Firefox, WebKit. |
| **Pruebas E2E Focalizadas** | Playwright WebKit (10 tests, 33.3s) | **PASS (10/10)** | Exit 0, 0 fallos, 0 retries (`r4/focused-webkit.log`). Verifica el caso legacy navigation superando la colisión previa. |
| **Linter** | ESLint 9 | **PASS** (0 errores) | Exit 0, 2 warnings preexistentes en `tests/public-performance.test.ts` (`r4/lint.log`). |
| **Tipos** | `tsc --noEmit` | **PASS** | Exit 0 (`r4/typecheck.log`). |
| **HTML Googlebot** | Inspección HTTP (8 rutas) | **PASS** (8/8) | Exit 0 (`r4/http-seo-results.json`). H1, metadatos y JSON-LD SSR válidos. |
| **Visual Browser** | Navegación (8 vistas) | **PASS** (8/8) | Sin desbordes (`overflow: false`), 0 errores runtime (`r4/review-browser-results.json`). Inspección visual específica: `visual-category-mobile.png`. |
| **Pruebas Unitarias** | `node:test` (126 suites) | **PASS** (595/595) | Evidencia R3 reutilizada (`rerunR4: false`): hashes de código de app y tests unitarios 100% idénticos. |
| **Compilación Webpack** | Webpack Next.js 16.4.6 | **PASS** | Evidencia R3 reutilizada (`rerunR4: false`): código fuente de app inalterado. |

### Histórico Previo de R3 (Conservado como Antecedente)
- En R3, la suite Playwright finalizó con `159/160 PASS, 1 FAIL` en 4.8m debido a que el selector CSS `nav[aria-label="Migas de pan"]` encontró dos elementos en WebKit por un elemento residual oculto durante la navegación de la URL legacy, violando el modo estricto. La corrección test-only de R4 resolvió unívocamente este problema alcanzando **160/160 PASS** en los 4 proyectos.

### Base de Datos Privada de QA (Codex)
- **Instancia**: Clúster PostgreSQL efímero en puerto 55437 con rol restringido `soloweed_e2e`.
- **Estado final**: Catálogo de 42 productos, 84 ofertas y 2 tiendas con hashes idénticos before/after; 0 registros residuales de usuarios, sesiones, rate limit ni push; 4 clics salientes legítimos de prueba en `OutboundClick`. Base detenida (`stopped: true`). Cero accesos ni mutaciones a la base de datos de producción (`productionAccess: false`). Registro de cierre en `r4/qa-closure.log`.

---

## 4. Estado del Alcance y Preservación del Baseline

- **Alcance en Ronda Extra R4**:
  - Baseline previo a R4: 1362 archivos.
  - Archivos modificados en R4: **Exactamente 4 archivos** (1 test: `tests/e2e/catalog-seo.spec.ts` + 3 archivos de documentación: `docs/QA_SEO_MEJORAS_20261119.md`, `docs/PROJECT_STATUS.md`, `docs/MEJORAS_CHECKLIST.md`).
  - Archivos preservados en R4: **1358 archivos**.
  - Cero archivos ajenos o fuera de alcance. Hash del test congelado (`887e2f40eb161a968ae5df48b715d298de7ab38ec143afaf0f356d295b9c3f29`) verificado sin mutaciones post-freeze.
- **Alcance Global de la Tarea SEO**:
  - Baseline original: 1356 archivos.
  - Total rutas autorizadas en la tarea: 17 archivos (11 modificados autorizados, 6 nuevos autorizados).
  - Archivos preservados intactos frente al baseline original: **1345 archivos**.

---

## 5. Estado de la Tarea y Límites Operativos Cumplidos

- **Estado de Cierre R4**: **`local-qa-approved-r4`** (QA funcional local completamente aprobada por Codex).
- **Límites Operativos**:
  1. **Sin afirmaciones no verificables de SEO**: La indexación efectiva y ranking en Google dependen exclusivamente de los motores de búsqueda; no se formulan promesas sintéticas de posicionamiento.
  2. **Sin código HTTP 308 medido**: No se midió ni se afirma el código de estado HTTP 308 a nivel de cabecera de red (Next.js resuelve la navegación canónica mediante enrutamiento de cliente y streaming).
  3. **No se afirma ausencia global de llamadas de red**: Las pruebas de navegación E2E y suites locales realizan llamadas HTTP a localhost en el entorno de pruebas.
  4. **Cero mutaciones en Git, dependencias o producción**: No se ejecutaron commits, push, branches, `npm install`, `npm audit`, migraciones ni accesos a base de datos productiva.
  5. **Cierre formal**: Esta es la ronda extra máxima autorizada. No se realizarán nuevas rondas ni modificaciones adicionales.
