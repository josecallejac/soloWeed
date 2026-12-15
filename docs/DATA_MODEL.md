# Modelo De Datos

## Resumen

Prisma es la capa de datos sobre **PostgreSQL** (`provider = "postgresql"` en `prisma/schema.prisma`). El núcleo de catálogo y comparaciones sigue el flujo:

```text
Store -> Offer -> PriceHistory
             \
              -> Product opcional -> WebPushPriceAlert -> WebPushDelivery
```

El esquema actual declara **13 modelos** agrupados en tres dominios: catálogo, operación interna/analítica y alertas Web Push.

## Dominio De Catálogo

### Store
Representa un growshop externo monitoreado (6 tiendas habilitadas: Astro Growshop, Fumetas, Piranha, GrowBarato Chile, Kushbreak y Friendly Grow).

- Identifica el origen de ofertas (`slug`, `name`, `baseUrl`, `platform`, `enabled`).
- Almacena `shareToken` opcional (único) para informes B2B de solo lectura en `/precios/<token>`.

### Offer
Representa una oferta scrapeada desde una tienda.

Campos clave:
- Tienda asociada (`storeId`), producto curado opcional (`productId`).
- Identidad externa: `url` (única), `sourceId`, `sku`, `ean`.
- Clasificación y texto: `title`, `normalizedTitle`, `brand`, `brandKey`, `modelKey`, `category`, `sourceCategory`, `description`, `imageUrl`.
- Estado comercial: `price`, `originalPrice`, `currency` (`CLP`), `inStock`, `availability`, `enabled`, `lastSeenAt`.
- Índices clave: `(storeId, lastSeenAt)`, `(lastSeenAt)`, `(productId, storeId)`, `(category)`, `(brandKey)`, `(modelKey)`, `(ean)`.

Reglas:
- Una oferta puede existir sin `Product`.
- No debe apuntar a categorías, marcas, búsquedas ni paginaciones.
- Si cambia `price`, `originalPrice` o `inStock`, se registra una fila en `PriceHistory`.

### PriceHistory
Historial de cambios relevantes de una oferta (`offerId`, `price`, `originalPrice`, `inStock`, `recordedAt`).

- Índices: `(offerId, recordedAt)` y `(recordedAt)`.
- No crear filas repetidas si no cambió precio, precio original ni stock.

### Product
Representa un producto curado con identidad clara (`name`, `normalizedName`, `brand`, `brandKey`, `modelKey`, `modelSlug`, `category`, `imageUrl`, `shortDescription`, `updatedAt`).

- Clave pública única `@@unique([brandKey, modelSlug])`.
- Puede tener una o varias ofertas asociadas; los productos que alcanzan 4 o más tiendas quedan protegidos ("solo sumar" nuevas tiendas).
- Índice en `(updatedAt)` para consultas de comparaciones recientes y sitemap.

## Asociación Offer -> Product

`Offer.productId` es opcional.

Asociar cuando:
- la oferta corresponde claramente al producto
- marca/modelo/variante/tamaño son compatibles
- no hay conflicto de tips o atributos relevantes
- no hay outlier de precio que sugiera producto distinto

No asociar cuando:
- el match depende solo de palabras genéricas
- el precio sugiere otra escala de producto (ej. display vs unidad)
- hay conflicto de variante/tamaño/tips
- la categoría es dudosa sin señales fuertes

## Dominio Interno, Auth Y Analítica

### User
Cuenta administrativa interna (`email`, `passwordHash` con scrypt salt:hash hex de 64 bytes, `role`).

### Session
Sesión administrativa activa (`tokenHash` único, `userId`, `expiresAt`). `createSession` purga sesiones vencidas de forma best-effort y `signOut` revoca explícitamente la fila en BD.

### AuthRateLimit
Control atómico de intentos de login (`/interno/login`) por cuenta e IP (`key` PK, `scope`, `attempts`, `expiresAt`).

### OutboundClick
Registro server-side (best-effort) de clics salientes en `/ir/[offerId]` (`offerId`, `storeId`, `productId`, `createdAt`). Índices: `(storeId, createdAt)`, `(productId, createdAt)`, `(offerId)` y `(createdAt)`.

### MatchDecision
Decisiones humanas de revisión de pares en `/interno/matches` (`seedOfferId`, `candidateOfferId` únicos, `status`).

## Dominio De Alertas Web Push

### WebPushSubscription
Suscripción Web Push anónima por dispositivo (`endpointHash` único, `encryptedPayload` cifrado con AES-256-GCM, `managementTokenHash` único para cookie HttpOnly, `enabled`, `failureCount`, `lastSuccessAt`, `lastFailureAt`, `lastSeenAt`).

### WebPushPriceAlert
Objetivo de precio por dispositivo y producto (`subscriptionId`, `productId` únicos, `targetPrice`, `armed`, `crossingVersion`, `lastObservedPrice`, `lastObservedAt`, `lastTriggeredAt`, `enabled`).

### WebPushDelivery
Outbox transaccional de entregas Web Push (`alertId`, `crossingVersion` únicos, `observedPrice`, `storeName`, `status`, `attempts`, `lastError`, `nextAttemptAt`, `sentAt`).

### WebPushRun
Bitácora de corridas del runner de alertas (`startedAt`, `finishedAt`, `status`, contadores de suscripciones/alertas/páginas/notificaciones/errores).

## Operaciones Sobre Datos

- Migraciones controladas en producción (nunca durante deploy normal): `npx prisma migrate deploy` tras backup verificable.
- Snapshots portables JSON (`scripts/pg-snapshot.ts`): incluyen los 13 modelos y exigen `--confirm` (o `PG_SNAPSHOT_CONFIRM=1`) para restaurar dentro de una transacción.
- Scraping: `npm run scrape`.
- Curación: `npx tsx scripts/curate-comparable-products.ts --apply` (siempre respaldando antes con `scripts/protect-multistore-links.ts --save`).
- Backfill de marcas y modelos: `npm run brand:backfill` / `npm run model:backfill`.

## Prohibiciones

- No consultar ni editar respaldos SQLite históricos (`prisma/*.db`).
- No modificar archivos generados del cliente Prisma.
- No ejecutar `prisma migrate dev` ni recrear datos contra la base productiva.
- No modificar migraciones históricas ya aplicadas.
