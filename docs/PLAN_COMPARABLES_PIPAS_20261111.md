# Plan de Auditoría y Ampliación de Comparables: Categoría Pipas

- **Documento**: `docs/PLAN_COMPARABLES_PIPAS_20261111.md`
- **Tarea**: `SOLOWEED-COMPARABLES-R1`
- **Fecha**: 2026-11-11
- **Ejecutor**: Gemini 3.8 Flash High (vía Antigravity CLI)
- **Orquestador / Revisor**: Codex
- **Directorio de Trabajo (`cwd`)**: `E:/soloWeed`
- **Estado**: Preparación revisable — **ESTRICTAMENTE DOCUMENTAL Y DE SOLO LECTURA**

---

## 1. Contexto Operativo y Estado de Autorizaciones

Tras la aprobación por parte del usuario de las recomendaciones técnicas de QA (estabilización de selectores E2E y fixtures sintéticos en `SOLOWEED-QA-R1/R2`), se definió como siguiente hito técnico avanzar en la **ampliación de productos comparables en la categoría `Pipas`**.

### Restricciones Críticas de la Tarea Actual
1. **Sin autorización de base de datos viva**: Codex y las reglas de orquestación establecen que no se autorizan accesos, consultas ni mutaciones sobre la base de datos PostgreSQL de producción en esta fase preparatoria.
2. **Alcance estrictamente documental**:
   - No se ejecutan comandos de scraping (`npm run scrape`).
   - No se ejecuta curación masiva ni scripts de matching (`curate-comparable-products.ts`).
   - No se ejecutan scripts de respaldo que consulten datos (`protect-multistore-links.ts`).
   - No se ejecutan consultas interactivas ni scripts SQL contra la base de datos activa.
   - No se ejecutan `npm run build`, `npm run test` ni suites de integración, dado que no existen cambios en el código de la aplicación.
3. **Archivos permitidos y aislados**:
   - `docs/PLAN_COMPARABLES_PIPAS_20261111.md` (este documento).
   - `docs/qa/pipas-audit-readonly.sql` (propuesta de consulta SQL de solo lectura).
   - Ningún otro archivo del repositorio ha sido alterado para respetar el trabajo paralelo de otros ejecutores en app, tests y documentación compartida.

---

## 2. Principios Rectores y Reglas de Negocio en Pipas

Cualquier futura ampliación del catálogo en `Pipas` debe cumplir estrictamente las reglas canónicas establecidas en [AGENTS.md](../AGENTS.md) y [docs/MATCHING_AND_SLUGS.md](MATCHING_AND_SLUGS.md):

### A. Regla Estricta de Inmutabilidad (≥ 4 Tiendas)
- Los productos curados que ya cuentan con ofertas de 4 o más tiendas son **ESTRICTAMENTE INTOCABLES**.
- No se deben alterar sus enlaces, desvincular ofertas, reasignar identificadores ni modificar sus URLs públicas.
- **Exclusión previa obligatoria**: El cálculo de tiendas asociadas debe computarse sobre la totalidad de ofertas históricas del producto antes de filtrar por categoría o tiendas activas. Cualquier producto con ≥ 4 tiendas queda completamente fuera de este plan de trabajo.
- **Foco exclusivo**: Toda optimización se concentra exclusivamente en productos que actualmente cuentan con **1, 2 o 3 tiendas**.

### B. Prohibición de Reasignación de Ofertas Vinculadas
- Una oferta que ya tiene asignado un `productId` (`productId IS NOT NULL`) no puede ser movida o transferida a otro producto.
- Solo son elegibles como candidatos para nuevas vinculaciones las **ofertas huérfanas** (`productId IS NULL`) pertenecientes a tiendas habilitadas (`Store.enabled = true`).

### C. Criterios de Identidad en Pipas
A diferencia de categorías como `Papelillos` (gobernadas por longitud, variantes de color y presencia de tips), `Pipas` se rige por los siguientes vectores:
- **Priorizar**:
  1. **Marca real**: Fabricante verificado (ej. *Bonglab*, *Calvo Glass*, *RAW*, *Piecemaker*, *Grav*, etc.), normalizado según `src/lib/matching-constants.ts`.
  2. **Modelo o línea de producto**: Identificador concreto del diseño (ej. *Silicone Spoon*, *Classic Chillum*, *Sherlock Bubbler*, *Helix*).
  3. **Forma / Tipo estructural**: Cuchara (*spoon*), un tiro (*one-hitter* / *chillum*), *sherlock*, *bubbler*, *steamroller*.
  4. **Material constitutivo**: Vidrio borosilicato, pyrex, silicona de grado alimenticio, metal o madera.
  5. **Medidas críticas**: Longitud total (ej. 10 cm, 12 cm, 14 cm) o diámetro de quemador cuando diferencian referencias de catálogo.
- **Evitar y descartar**:
  - **Colores aleatorios**: No separar ni fusionar productos por color arbitrario a menos que el fabricante lo trate como variante comercial fija.
  - **Ruido de tienda**: Palabras promocionales ("oferta", "económica", "calidad premium", "growshop").
  - **Términos genéricos aislados**: Denominaciones vacías como "Pipa de vidrio" o "Pipa artesanal" sin marca ni modelo no constituyen un `Product`.
- **Regla estricta de empaque (Pack vs. Unidad)**:
  - Jamás vincular displays o cajas (ej. display 12u / 24u) con pipas individuales.
- **Diagnóstico visual vs. Decisión semántica**:
  - *"La imagen propone, el texto decide"*. La similitud por dHash o embeddings visuales solo sugiere pares candidatos. Ninguna vinculación puede aprobarse sin verificación textual de título, especificaciones y dimensiones.

### D. Estabilidad de URLs Públicas
- Formato aprobado: `/productos/<brandKey>/<modelSlug>`.
- Prohibido concatenar la categoría dentro de `modelSlug` o repetir `brandKey`.
- Los slugs existentes de productos no se renombran ni alteran.

---

## 3. Fases Operativas: Separación de Autorizaciones

Para garantizar la integridad de los datos en producción y la gobernanza de Codex/Usuario, el avance se divide en cuatro fases no superpuestas:

```
[FASE 1: Planificación y SQL] (R1 actual - Documental)
              │
              ▼ (Requiere autorización expresa del usuario para datos vivos)
[FASE 2: Auditoría de Solo Lectura] (Ejecución de SQL con BEGIN READ ONLY ... ROLLBACK)
              │
              ▼
[FASE 3: Revisión Manual Individual] (Inspección 1 a 1 de candidatos contra checklist)
              │
              ▼ (Requiere aprobación de pares evaluados)
[FASE 4: Vinculado Dirigido con Salvaguardas] (protect --save -> link dirigido -> protect --verify)
```

### Fase 1: Planificación y SQL de Solo Lectura (Fase Actual)
- Entrega de este plan y del script [docs/qa/pipas-audit-readonly.sql](qa/pipas-audit-readonly.sql).
- Cero interacción con el motor de base de datos.
- No se asumen números reales ni se inventan conteos en los reportes.

### Fase 2: Auditoría de Solo Lectura (Siguiente paso, tras autorización)
- El usuario o Codex autorizan la ejecución del script SQL de solo lectura contra la base de datos de SoloWeed.
- El script corre bajo una transacción `BEGIN TRANSACTION READ ONLY;` y finaliza con `ROLLBACK;`.
- Resultados esperados de la consulta:
  1. Conteo global de productos en `Pipas` agrupados por tiendas (1, 2, 3, ≥4 protegidas, 0).
  2. Lista de productos elegibles de 1, 2 y 3 tiendas con sus slugs y tiendas existentes.
  3. Lista de ofertas semilla asociadas a dichos productos (títulos, precios, URLs).
  4. Lista de ofertas huérfanas en `Pipas` de tiendas activas (`productId IS NULL`).

### Fase 3: Revisión Manual 1 a 1 de Candidatos
- Con los datos extraídos en Fase 2, se cotejan manualmente las ofertas huérfanas contra los productos semilla de 1..3 tiendas.
- Se descartan falsos positivos aplicando la matriz de comprobación de Pipas (material, forma, dimensiones, pack/unidad).
- Se genera un reporte con propuestas concretas de vinculación (ej. *Oferta ID 1234 de Astro Growshop vinculable a Product ID 567*).
- **Prohibido**: No cruzar todos contra todos ni declarar agrupaciones masivas. No prometer un crecimiento prefijado de productos comparables antes de evaluar la evidencia real.

### Fase 4: Vinculación Dirigida con Salvaguardas Obligatorias
Cuando las propuestas de la Fase 3 sean autorizadas para su aplicación en datos vivos:
1. **Respaldo preventivo obligatorio**:
   ```powershell
   npx tsx scripts/protect-multistore-links.ts --save
   ```
   *(Genera o actualiza `reports/protected-links.json` respaldando los productos con ≥ 3 tiendas).*
   > [!IMPORTANT]
   > Este comando conecta a PostgreSQL. **NO debe ejecutarse en las Fases 1, 2 o 3**. Solo procede al iniciar la fase de modificación de datos autorizada.
2. **Vinculación manual dirigida**:
   - Se crea un script dedicado tipo `scripts/link-pipas-ronda1-reviewed.ts`.
   - Cada actualización debe incluir salvaguarda estricta en el `WHERE`:
     ```ts
     // Ejemplo de patrón seguro:
     await prisma.offer.updateMany({
       where: { id: candidateOfferId, productId: null },
       data: { productId: targetProductId }
     });
     ```
   - No ejecutar `curate-comparable-products.ts` para aplicar estos cambios, pues desvincularía ofertas aprobadas.
3. **Verificación de integridad post-vinculación**:
   ```powershell
   npx tsx scripts/protect-multistore-links.ts --verify
   ```
   *(Valida que ningún producto protegido de ≥3 tiendas haya perdido ofertas o sufrido alteraciones).*
4. **Auditoría final**: Comprobación del nuevo número de tiendas comparables sin recurar.

---

## 4. Especificación Técnica de la Consulta SQL de Auditoría

El archivo [docs/qa/pipas-audit-readonly.sql](qa/pipas-audit-readonly.sql) ha sido diseñado con las siguientes garantías técnicas:

1. **Aislamiento transaccional**:
   ```sql
   BEGIN TRANSACTION READ ONLY;
   ...
   ROLLBACK;
   ```
   Garantiza que la sesión sea incapaz de persistir escrituras, incluso ante errores o comandos accidentales.
2. **Cómputo global de tiendas para excluir ≥ 4 tiendas**:
   Para evitar que un producto con 4 tiendas sea considerado eligible porque una tienda está deshabilitada o pertenece a otra categoría transitoria, se utiliza una CTE sobre `Offer`:
   ```sql
   WITH product_global_stores AS (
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
   ```
   El filtro subsiguiente aplica estrictamente:
   ```sql
   WHERE p."category" = 'Pipas'
     AND pgs.total_stores_all BETWEEN 1 AND 3
   ```
   Esto asegura una barrera infranqueable: ningún producto con 4 o más tiendas históricas será devuelto.
3. **Detección y prevención de truncamiento**:
   Para que la inspección sea manejable sin desbordar buffers, se utilizan límites prudentes (`LIMIT 100` y `LIMIT 150`) combinados con la función de ventana `COUNT(*) OVER()` (`total_count_eligible_products`, `total_count_seed_offers`, `total_count_orphan_offers`). De este modo, quien inspeccione el resultado sabe con certeza cuántas filas existen en total y si la vista ha sido truncada.
4. **Protección de datos y credenciales**:
   La consulta opera única y exclusivamente sobre las tablas `"Product"`, `"Offer"` y `"Store"`. No interactúa con `"User"`, `"Session"`, `"WebPushSubscription"` ni expone secretos del sistema.

---

## 5. Checklist de Validación para Revisión Individual (Fase 3)

Al momento de inspeccionar cada par candidato (Oferta Huérfana ↔ Producto Semilla de 1..3 Tiendas), se debe verificar afirmativamente cada punto:

| Criterio | Pregunta de Control | Criterio de Rechazo Inmediato |
| :--- | :--- | :--- |
| **Marca (`brandKey`)** | ¿Coincide la marca real o alias reconocido en `matching-constants.ts`? | Marcas diferentes o marcas comerciales de tiendas opuestas. |
| **Línea / Modelo** | ¿El modelo refiere a la misma línea de producto específica? | Nombres genéricos ambiguos ("Pipa 10cm" vs "Pipa Pyrex"). |
| **Forma / Tipo** | ¿La forma física es idéntica (*spoon*, *chillum*, *sherlock*, etc.)? | Mezclar pipas de agua (*bubbler*) con pipas secas (*spoon*). |
| **Material** | ¿El material es equivalente (vidrio, silicona, pyrex, metal)? | Comparar pipa de silicona con pipa de borosilicato. |
| **Medidas / Tamaño** | ¿Las longitudes y dimensiones coinciden dentro del margen? | Tamaños dispares (ej. versión mini 7cm vs regular 14cm). |
| **Unidad vs Pack** | ¿Ambas ofertas comercializan exactamente una unidad suelta? | Mezclar displays/packs comerciales con pipas unitarias. |
| **Estado de Oferta** | ¿La oferta candidata tiene `productId IS NULL`? | Cualquier oferta que ya pertenezca a otro producto. |
| **Tienda Destino** | ¿La tienda de la oferta no está ya presente en el producto? | Duplicar ofertas de la misma tienda en un producto sin variantes. |

---

## 6. Entregables y Próximos Pasos

1. **Estado actual (R1)**:
   - [x] Plan de trabajo formal completado: `docs/PLAN_COMPARABLES_PIPAS_20261111.md`.
   - [x] Script de auditoría de solo lectura listo para autorización: `docs/qa/pipas-audit-readonly.sql`.
   - [x] Cero mutaciones en código fuente, catálogo o base de datos.
2. **Acción requerida para avanzar**:
   - El usuario y/o Codex deben revisar el plan y, cuando lo consideren oportuno, autorizar la **Fase 2 de Auditoría de Solo Lectura** mediante la ejecución del script SQL o su equivalente TypeScript en modo lectura.
   - En ningún caso se procederá a vincular ofertas ni a consultar la base productiva sin esa autorización explícita.

---

## 7. Validacion Tecnica de la Consulta SQL y Precisiones de Alcance

- **Validacion Sintactica y Transaccional**: La consulta [docs/qa/pipas-audit-readonly.sql](qa/pipas-audit-readonly.sql) fue validada exclusivamente sobre la base efimera de QA (`pipas-sql-qa-review.log`). Ejecuto `BEGIN READ ONLY` y `ROLLBACK` correctamente, arrojando `(0 rows)` debido a que el seed de QA no contiene ofertas en la categoria `Pipas`. No se ejecuto sobre produccion ni se obtuvieron candidatos reales.
- **Semantica de los Conteos**: Los conteos de tiendas de la consulta reflejan las ofertas **actualmente asociadas** en la base de datos (incluidas tiendas deshabilitadas para blindar la regla estricta de inmutabilidad de ≥4 tiendas); la consulta no reconstruye el historial temporal de membresia.
- **Condicion Operativa**: La lectura sobre la base de produccion permanece estrictamente **pendiente de autorizacion**. La futura fase de vinculacion se ejecutara de forma dirigida e independiente con guardas protegidos (`protect-multistore-links.ts`), sin proponer ni aplicar numeros estimados o inventados.
