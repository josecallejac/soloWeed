-- =============================================================================
-- SoloWeed - Auditoría de Solo Lectura: Categoría Pipas (1, 2 y 3 Tiendas)
-- Archivo: docs/qa/pipas-audit-readonly.sql
-- Tarea: SOLOWEED-COMPARABLES-R1
-- Fecha: 2026-11-11
--
-- OBJETIVO:
--   Proporcionar una consulta estrictamente de solo lectura para auditar la
--   categoría 'Pipas', identificando:
--     1) Productos con 1..3 tiendas totales asociadas (excluyendo tajantemente >=4).
--     2) Ofertas huérfanas (productId IS NULL) de tiendas habilitadas como insumos.
--
-- GARANTÍAS DE SEGURIDAD:
--   - Transacción explícita de solo lectura (READ ONLY).
--   - Cierre incondicional con ROLLBACK. Cero escrituras o efectos colaterales.
--   - Cero sentencias DDL (CREATE, DROP, ALTER) o DML modificadoras (INSERT, UPDATE, DELETE).
--   - Acceso restringido exclusivamente a tablas de catálogo: "Product", "Offer", "Store".
--   - Cero consultas a tablas de usuarios, sesiones, alertas o datos sensibles.
--   - Orden estable y conteo en ventana (total_count) para reportar truncamiento de LIMIT.
-- =============================================================================

BEGIN TRANSACTION READ ONLY;

-- -----------------------------------------------------------------------------
-- CONSULTA 0: Diagnóstico General y Conteo de Cobertura en Pipas
-- Muestra la distribución de productos según tiendas asociadas y total de huérfanas.
-- -----------------------------------------------------------------------------
WITH product_store_counts AS (
    -- Conteo estricto de tiendas totales sobre TODAS las ofertas de cada producto
    -- antes de cualquier filtro de categoría o estado de tienda.
    SELECT
        o."productId",
        COUNT(DISTINCT o."storeId") AS total_stores_all
    FROM "Offer" o
    WHERE o."productId" IS NOT NULL
    GROUP BY o."productId"
)
SELECT
    'Distribución de Productos Pipas' AS metric_group,
    CASE
        WHEN COALESCE(psc.total_stores_all, 0) = 1 THEN '1 tienda (Monotienda - Foco expansión)'
        WHEN COALESCE(psc.total_stores_all, 0) = 2 THEN '2 tiendas (Comparable - Foco expansión)'
        WHEN COALESCE(psc.total_stores_all, 0) = 3 THEN '3 tiendas (Candidato a 4 tiendas - Foco expansión)'
        WHEN COALESCE(psc.total_stores_all, 0) >= 4 THEN '>= 4 tiendas (PROTEGIDOS - INTOCABLES)'
        ELSE '0 tiendas (Sin ofertas)'
    END AS bucket,
    COUNT(p."id") AS product_count
FROM "Product" p
LEFT JOIN product_store_counts psc ON p."id" = psc."productId"
WHERE p."category" = 'Pipas'
GROUP BY
    CASE
        WHEN COALESCE(psc.total_stores_all, 0) = 1 THEN '1 tienda (Monotienda - Foco expansión)'
        WHEN COALESCE(psc.total_stores_all, 0) = 2 THEN '2 tiendas (Comparable - Foco expansión)'
        WHEN COALESCE(psc.total_stores_all, 0) = 3 THEN '3 tiendas (Candidato a 4 tiendas - Foco expansión)'
        WHEN COALESCE(psc.total_stores_all, 0) >= 4 THEN '>= 4 tiendas (PROTEGIDOS - INTOCABLES)'
        ELSE '0 tiendas (Sin ofertas)'
    END

UNION ALL

SELECT
    'Ofertas Huérfanas Pipas' AS metric_group,
    CASE
        WHEN s."enabled" = true THEN 'Huérfanas en tiendas habilitadas (Insumos candidatos)'
        ELSE 'Huérfanas en tiendas deshabilitadas'
    END AS bucket,
    COUNT(o."id") AS product_count
FROM "Offer" o
JOIN "Store" s ON o."storeId" = s."id"
WHERE o."productId" IS NULL
  AND o."category" = 'Pipas'
GROUP BY s."enabled"
ORDER BY metric_group DESC, product_count DESC;


-- -----------------------------------------------------------------------------
-- CONSULTA 1: Productos Elegibles Pipas (1..3 Tiendas Totales Asociadas)
-- Excluye de forma rigurosa cualquier producto que posea >= 4 tiendas históricas
-- o deshabilitadas. Presenta metadatos y resumen de tiendas existentes.
-- -----------------------------------------------------------------------------
WITH product_global_stores AS (
    -- Paso crítico de seguridad: calcular tiendas distintas sobre la totalidad de
    -- ofertas asignadas al producto en toda la base de datos (cualquier categoría o estado).
    SELECT
        o."productId",
        COUNT(DISTINCT o."storeId") AS total_stores_all,
        COUNT(DISTINCT CASE WHEN s."enabled" = true THEN o."storeId" END) AS active_stores_count,
        string_agg(DISTINCT s."slug", ', ' ORDER BY s."slug") AS existing_store_slugs
    FROM "Offer" o
    JOIN "Store" s ON o."storeId" = s."id"
    WHERE o."productId" IS NOT NULL
    GROUP BY o."productId"
)
SELECT
    p."id" AS product_id,
    p."name" AS product_name,
    p."brandKey" AS brand_key,
    p."modelKey" AS model_key,
    p."modelSlug" AS model_slug,
    p."category" AS category,
    pgs.total_stores_all AS total_stores,
    pgs.active_stores_count AS active_stores,
    pgs.existing_store_slugs AS existing_stores,
    COUNT(*) OVER() AS total_count_eligible_products
FROM "Product" p
JOIN product_global_stores pgs ON p."id" = pgs."productId"
WHERE p."category" = 'Pipas'
  AND pgs.total_stores_all BETWEEN 1 AND 3 -- EXCLUSIÓN ESTRICTA DE >= 4 TIENDAS
ORDER BY
    pgs.total_stores_all DESC, -- Priorizar los que están en 3 tiendas para evaluar llevarlos a 4
    p."brandKey" NULLS LAST,
    p."modelKey" NULLS LAST,
    p."id" ASC
LIMIT 100;


-- -----------------------------------------------------------------------------
-- CONSULTA 2: Ofertas Semilla Vigentes de los Productos Elegibles (1..3 Tiendas)
-- Lista el detalle de las ofertas que actualmente definen la identidad de los
-- productos seleccionados en Pipas, para cotejo de título, precio, stock y URL.
-- -----------------------------------------------------------------------------
WITH product_global_stores AS (
    SELECT
        o."productId",
        COUNT(DISTINCT o."storeId") AS total_stores_all
    FROM "Offer" o
    WHERE o."productId" IS NOT NULL
    GROUP BY o."productId"
)
SELECT
    o."productId" AS product_id,
    p."name" AS product_name,
    p."brandKey" AS product_brand_key,
    p."modelSlug" AS product_model_slug,
    o."id" AS seed_offer_id,
    s."slug" AS store_slug,
    o."title" AS offer_title,
    o."price" AS offer_price,
    o."inStock" AS in_stock,
    o."url" AS offer_url,
    o."lastSeenAt" AS last_seen_at,
    COUNT(*) OVER() AS total_count_seed_offers
FROM "Offer" o
JOIN "Product" p ON o."productId" = p."id"
JOIN "Store" s ON o."storeId" = s."id"
JOIN product_global_stores pgs ON p."id" = pgs."productId"
WHERE p."category" = 'Pipas'
  AND pgs.total_stores_all BETWEEN 1 AND 3
  AND s."enabled" = true
ORDER BY
    o."productId" ASC,
    s."slug" ASC,
    o."id" ASC
LIMIT 150;


-- -----------------------------------------------------------------------------
-- CONSULTA 3: Insumos de Revisión - Ofertas Huérfanas en Pipas de Tiendas Activas
-- Ofertas disponibles para vinculación dirigida (productId IS NULL).
-- Nunca se asignan masivamente; deben inspeccionarse una a una contra semillas.
-- -----------------------------------------------------------------------------
SELECT
    o."id" AS orphan_offer_id,
    s."slug" AS store_slug,
    s."name" AS store_name,
    o."title" AS offer_title,
    o."brandKey" AS offer_brand_key,
    o."modelKey" AS offer_model_key,
    o."price" AS price,
    o."inStock" AS in_stock,
    o."url" AS offer_url,
    o."lastSeenAt" AS last_seen_at,
    COUNT(*) OVER() AS total_count_orphan_offers
FROM "Offer" o
JOIN "Store" s ON o."storeId" = s."id"
WHERE o."productId" IS NULL
  AND o."category" = 'Pipas'
  AND s."enabled" = true
ORDER BY
    o."brandKey" NULLS LAST,
    o."modelKey" NULLS LAST,
    o."price" ASC,
    o."id" ASC
LIMIT 150;

-- -----------------------------------------------------------------------------
-- FINALIZACIÓN SEGURA: ROLLBACK INCONDICIONAL
-- -----------------------------------------------------------------------------
ROLLBACK;
