import assert from "node:assert/strict";
import { describe, it, before, after } from "node:test";
import { PrismaClient } from "@prisma/client";
import {
  saveOffers,
  markOffersOutOfStock,
  type ScrapedOffer,
} from "../scripts/scrape";

/**
 * Suite de integración real con PostgreSQL para persistencia atómica de Offer + PriceHistory.
 *
 * REGLAS DE SEGURIDAD ESTRICTAS:
 * 1. Excluido por defecto en scripts/run-tests.mjs (no corre en npm run test).
 * 2. Omitido salvo que process.env.SCRAPE_PERSISTENCE_DB_TEST === "1".
 * 3. Si se activa, valida que la base sea PostgreSQL en loopback (127.0.0.1 o localhost)
 *    y que la base de datos sea estrictamente 'soloweed_history_qa'.
 *    Cualquier otra URL (incluyendo producción) arroja un error sanitizado sin exponer secretos
 *    y bloquea la ejecución SIN instanciar ni conectar PrismaClient.
 */
const isOptIn = process.env.SCRAPE_PERSISTENCE_DB_TEST === "1";
const describeOrSkip = isOptIn ? describe : describe.skip;

describeOrSkip("Scrape Persistence - PostgreSQL Integration Tests (Opt-in)", () => {
  let prisma: PrismaClient | undefined;

  const rawTimestamp = Date.now().toString(36).toLowerCase();
  const rawRand = Math.random().toString(36).slice(2, 8).toLowerCase();
  const RUN_ID = `qa_${rawTimestamp}_${rawRand}`.replace(/[^a-z0-9_]/g, "");

  // Nombres de identificadores SQL exclusivos por corrida: solo [a-z0-9_], máximo 63 chars en Postgres
  const CONTROL_TABLE = `_qa_flag_${RUN_ID}`;
  const TRIGGER_FN = `_qa_fn_${RUN_ID}`;
  const TRIGGER_NAME = `_qa_trg_${RUN_ID}`;

  const STORE_SLUG_PREFIX = `qa-store-${RUN_ID}-`;
  const PRODUCT_BRAND_KEY = `qa-brand-${RUN_ID}`;
  const OFFER_URL_PREFIX = `https://${RUN_ID}.soloweed.local/`;

  const stores: Array<{ id: number; slug: string }> = [];
  let product4StoresId = 0;

  // Registro progresivo de artefactos creados para cleanup seguro ante fallas parciales
  const createdState = {
    connected: false,
    storeIds: [] as number[],
    productId: null as number | null,
    controlTableCreated: false,
    triggerFunctionCreated: false,
    triggerCreated: false,
  };

  before(async () => {
    const rawUrl = process.env.SCRAPE_PERSISTENCE_DATABASE_URL ?? process.env.DATABASE_URL;
    if (!rawUrl) {
      throw new Error("SCRAPE_PERSISTENCE_DATABASE_URL o DATABASE_URL debe estar configurada");
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new Error("DATABASE_URL no es una URL parseable");
    }

    const isLoopback = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    const isPostgres = parsed.protocol === "postgresql:" || parsed.protocol === "postgres:";
    const dbName = parsed.pathname.replace(/^\//, "");
    const isAllowedQaDb = dbName === "soloweed_history_qa";

    if (!isLoopback || !isPostgres || !isAllowedQaDb) {
      const portPart = parsed.port ? `:${parsed.port}` : "";
      const sanitizedUrl = `${parsed.protocol}//${parsed.hostname}${portPart}/${dbName}`;
      throw new Error(
        `GUARD DE SEGURIDAD ACTIVADO: SCRAPE_PERSISTENCE_DB_TEST requiere exclusivamente PostgreSQL en loopback y base 'soloweed_history_qa'. Recibido: ${sanitizedUrl}`,
      );
    }

    prisma = new PrismaClient({
      datasources: {
        db: {
          url: rawUrl,
        },
      },
    });

    await prisma.$connect();
    createdState.connected = true;

    // 1. Crear 4 tiendas sintéticas aisladas para la corrida
    for (let i = 1; i <= 4; i += 1) {
      const store = await prisma.store.create({
        data: {
          name: `QA Store ${RUN_ID} ${i}`,
          slug: `${STORE_SLUG_PREFIX}${i}`,
          baseUrl: `https://store${i}-${RUN_ID}.example`,
          platform: "custom",
        },
      });
      stores.push({ id: store.id, slug: store.slug });
      createdState.storeIds.push(store.id);
    }

    // 2. Crear un producto sintético de 4 tiendas para validar preservación de identidad
    const product4Stores = await prisma.product.create({
      data: {
        name: "QA Bong 4 Tiendas Curado",
        normalizedName: "qa bong 4 tiendas curado",
        brandKey: PRODUCT_BRAND_KEY,
        modelKey: "curated-bong",
        modelSlug: "curated-bong",
        category: "Bongs",
      },
    });
    product4StoresId = product4Stores.id;
    createdState.productId = product4Stores.id;

    // 3. Crear tabla de control exclusiva por corrida y trigger PostgreSQL BEFORE INSERT.
    // En Prisma 6, cada llamada executeRawUnsafe debe contener exactamente UNA sentencia SQL.
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS ${CONTROL_TABLE} (
        id int PRIMARY KEY,
        fail_active boolean NOT NULL
      );
    `);
    createdState.controlTableCreated = true;

    await prisma.$executeRawUnsafe(`
      INSERT INTO ${CONTROL_TABLE} (id, fail_active)
      VALUES (1, false)
      ON CONFLICT (id) DO UPDATE SET fail_active = false;
    `);

    await prisma.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION ${TRIGGER_FN}()
      RETURNS TRIGGER AS $$
      DECLARE
        v_offer_url text;
        v_fail_active boolean;
      BEGIN
        SELECT fail_active INTO v_fail_active
        FROM ${CONTROL_TABLE}
        WHERE id = 1;

        IF v_fail_active IS TRUE THEN
          SELECT url INTO v_offer_url FROM "Offer" WHERE id = NEW."offerId";
          IF v_offer_url LIKE '${OFFER_URL_PREFIX}%' THEN
            RAISE EXCEPTION 'Simulated PriceHistory insert failure in PostgreSQL trigger for %', v_offer_url;
          END IF;
        END IF;

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);
    createdState.triggerFunctionCreated = true;

    await prisma.$executeRawUnsafe(`
      DROP TRIGGER IF EXISTS ${TRIGGER_NAME} ON "PriceHistory";
    `);

    await prisma.$executeRawUnsafe(`
      CREATE TRIGGER ${TRIGGER_NAME}
      BEFORE INSERT ON "PriceHistory"
      FOR EACH ROW
      EXECUTE FUNCTION ${TRIGGER_FN}();
    `);
    createdState.triggerCreated = true;
  });

  after(async () => {
    if (!prisma || !createdState.connected) {
      return;
    }

    try {
      if (createdState.triggerCreated) {
        try {
          await prisma.$executeRawUnsafe(
            `DROP TRIGGER IF EXISTS ${TRIGGER_NAME} ON "PriceHistory";`,
          );
        } catch {
          // Ignorar si ya fue removido
        }
      }

      if (createdState.triggerFunctionCreated) {
        try {
          await prisma.$executeRawUnsafe(
            `DROP FUNCTION IF EXISTS ${TRIGGER_FN}();`,
          );
        } catch {
          // Ignorar si ya fue removida
        }
      }

      if (createdState.controlTableCreated) {
        try {
          await prisma.$executeRawUnsafe(
            `DROP TABLE IF EXISTS ${CONTROL_TABLE};`,
          );
        } catch {
          // Ignorar si ya fue removida
        }
      }

      // Limpiar únicamente fixtures generados por esta corrida, por URLs e IDs registrados
      try {
        await prisma.priceHistory.deleteMany({
          where: { offer: { url: { startsWith: OFFER_URL_PREFIX } } },
        });
      } catch {
        // Continuar con los siguientes cleanup
      }

      try {
        await prisma.offer.deleteMany({
          where: { url: { startsWith: OFFER_URL_PREFIX } },
        });
      } catch {
        // Continuar
      }

      if (createdState.productId !== null) {
        try {
          await prisma.product.deleteMany({
            where: { id: createdState.productId },
          });
        } catch {
          // Continuar
        }
      }

      if (createdState.storeIds.length > 0) {
        try {
          await prisma.store.deleteMany({
            where: { id: { in: createdState.storeIds } },
          });
        } catch {
          // Continuar
        }
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  it("rolls back saveOffers on batch with [EXISTING, NEW] when PriceHistory insert fails via PostgreSQL trigger", async () => {
    if (!prisma) throw new Error("Prisma client no inicializado");

    const storeId = stores[0].id;
    const existingUrl = `${OFFER_URL_PREFIX}existing-offer-1`;
    const newUrl = `${OFFER_URL_PREFIX}brand-new-offer-1`;

    // 1. Preparar estado previo: oferta existente con 1 historial inicial
    const initialOffer: ScrapedOffer = {
      url: existingUrl,
      title: "QA Bong Existente",
      normalizedTitle: "qa bong existente",
      category: "Bongs",
      price: 20000,
      originalPrice: 25000,
      currency: "CLP",
      inStock: true,
    };
    await saveOffers(storeId, [initialOffer], prisma);

    const beforeState = await prisma.offer.findUniqueOrThrow({
      where: { url: existingUrl },
      include: { histories: true },
    });
    assert.equal(beforeState.price, 20000);
    assert.equal(beforeState.histories.length, 1);
    const beforeLastSeenAt = beforeState.lastSeenAt;

    // 2. Activar modo de fallo en el trigger PostgreSQL (sentencia individual segura)
    await prisma.$executeRawUnsafe(
      `UPDATE ${CONTROL_TABLE} SET fail_active = true WHERE id = 1;`,
    );

    // 3. Intentar guardar lote: existente con cambio de precio y nueva
    const existingUpdated: ScrapedOffer = {
      url: existingUrl,
      title: "QA Bong Existente Modificado",
      normalizedTitle: "qa bong existente modificado",
      category: "Bongs",
      price: 15000,
      originalPrice: 18000,
      currency: "CLP",
      inStock: true,
    };
    const brandNewOffer: ScrapedOffer = {
      url: newUrl,
      title: "QA Bong Brand New",
      normalizedTitle: "qa bong brand new",
      category: "Bongs",
      price: 35000,
      originalPrice: 40000,
      currency: "CLP",
      inStock: true,
    };

    await assert.rejects(
      async () => {
        if (!prisma) throw new Error("Prisma client no inicializado");
        await saveOffers(storeId, [existingUpdated, brandNewOffer], prisma);
      },
      (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        return message.includes("Simulated PriceHistory insert failure");
      },
    );

    // 4. Verificar que se ejecutó rollback completo en PostgreSQL:
    // - Oferta existente conserva precio, originalPrice, inStock y lastSeenAt previo
    // - Historial de la existente permanece intacto (solo 1 fila)
    // - Oferta nueva jamás se confirmó en la BD
    const afterExisting = await prisma.offer.findUniqueOrThrow({
      where: { url: existingUrl },
      include: { histories: true },
    });
    assert.equal(afterExisting.price, 20000, "El precio previo debe permanecer inalterado tras rollback");
    assert.equal(afterExisting.originalPrice, 25000, "originalPrice debe permanecer inalterado");
    assert.equal(afterExisting.inStock, true, "El stock debe permanecer intacto");
    assert.equal(
      afterExisting.lastSeenAt.getTime(),
      beforeLastSeenAt.getTime(),
      "lastSeenAt no debe rejuvenecerse tras un rollback",
    );
    assert.equal(afterExisting.histories.length, 1, "No debe haberse insertado ningún historial nuevo");

    const afterNew = await prisma.offer.findUnique({
      where: { url: newUrl },
    });
    assert.equal(afterNew, null, "La oferta nueva no debe existir en la BD tras el rollback");
  });

  it("rolls back markOffersOutOfStock when PriceHistory insert fails via PostgreSQL trigger", async () => {
    if (!prisma) throw new Error("Prisma client no inicializado");

    const storeId = stores[0].id;
    const stockUrl = `${OFFER_URL_PREFIX}stock-test-offer`;

    // Desactivar trigger para preparar estado
    await prisma.$executeRawUnsafe(
      `UPDATE ${CONTROL_TABLE} SET fail_active = false WHERE id = 1;`,
    );

    const activeOffer: ScrapedOffer = {
      url: stockUrl,
      title: "QA Oferta para Stock",
      normalizedTitle: "qa oferta para stock",
      category: "Bongs",
      price: 18000,
      currency: "CLP",
      inStock: true,
    };
    await saveOffers(storeId, [activeOffer], prisma);

    const beforeStockState = await prisma.offer.findUniqueOrThrow({
      where: { url: stockUrl },
      include: { histories: true },
    });
    assert.equal(beforeStockState.inStock, true);
    assert.equal(beforeStockState.histories.length, 1);
    const beforeStockLastSeenAt = beforeStockState.lastSeenAt;

    // Activar trigger de fallo
    await prisma.$executeRawUnsafe(
      `UPDATE ${CONTROL_TABLE} SET fail_active = true WHERE id = 1;`,
    );

    await assert.rejects(
      async () => {
        if (!prisma) throw new Error("Prisma client no inicializado");
        await markOffersOutOfStock([beforeStockState.id], prisma);
      },
      (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        return message.includes("Simulated PriceHistory insert failure");
      },
    );

    // Verificar rollback completo: inStock permanece true, lastSeenAt inalterado, sin nuevo historial
    const afterStockState = await prisma.offer.findUniqueOrThrow({
      where: { id: beforeStockState.id },
      include: { histories: true },
    });
    assert.equal(afterStockState.inStock, true, "inStock debe seguir siendo true tras rollback");
    assert.equal(
      afterStockState.lastSeenAt.getTime(),
      beforeStockLastSeenAt.getTime(),
      "lastSeenAt debe permanecer idéntico tras rollback",
    );
    assert.equal(afterStockState.histories.length, 1, "No debe registrarse historial de out-of-stock fallido");
  });

  it("commits normally with trigger deactivated, avoids duplicates on repeat, and preserves 4-store product links and category override", async () => {
    if (!prisma) throw new Error("Prisma client no inicializado");

    // Desactivar trigger de fallo
    await prisma.$executeRawUnsafe(
      `UPDATE ${CONTROL_TABLE} SET fail_active = false WHERE id = 1;`,
    );

    const storeId = stores[0].id;
    const testUrl = `${OFFER_URL_PREFIX}normal-commit-test`;

    const offer: ScrapedOffer = {
      url: testUrl,
      title: "QA Oferta Normal",
      normalizedTitle: "qa oferta normal",
      category: "Bongs",
      price: 25000,
      originalPrice: 30000,
      currency: "CLP",
      inStock: true,
    };

    // 1. Guardar oferta y comprobar commit normal
    await saveOffers(storeId, [offer], prisma);

    const savedOffer = await prisma.offer.findUniqueOrThrow({
      where: { url: testUrl },
      include: { histories: true },
    });
    assert.equal(savedOffer.price, 25000);
    assert.equal(savedOffer.histories.length, 1);

    // 2. Repetir guardado idéntico: comprobar que no duplica historial
    await saveOffers(storeId, [offer], prisma);
    const repeatedOffer = await prisma.offer.findUniqueOrThrow({
      where: { url: testUrl },
      include: { histories: true },
    });
    assert.equal(
      repeatedOffer.histories.length,
      1,
      "Repetir guardado sin cambios no debe añadir registros a PriceHistory",
    );

    // 3. Probar preservación de Product con 4 tiendas sintéticas y category override
    const fourStoreOfferUrls: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      const store = stores[i];
      const storeUrl = `${OFFER_URL_PREFIX}product4stores-item-${i + 1}`;
      fourStoreOfferUrls.push(storeUrl);

      // Crear oferta vinculada inicialmente al producto curado de 4 tiendas
      await prisma.offer.create({
        data: {
          storeId: store.id,
          productId: product4StoresId,
          url: storeUrl,
          title: `QA Oferta 4 Tiendas Tienda ${i + 1}`,
          normalizedTitle: `qa oferta 4 tiendas tienda ${i + 1}`,
          category: "Bongs",
          price: 20000 + i * 1000,
          currency: "CLP",
          inStock: true,
          lastSeenAt: new Date(),
        },
      });
    }

    // Ejecutar saveOffers con category diferente ("Pipas" en vez de "Bongs") para probar override
    for (let i = 0; i < 4; i += 1) {
      const store = stores[i];
      const storeUrl = fourStoreOfferUrls[i];
      const updatedOffer: ScrapedOffer = {
        url: storeUrl,
        title: `QA Oferta 4 Tiendas Actualizada ${i + 1}`,
        normalizedTitle: `qa oferta 4 tiendas actualizada ${i + 1}`,
        category: "Pipas", // Diferente de Bongs: debe sobreescribirse con la categoría del producto
        price: 19000 + i * 1000,
        currency: "CLP",
        inStock: true,
      };
      await saveOffers(store.id, [updatedOffer], prisma);
    }

    // Verificar que todas las 4 ofertas conservan su productId, category y no se desvinculan
    const verifiedOffers = await prisma.offer.findMany({
      where: { url: { in: fourStoreOfferUrls } },
      include: { product: true },
    });

    assert.equal(verifiedOffers.length, 4, "Las 4 ofertas deben existir");
    for (const off of verifiedOffers) {
      assert.equal(
        off.productId,
        product4StoresId,
        `La oferta ${off.url} debe conservar su vinculación con el producto de 4 tiendas`,
      );
      assert.equal(
        off.category,
        "Bongs",
        `La categoría de la oferta ${off.url} debe seguir siendo 'Bongs' por override del producto curado, ignorando 'Pipas' del input`,
      );
      assert.ok(off.product, "El producto vinculado debe existir");
      assert.equal(off.product.brandKey, PRODUCT_BRAND_KEY);
      assert.equal(off.product.modelSlug, "curated-bong");
    }
  });
});
