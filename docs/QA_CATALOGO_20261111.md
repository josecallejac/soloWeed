# QA & Arquitectura BM07: Pushdown SQL Parametrizado de Catálogo

**Fecha:** 11 de Noviembre de 2026  
**Tarea:** SOLOWEED-CATALOGO-R2  
**Ejecutor:** Gemini 3.8 Flash High  
**Orquestador / Revisor:** Codex  
**Objetivo BM07:** Reducir filas transferidas y trabajo en memoria del catálogo para búsqueda y filtro de marca sin recortar ofertas de los comparables.

---

## 1. Diagnóstico y Problema Previo

En la implementación previa de `src/app/catalog-data.ts`:
1. Al buscar por término (`query`) o filtrar por marca (`brandFilter`), la consulta SQL traía **todas las ofertas habilitadas de la categoría seleccionada** (o del catálogo entero si no había categoría seleccionada):
   ```sql
   SELECT "Offer"."id", ... FROM "Offer"
   LEFT JOIN "Store" ON "Offer"."storeId" = "Store"."id"
   WHERE "Store"."enabled" = true [AND "Offer"."category" = $1]
   ORDER BY "Offer"."inStock" DESC, "Offer"."price" ASC, "Offer"."updatedAt" DESC
   ```
2. Posteriormente, en memoria JavaScript:
   - Se mapeaban todas las ofertas recibidas.
   - Se remapeaban los alias de producto (`remapCatalogOfferProductIds`).
   - Se filtraba en JavaScript con `matchesCatalogSearch(o, normalizedQuery)` y `o.brandKey === brandFilter`.
   - Se recopilaban los `matchedProductIds` y se expandían todas las ofertas de esos productos.
3. **Impacto:**
   - Transferencia innecesaria de filas desde PostgreSQL hacia Node.js en búsquedas o selecciones de marca.
   - Trabajo redundante de filtrado en JavaScript sobre ofertas que no coincidían ni pertenecían a productos coincidentes.

---

## 2. Arquitectura de la Solución (Pushdown SQL Parametrizado)

Se implementó el módulo [`src/lib/catalog-query.ts`](file:///E:/soloWeed/src/lib/catalog-query.ts) que construye consultas SQL 100% parametrizadas utilizando `Prisma.sql` y `Prisma.join`.

### 2.1 Bifurcación de Camino
- **Camino Barato Base (Sin Búsqueda ni Marca):**  
  Cuando `query` (términos) y `brandFilter` están vacíos, no se añade sobrecarga de subconsultas ni CTEs; se ejecuta la consulta base por categoría:
  `buildCatalogOffersBaseQuery(selectedCategory)`.
- **Camino Pushdown CTE (Con Búsqueda o Marca):**  
  Cuando existen términos de búsqueda o un filtro de marca, se activa `buildCatalogOffersPushdownQuery(...)`.

### 2.2 Estructura del Pushdown SQL

```sql
WITH "EnabledOffers" AS (
  SELECT "Offer"."id", "Offer"."storeId", "Offer"."productId", "Offer"."url",
         "Offer"."title", "Offer"."normalizedTitle", "Offer"."brand",
         "Offer"."brandKey", "Offer"."category", "Offer"."imageUrl",
         "Offer"."price", "Offer"."originalPrice", "Offer"."inStock",
         "Offer"."lastSeenAt", "Offer"."updatedAt",
         -- Remapeo de alias editoriales en SQL
         CASE WHEN "Offer"."productId" = $aliasId THEN $canonicalId ... ELSE "Offer"."productId" END AS "canonicalProductId"
  FROM "Offer"
  LEFT JOIN "Store" ON "Offer"."storeId" = "Store"."id"
  WHERE "Store"."enabled" = true AND "Offer"."category" = $selectedCategory
),
"CandidateOffers" AS (
  SELECT "id", "canonicalProductId"
  FROM "EnabledOffers"
  WHERE "brandKey" = $brandFilter
    AND (POSITION(LOWER($term1) IN LOWER("normalizedTitle")) > 0 OR POSITION(LOWER($term1) IN LOWER(COALESCE("brand", ''))) > 0 OR POSITION(LOWER($term1) IN LOWER("category")) > 0)
    AND (POSITION(LOWER($term2) IN LOWER("normalizedTitle")) > 0 ...)
)
SELECT "id", "storeId", "productId", "url",
       "title", "normalizedTitle", "brand",
       "brandKey", "category", "imageUrl",
       "price", "originalPrice", "inStock",
       "lastSeenAt"
FROM "EnabledOffers"
WHERE
  ("canonicalProductId" IS NOT NULL AND "canonicalProductId" IN (
    SELECT "canonicalProductId" FROM "CandidateOffers" WHERE "canonicalProductId" IS NOT NULL
  ))
  OR ("canonicalProductId" IS NULL AND "id" IN (
    SELECT "id" FROM "CandidateOffers"
  ))
ORDER BY "inStock" DESC, "price" ASC, "updatedAt" DESC
```

### 2.3 Principios Inviolables Garantizados
1. **No aplicar LIMIT / Paginación / Precios / Filtro de Tiendas antes de agrupar:**  
   Las ofertas devueltas por el pushdown contienen **todas las tiendas y ofertas habilitadas** de los productos coincidentes. La agrupación en `CatalogItem`, el cálculo de `minPrice`, `storeCount`, la insignia de cobertura (`N / M tiendas`) y la paginación se realizan en la capa de negocio sobre las ofertas completas.
2. **Tratamiento Literal de Caracteres Especiales (`%`, `_`):**  
   Al emplear `POSITION(LOWER($needle) IN LOWER($haystack)) > 0`, `%` y `_` **no** se interpretan como comodines SQL de `LIKE`. Se busca la subcadena literal exacta, garantizando equivalencia con `field.toLowerCase().includes(term.toLowerCase())`.
3. **Seguridad Total de Parámetros:**  
   Ningún ID ni término se concatena como texto plano. Todos los valores se vinculan como `$1, $2, ...` vía `Prisma.sql`.
4. **Defensa en Profundidad:**  
   En `src/app/catalog-data.ts`, el pipeline de remapeo de alias en memoria y filtrado JavaScript downstream se mantiene activo sobre las filas podadas recibidas, asegurando consistencia con el contrato de datos.

---

## 3. Matriz de Pruebas y Evidencia

### 3.1 Suite Unitaria de Consulta ([`tests/catalog-query.test.ts`](file:///E:/soloWeed/tests/catalog-query.test.ts)) *(Evidencia Sintética)*
Ejecutable sin base de datos mediante `npx tsx --test tests/catalog-query.test.ts` (10 pruebas pasando):
1. `shouldUseCatalogPushdown`: alternancia correcta según presencia de términos o marca.
2. `buildCanonicalProductIdSql`: generación de `CASE WHEN` parametrizado o columna directa.
3. `buildTermConditionsSql`: generación de `POSITION` + `LOWER` parametrizado por término con enlace `AND`.
4. `buildCatalogOffersBaseQuery`: consulta base sin sobrecarga de CTE ni subconsultas.
5. `buildCatalogOffersPushdownQuery`: generación completa de CTE y cláusulas de expansión.
6. `buildCatalogOffersQuery`: bifurcación entre camino base y pushdown.
7. `fetchCatalogOffers`: ejecución tipada y parametrizada con cliente mock de base de datos.
8. **Seguridad de Parámetros y Caracteres Especiales:** validación de que comodines (`%`, `_`), comillas (`'`, `"`) y cadenas SQL injection (`'; DROP TABLE fake;--`) viajan estrictamente como valores vinculados en `values`, sin interpolación en `text`.
9. **Contrato de 14 Columnas:** verificación en el `SELECT` de las 14 columnas exactas requeridas por `CatalogOffer`.

### 3.2 Verificación Independiente en PostgreSQL QA Ejecutada por Codex *(Evidencia Real QA)*

Codex ejecutó dos baterías de pruebas contra la base de datos PostgreSQL 17 QA en loopback:

#### A. Suite de Integración ([`tests/catalog-query.postgres.ts`](file:///E:/soloWeed/tests/catalog-query.postgres.ts))
Resultados documentados en `scratch/recommendations-20261111/catalog-postgres-review.log` (4/4 tests PASS):
- Expansión de las 4 ofertas habilitadas de un producto cuando solo 2 coinciden en texto.
- Remapeo de alias editorial a producto canónico y retorno de ambas ofertas.
- Coincidencia literal de `%` sin comportamiento de comodín SQL.
- Exclusión estricta de ofertas de tiendas deshabilitadas (`Store.enabled = false`).

*Ampliación R2 añadida a la suite:*
- Consultas multi-término repartidas entre marca, categoría y título.
- Filtro por `brandKey` expandiendo ofertas completas (incluyendo ofertas con `brandKey` nulo en base).
- Coincidencia literal de `_` y ejecución segura de comillas y cadenas de escape.
- Ordenamiento contractual (`inStock` DESC, `price` ASC) y verificación de las 14 columnas del contrato.

#### B. Nueve Escenarios de Consulta sobre Seed QA
Resultados documentados en `scratch/recommendations-20261111/catalog-independent-check.log` (9 escenarios, equivalencia 100%):
1. `q="raw"`: de 84 filas base $\to$ **2 filas** devueltas (`equivalent: true`).
2. `q="fixture 1"`: de 84 filas base $\to$ **28 filas** devueltas (`equivalent: true`).
3. `q="raw papelillos"`: de 84 filas base $\to$ **2 filas** devueltas (`equivalent: true`).
4. `q="%" (Papelillos)`: de 84 filas base $\to$ **0 filas** devueltas (`equivalent: true`, `%` no es comodín).
5. `q="_" (Papelillos)`: de 84 filas base $\to$ **0 filas** devueltas (`equivalent: true`, `_` no es comodín).
6. `q="'; DROP TABLE fake;--"`: de 84 filas base $\to$ **0 filas** devueltas (`equivalent: true`, sanitizado).
7. `brand="raw"`: de 84 filas base $\to$ **2 filas** devueltas (`equivalent: true`).
8. `q="classic", brand="raw"`: de 84 filas base $\to$ **2 filas** devueltas (`equivalent: true`).
9. `q="classic" (Bongs)`: de 84 filas base $\to$ **0 filas** devueltas (`equivalent: true`).

---

## 4. Límites Concretos de la Medición

1. **Sin Medición de Latencia ni Memoria de Producción**: No se midió tiempo de CPU en milisegundos ni uso de memoria RAM en servidores de producción.
2. **Sin Reducción en Carga Global sin Filtros**: Cuando el usuario navega por una categoría sin ingresar término de búsqueda ni seleccionar una marca en el sidebar (`query=""` y `brandFilter=""`), se utiliza la consulta base por categoría; en ese camino el volumen de filas transferidas no cambia.
3. **Consultas de Facetas / Counts**: Las consultas de facetas (`getComparableFiltersCounts`) para poblar categorías y marcas del sidebar no fueron modificadas y mantienen su mecanismo de consulta y caché existente.
4. **Validación Basada en Pruebas**: La equivalencia funcional se valida mediante las pruebas de integración en PostgreSQL QA y los 9 escenarios independientes reportados por Codex, no mediante simuladores en memoria.

---

## 5. Instrucciones para Codex (Verificación PostgreSQL QA)

Para ejecutar la suite de integración en el cluster efímero de QA:
```bash
$env:CATALOG_QUERY_DB_TEST="1"
$env:E2E_DATABASE="1"
$env:DATABASE_URL="postgresql://soloweed_e2e:soloweed_e2e@127.0.0.1:55432/soloweed_e2e?schema=public"
npx tsx --test tests/catalog-query.postgres.ts
```
