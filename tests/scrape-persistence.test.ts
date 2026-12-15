import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import {
  saveOffers,
  saveOffer,
  markOffersOutOfStock,
  runSerializableTransaction,
  isSerializationConflict,
  type ScrapedOffer,
  type ScrapePersistenceClient,
} from "../scripts/scrape";

type MockOfferRecord = {
  id: number;
  storeId: number;
  productId: number | null;
  url: string;
  sourceId?: string | null;
  sku?: string | null;
  ean?: string | null;
  title: string;
  normalizedTitle: string;
  brand?: string | null;
  brandKey?: string | null;
  category: string;
  sourceCategory?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  price: number;
  originalPrice: number | null;
  currency: string;
  inStock: boolean;
  availability?: string | null;
  lastSeenAt: Date;
  product?: { category: string } | null;
  histories?: MockHistoryRecord[];
};

type MockHistoryRecord = {
  id: number;
  offerId: number;
  price: number;
  originalPrice: number | null;
  inStock: boolean;
  recordedAt: Date;
};

type TransactionOptions = {
  isolationLevel?: Prisma.TransactionIsolationLevel;
  maxWait?: number;
  timeout?: number;
};

type AttemptMetrics = {
  reads: number;
  upserts: number;
  updateManys: number;
  historyWrites: number;
};

type MockClientOptions = {
  initialOffers?: MockOfferRecord[];
  initialHistories?: MockHistoryRecord[];
  failOnAttempt?: (attempt: number) => Error | null;
  failOnPriceHistoryCreateMany?: Error | null;
  failOnOfferUpsert?: ((url: string) => Error | null) | null;
  afterWritesHook?: (
    attempt: number,
    workingCopy: { offers: Map<number, MockOfferRecord>; histories: MockHistoryRecord[] },
  ) => void;
};

function cloneOffer(o: MockOfferRecord): MockOfferRecord {
  return {
    ...o,
    lastSeenAt: new Date(o.lastSeenAt.getTime()),
    product: o.product ? { ...o.product } : null,
  };
}

function cloneHistory(h: MockHistoryRecord): MockHistoryRecord {
  return { ...h, recordedAt: new Date(h.recordedAt.getTime()) };
}

function createP2034ConflictError(message = "Serialization conflict (P2034)") {
  const error = new Error(message) as Error & { code?: string };
  error.code = "P2034";
  return error;
}

/**
 * Doble de prueba en memoria para persistencia de scraper.
 * NOTA: Este doble valida la orquestación transaccional de la aplicación,
 * semántica de rollback y lógica de reintento ante P2034. No reemplaza
 * ni prueba el comportamiento del motor real de PostgreSQL (el cual se
 * valida en la suite de integración correspondiente).
 */
function createMockPrismaClient(options: MockClientOptions = {}) {
  let committedOffers = new Map<number, MockOfferRecord>();
  let committedOffersByUrl = new Map<string, MockOfferRecord>();
  let committedHistories: MockHistoryRecord[] = [];

  let nextOfferId = 100;
  let nextHistoryId = 1000;
  let transactionAttempts = 0;
  let lastTransactionOptions: TransactionOptions | undefined;
  const metricsByAttempt: AttemptMetrics[] = [];

  if (options.initialOffers) {
    for (const offer of options.initialOffers) {
      const cloned = cloneOffer(offer);
      committedOffers.set(cloned.id, cloned);
      committedOffersByUrl.set(cloned.url, cloned);
      if (cloned.id >= nextOfferId) nextOfferId = cloned.id + 1;
    }
  }

  if (options.initialHistories) {
    for (const h of options.initialHistories) {
      const cloned = cloneHistory(h);
      committedHistories.push(cloned);
      if (cloned.id >= nextHistoryId) nextHistoryId = cloned.id + 1;
    }
  }

  const client: ScrapePersistenceClient & {
    getCommittedOffers: () => MockOfferRecord[];
    getCommittedHistories: () => MockHistoryRecord[];
    getTransactionAttempts: () => number;
    getLastTransactionOptions: () => TransactionOptions | undefined;
    getAttemptMetrics: (attemptIndex: number) => AttemptMetrics | undefined;
    mutateCommittedOffer: (id: number, mutate: (o: MockOfferRecord) => void) => void;
    addCommittedHistory: (record: Omit<MockHistoryRecord, "id" | "recordedAt">) => void;
  } = {
    getCommittedOffers: () => [...committedOffers.values()].map(cloneOffer),
    getCommittedHistories: () => committedHistories.map(cloneHistory),
    getTransactionAttempts: () => transactionAttempts,
    getLastTransactionOptions: () => lastTransactionOptions,
    getAttemptMetrics: (idx: number) => metricsByAttempt[idx],
    mutateCommittedOffer: (id: number, mutate: (o: MockOfferRecord) => void) => {
      const existing = committedOffers.get(id);
      if (existing) {
        mutate(existing);
        committedOffersByUrl.set(existing.url, existing);
      }
    },
    addCommittedHistory: (record) => {
      committedHistories.push({
        id: nextHistoryId++,
        offerId: record.offerId,
        price: record.price,
        originalPrice: record.originalPrice,
        inStock: record.inStock,
        recordedAt: new Date(),
      });
    },

    $transaction: async <T>(
      action: (tx: Prisma.TransactionClient) => Promise<T>,
      txOptions?: TransactionOptions,
    ): Promise<T> => {
      transactionAttempts += 1;
      const attemptNum = transactionAttempts;
      lastTransactionOptions = txOptions;

      const currentMetrics: AttemptMetrics = {
        reads: 0,
        upserts: 0,
        updateManys: 0,
        historyWrites: 0,
      };
      metricsByAttempt.push(currentMetrics);

      if (options.failOnAttempt) {
        const injectedError = options.failOnAttempt(attemptNum);
        if (injectedError) {
          throw injectedError;
        }
      }

      // Copia de trabajo aislada para la transacción interactiva
      const txOffersById = new Map<number, MockOfferRecord>();
      for (const [id, o] of committedOffers.entries()) {
        txOffersById.set(id, cloneOffer(o));
      }
      const txOffersByUrl = new Map<string, MockOfferRecord>();
      for (const o of txOffersById.values()) {
        txOffersByUrl.set(o.url, o);
      }
      const txHistories = committedHistories.map(cloneHistory);

      const tx = {
        offer: {
          findMany: async (args?: Prisma.OfferFindManyArgs): Promise<MockOfferRecord[]> => {
            currentMetrics.reads += 1;
            let results = [...txOffersById.values()];

            const urlWhere = args?.where?.url;
            if (urlWhere && typeof urlWhere === "object" && "in" in urlWhere && Array.isArray(urlWhere.in)) {
              const urlSet = new Set(urlWhere.in);
              results = results.filter((o) => urlSet.has(o.url));
            }

            const idWhere = args?.where?.id;
            if (idWhere && typeof idWhere === "object" && "in" in idWhere && Array.isArray(idWhere.in)) {
              const idSet = new Set(idWhere.in);
              results = results.filter((o) => idSet.has(o.id));
            }

            return results.map((o) => {
              const clone = cloneOffer(o);
              if (args?.include?.product) {
                clone.product = o.product ?? null;
              }
              if (args?.include?.histories) {
                const takeCount =
                  typeof args.include.histories === "object" &&
                  "take" in args.include.histories &&
                  typeof args.include.histories.take === "number"
                    ? args.include.histories.take
                    : 1;
                const matched = txHistories
                  .filter((h) => h.offerId === o.id)
                  .sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime())
                  .slice(0, takeCount)
                  .map(cloneHistory);
                clone.histories = matched;
              }
              return clone;
            });
          },
          upsert: async (args: Prisma.OfferUpsertArgs): Promise<MockOfferRecord> => {
            currentMetrics.upserts += 1;
            const targetUrl = args.where.url;
            if (!targetUrl) {
              throw new Error("Missing args.where.url in mock upsert");
            }
            if (options.failOnOfferUpsert) {
              const err = options.failOnOfferUpsert(targetUrl);
              if (err) throw err;
            }
            const existing = txOffersByUrl.get(targetUrl);
            if (existing) {
              Object.assign(existing, args.update);
              return cloneOffer(existing);
            } else {
              const createData = args.create as unknown as Omit<MockOfferRecord, "id">;
              const newOffer: MockOfferRecord = {
                id: nextOfferId++,
                ...createData,
                lastSeenAt: createData.lastSeenAt ?? new Date(),
              };
              txOffersById.set(newOffer.id, newOffer);
              txOffersByUrl.set(newOffer.url, newOffer);
              return cloneOffer(newOffer);
            }
          },
          updateMany: async (args: Prisma.OfferUpdateManyArgs): Promise<Prisma.BatchPayload> => {
            currentMetrics.updateManys += 1;
            const idFilter = args.where?.id;
            const idList =
              idFilter && typeof idFilter === "object" && "in" in idFilter && Array.isArray(idFilter.in)
                ? idFilter.in
                : [];
            const ids = new Set(idList);
            let count = 0;
            for (const [id, o] of txOffersById.entries()) {
              if (ids.has(id)) {
                Object.assign(o, args.data);
                count += 1;
              }
            }
            return { count };
          },
        },
        priceHistory: {
          createMany: async (args: Prisma.PriceHistoryCreateManyArgs): Promise<Prisma.BatchPayload> => {
            currentMetrics.historyWrites += 1;
            if (options.failOnPriceHistoryCreateMany) {
              throw options.failOnPriceHistoryCreateMany;
            }
            const items = Array.isArray(args.data) ? args.data : [args.data];
            for (const item of items) {
              if (
                typeof item === "object" &&
                item !== null &&
                "offerId" in item &&
                "price" in item &&
                "inStock" in item
              ) {
                txHistories.push({
                  id: nextHistoryId++,
                  offerId: Number(item.offerId),
                  price: Number(item.price),
                  originalPrice:
                    item.originalPrice !== undefined && item.originalPrice !== null
                      ? Number(item.originalPrice)
                      : null,
                  inStock: Boolean(item.inStock),
                  recordedAt: new Date(),
                });
              }
            }
            return { count: items.length };
          },
        },
      } as unknown as Prisma.TransactionClient;

      try {
        const result = await action(tx);

        if (options.afterWritesHook) {
          options.afterWritesHook(attemptNum, { offers: txOffersById, histories: txHistories });
        }

        // Commit exitoso: transferir copia de trabajo al estado confirmado
        committedOffers = txOffersById;
        committedOffersByUrl = txOffersByUrl;
        committedHistories = txHistories;
        return result;
      } catch (err) {
        // Rollback: copia de trabajo descartada por completo
        throw err;
      }
    },
  };

  return client;
}

function sampleOffer(overrides: Partial<ScrapedOffer> = {}): ScrapedOffer {
  return {
    url: "https://store.example/products/bong-glass",
    title: "Bong de Vidrio 30cm",
    normalizedTitle: "bong de vidrio 30cm",
    brand: "Calvo Glass",
    brandKey: "calvo-glass",
    category: "Bongs",
    price: 25000,
    originalPrice: 30000,
    currency: "CLP",
    inStock: true,
    ...overrides,
  };
}

describe("Scrape Persistence - Unit Tests with In-Memory Double", () => {
  it("creates offer and initial price history atomically for a new offer", async () => {
    const mock = createMockPrismaClient();
    const offer = sampleOffer();

    await saveOffers(1, [offer], mock);

    const offers = mock.getCommittedOffers();
    const histories = mock.getCommittedHistories();

    assert.equal(offers.length, 1);
    assert.equal(offers[0].url, offer.url);
    assert.equal(offers[0].price, 25000);
    assert.equal(offers[0].storeId, 1);

    assert.equal(histories.length, 1);
    assert.equal(histories[0].offerId, offers[0].id);
    assert.equal(histories[0].price, 25000);
    assert.equal(histories[0].originalPrice, 30000);
    assert.equal(histories[0].inStock, true);
  });

  it("creates new price history when price changes", async () => {
    const existingDate = new Date("2026-10-01T12:00:00Z");
    const mock = createMockPrismaClient({
      initialOffers: [
        {
          id: 1,
          storeId: 1,
          productId: null,
          url: "https://store.example/products/bong-glass",
          title: "Bong de Vidrio 30cm",
          normalizedTitle: "bong de vidrio 30cm",
          category: "Bongs",
          price: 25000,
          originalPrice: 30000,
          currency: "CLP",
          inStock: true,
          lastSeenAt: existingDate,
        },
      ],
      initialHistories: [
        {
          id: 10,
          offerId: 1,
          price: 25000,
          originalPrice: 30000,
          inStock: true,
          recordedAt: existingDate,
        },
      ],
    });

    const updated = sampleOffer({ price: 22000, originalPrice: 28000 });
    await saveOffers(1, [updated], mock);

    const offers = mock.getCommittedOffers();
    const histories = mock.getCommittedHistories();

    assert.equal(offers.length, 1);
    assert.equal(offers[0].price, 22000);
    assert.equal(offers[0].originalPrice, 28000);

    assert.equal(histories.length, 2);
    const latestHistory = histories[histories.length - 1];
    assert.equal(latestHistory.price, 22000);
    assert.equal(latestHistory.originalPrice, 28000);
    assert.equal(latestHistory.inStock, true);
  });

  it("creates new price history when ONLY originalPrice changes, and does not duplicate on repeat", async () => {
    const existingDate = new Date("2026-10-01T12:00:00Z");
    const mock = createMockPrismaClient({
      initialOffers: [
        {
          id: 1,
          storeId: 1,
          productId: null,
          url: "https://store.example/products/bong-glass",
          title: "Bong de Vidrio 30cm",
          normalizedTitle: "bong de vidrio 30cm",
          category: "Bongs",
          price: 25000,
          originalPrice: 30000,
          currency: "CLP",
          inStock: true,
          lastSeenAt: existingDate,
        },
      ],
      initialHistories: [
        {
          id: 10,
          offerId: 1,
          price: 25000,
          originalPrice: 30000,
          inStock: true,
          recordedAt: existingDate,
        },
      ],
    });

    // Cambiar SOLO originalPrice (precio y stock idénticos)
    const offerOriginalPriceChanged = sampleOffer({
      price: 25000,
      originalPrice: 27000,
    });
    await saveOffers(1, [offerOriginalPriceChanged], mock);

    const historiesAfterFirst = mock.getCommittedHistories();
    assert.equal(historiesAfterFirst.length, 2, "Debe registrar un nuevo historial al cambiar originalPrice");
    assert.equal(historiesAfterFirst[1].originalPrice, 27000);

    // Repetición idéntica: no debe duplicar historial
    await saveOffers(1, [offerOriginalPriceChanged], mock);
    const historiesAfterSecond = mock.getCommittedHistories();
    assert.equal(historiesAfterSecond.length, 2, "Repetir oferta idéntica no debe generar historiales duplicados");
  });

  it("does not create a new price history row when only metadata changes", async () => {
    const existingDate = new Date("2026-10-01T12:00:00Z");
    const mock = createMockPrismaClient({
      initialOffers: [
        {
          id: 1,
          storeId: 1,
          productId: null,
          url: "https://store.example/products/bong-glass",
          title: "Bong de Vidrio 30cm Antiguo",
          normalizedTitle: "bong de vidrio 30cm antiguo",
          category: "Bongs",
          price: 25000,
          originalPrice: 30000,
          currency: "CLP",
          inStock: true,
          lastSeenAt: existingDate,
        },
      ],
      initialHistories: [
        {
          id: 10,
          offerId: 1,
          price: 25000,
          originalPrice: 30000,
          inStock: true,
          recordedAt: existingDate,
        },
      ],
    });

    const offerWithMetadataChange = sampleOffer({
      title: "Bong de Vidrio 30cm Nuevo Titulo",
      description: "Nueva descripcion detallada",
    });

    await saveOffers(1, [offerWithMetadataChange], mock);

    const offers = mock.getCommittedOffers();
    const histories = mock.getCommittedHistories();

    assert.equal(offers.length, 1);
    assert.equal(offers[0].title, "Bong de Vidrio 30cm Nuevo Titulo");
    assert.equal(offers[0].description, "Nueva descripcion detallada");
    assert.equal(histories.length, 1);
    assert.equal(histories[0].id, 10);
  });

  it("aborts offer upsert and commits nothing if price history creation fails", async () => {
    const mock = createMockPrismaClient({
      failOnPriceHistoryCreateMany: new Error("DB crash during priceHistory.createMany"),
    });

    const offer = sampleOffer();

    await assert.rejects(
      async () => {
        await saveOffers(1, [offer], mock);
      },
      { message: "DB crash during priceHistory.createMany" },
    );

    assert.equal(mock.getCommittedOffers().length, 0);
    assert.equal(mock.getCommittedHistories().length, 0);
  });

  it("rolls back batch with [NUEVA, EXISTENTE] on history failure preserving existing real values", async () => {
    const originalDate = new Date("2026-10-01T10:00:00Z");
    const mock = createMockPrismaClient({
      initialOffers: [
        {
          id: 50,
          storeId: 1,
          productId: null,
          url: "https://store.example/existing",
          title: "Oferta Existente Previa",
          normalizedTitle: "oferta existente previa",
          category: "Bongs",
          price: 20000,
          originalPrice: 25000,
          currency: "CLP",
          inStock: true,
          lastSeenAt: originalDate,
        },
      ],
      initialHistories: [
        {
          id: 500,
          offerId: 50,
          price: 20000,
          originalPrice: 25000,
          inStock: true,
          recordedAt: originalDate,
        },
      ],
      failOnPriceHistoryCreateMany: new Error("Simulated failure in priceHistory.createMany"),
    });

    const batch = [
      sampleOffer({
        url: "https://store.example/existing",
        price: 15000,
        originalPrice: 18000,
      }),
      sampleOffer({
        url: "https://store.example/brand-new",
        price: 35000,
      }),
    ];

    await assert.rejects(
      async () => {
        await saveOffers(1, batch, mock);
      },
      { message: "Simulated failure in priceHistory.createMany" },
    );

    const committedOffers = mock.getCommittedOffers();
    assert.equal(committedOffers.length, 1, "No debe haberse insertado la oferta nueva");

    const existingAfterFail = committedOffers[0];
    assert.equal(existingAfterFail.price, 20000, "El precio previo debe permanecer inalterado");
    assert.equal(existingAfterFail.originalPrice, 25000, "El originalPrice previo debe permanecer inalterado");
    assert.equal(existingAfterFail.inStock, true, "El stock debe permanecer intacto");
    assert.equal(
      existingAfterFail.lastSeenAt.getTime(),
      originalDate.getTime(),
      "lastSeenAt de la oferta existente no debe rejuvenecer en caso de rollback",
    );

    const committedHistories = mock.getCommittedHistories();
    assert.equal(committedHistories.length, 1, "No debe haberse añadido ningún historial tras el fallo");
    assert.equal(committedHistories[0].id, 500);
  });

  it("handles P2034 conflict occurring AFTER writes with rollback and re-reading updated state", async () => {
    const initialDate = new Date("2026-10-01T10:00:00Z");
    let hookExecuted = false;

    const mock = createMockPrismaClient({
      initialOffers: [
        {
          id: 70,
          storeId: 1,
          productId: null,
          url: "https://store.example/concurrent-item",
          title: "Item Concurrente",
          normalizedTitle: "item concurrente",
          category: "Bongs",
          price: 25000,
          originalPrice: null,
          currency: "CLP",
          inStock: true,
          lastSeenAt: initialDate,
        },
      ],
      initialHistories: [
        {
          id: 700,
          offerId: 70,
          price: 25000,
          originalPrice: null,
          inStock: true,
          recordedAt: initialDate,
        },
      ],
      afterWritesHook: (attempt, workingCopy) => {
        if (attempt === 1) {
          hookExecuted = true;
          // Verificar que en el intento 1 los writes ya se habían ejecutado en la copia de trabajo
          const txOffer = workingCopy.offers.get(70);
          assert.equal(txOffer?.price, 20000, "El intento 1 debe haber ejecutado el upsert en la copia tx");

          // Simular que otra transacción concurrente completó y confirmó exactamente el mismo precio 20000
          mock.mutateCommittedOffer(70, (o) => {
            o.price = 20000;
          });
          mock.addCommittedHistory({
            offerId: 70,
            price: 20000,
            originalPrice: null,
            inStock: true,
          });

          // Lanzar conflicto de serialización para obligar rollback del intento 1
          throw createP2034ConflictError("Conflict after writes on attempt 1");
        }
      },
    });

    const incomingOffer = sampleOffer({
      url: "https://store.example/concurrent-item",
      price: 20000,
      originalPrice: undefined,
    });

    await saveOffers(1, [incomingOffer], mock);

    assert.equal(hookExecuted, true, "afterWritesHook debe haberse ejecutado");
    assert.equal(mock.getTransactionAttempts(), 2, "Debe haber requerido exactamente 2 intentos");

    // Verificar conteo de acciones por intento
    const attempt1Metrics = mock.getAttemptMetrics(0);
    const attempt2Metrics = mock.getAttemptMetrics(1);

    assert.ok(attempt1Metrics, "Métricas del intento 1 deben existir");
    assert.equal(attempt1Metrics.reads, 1);
    assert.equal(attempt1Metrics.upserts, 1);
    assert.equal(attempt1Metrics.historyWrites, 1, "Intento 1 intentó escribir historial antes del conflicto");

    assert.ok(attempt2Metrics, "Métricas del intento 2 deben existir");
    assert.equal(attempt2Metrics.reads, 1, "Intento 2 debió releer el estado actualizado");
    assert.equal(attempt2Metrics.upserts, 1);
    assert.equal(
      attempt2Metrics.historyWrites,
      0,
      "Intento 2 constató que el historial ya tenía 20000 y NO duplicó historial",
    );

    // Verificar historiales finales en la BD: deben ser exactamente 2 (el inicial 25000 y el concurrente 20000)
    const committedHistories = mock.getCommittedHistories();
    assert.equal(committedHistories.length, 2, "No debe haber ningún registro de historial duplicado");
  });

  it("forwards Serializable isolation level, timeout, and maxWait options to $transaction", async () => {
    const mock = createMockPrismaClient();
    const offer = sampleOffer();

    await saveOffers(1, [offer], mock);

    const receivedOptions = mock.getLastTransactionOptions();
    assert.ok(receivedOptions, "Debe haberse pasado un objeto de opciones a $transaction");
    assert.equal(receivedOptions.isolationLevel, Prisma.TransactionIsolationLevel.Serializable);
    assert.equal(receivedOptions.maxWait, 10000);
    assert.equal(receivedOptions.timeout, 60000);
  });

  it("runSerializableTransaction retries on P2034 and forwards options", async () => {
    let attempts = 0;
    const mock = createMockPrismaClient();

    const result = await runSerializableTransaction(mock, async () => {
      attempts += 1;
      if (attempts < 2) {
        throw createP2034ConflictError("Retryable serialization error");
      }
      return "serializable-success";
    });

    assert.equal(result, "serializable-success");
    assert.equal(attempts, 2);

    const options = mock.getLastTransactionOptions();
    assert.equal(options?.isolationLevel, Prisma.TransactionIsolationLevel.Serializable);
    assert.equal(options?.maxWait, 10000);
    assert.equal(options?.timeout, 60000);
  });

  it("fails after 3 P2034 attempts and propagates the error", async () => {
    let callCount = 0;
    const mock = createMockPrismaClient({
      failOnAttempt: (attempt) => {
        callCount += 1;
        return createP2034ConflictError(`Persistent conflict on attempt ${attempt}`);
      },
    });

    const offer = sampleOffer();
    await assert.rejects(
      async () => {
        await saveOffers(1, [offer], mock);
      },
      (err: unknown) => isSerializationConflict(err),
    );

    assert.equal(callCount, 3);
    assert.equal(mock.getCommittedOffers().length, 0);
  });

  it("fails immediately without retrying on non-P2034 errors", async () => {
    let callCount = 0;
    const mock = createMockPrismaClient({
      failOnAttempt: () => {
        callCount += 1;
        return new Error("Foreign key constraint violation");
      },
    });

    const offer = sampleOffer();
    await assert.rejects(
      async () => {
        await saveOffers(1, [offer], mock);
      },
      { message: "Foreign key constraint violation" },
    );

    assert.equal(callCount, 1);
    assert.equal(mock.getCommittedOffers().length, 0);
  });

  it("deduplicates offers by URL keeping the last entry", async () => {
    const mock = createMockPrismaClient();
    const offers = [
      sampleOffer({ url: "https://store.example/dup", price: 10000, title: "Versión Antigua" }),
      sampleOffer({ url: "https://store.example/dup", price: 12000, title: "Versión Final" }),
    ];

    await saveOffers(1, offers, mock);

    const committed = mock.getCommittedOffers();
    assert.equal(committed.length, 1);
    assert.equal(committed[0].title, "Versión Final");
    assert.equal(committed[0].price, 12000);

    const histories = mock.getCommittedHistories();
    assert.equal(histories.length, 1);
    assert.equal(histories[0].price, 12000);
  });

  it("is a no-op when offers array is empty", async () => {
    const mock = createMockPrismaClient();
    await saveOffers(1, [], mock);

    assert.equal(mock.getTransactionAttempts(), 0);
    assert.equal(mock.getCommittedOffers().length, 0);
  });

  it("preserves product category override when offer is linked to a product", async () => {
    const mock = createMockPrismaClient({
      initialOffers: [
        {
          id: 1,
          storeId: 1,
          productId: 42,
          url: "https://store.example/products/curated-bong",
          title: "Bong Curado",
          normalizedTitle: "bong curado",
          category: "Bongs",
          price: 30000,
          originalPrice: null,
          currency: "CLP",
          inStock: true,
          lastSeenAt: new Date("2026-10-01"),
          product: { category: "Pipas" },
        },
      ],
      initialHistories: [
        {
          id: 5,
          offerId: 1,
          price: 30000,
          originalPrice: null,
          inStock: true,
          recordedAt: new Date("2026-10-01"),
        },
      ],
    });

    const offer = sampleOffer({
      url: "https://store.example/products/curated-bong",
      category: "Bongs",
      price: 30000,
    });

    await saveOffers(1, [offer], mock);

    const committed = mock.getCommittedOffers();
    assert.equal(committed.length, 1);
    assert.equal(committed[0].category, "Pipas");
  });

  it("saveOffer forwards single offer to saveOffers", async () => {
    const mock = createMockPrismaClient();
    const offer = sampleOffer();

    await saveOffer(2, offer, mock);

    const committed = mock.getCommittedOffers();
    assert.equal(committed.length, 1);
    assert.equal(committed[0].storeId, 2);
    assert.equal(committed[0].url, offer.url);
  });

  it("markOffersOutOfStock updates active offers, records history, and returns active count", async () => {
    const date = new Date("2026-10-01T10:00:00Z");
    const mock = createMockPrismaClient({
      initialOffers: [
        {
          id: 1,
          storeId: 1,
          productId: null,
          url: "https://store.example/1",
          title: "Oferta Activa 1",
          normalizedTitle: "oferta activa 1",
          category: "Bongs",
          price: 15000,
          originalPrice: null,
          currency: "CLP",
          inStock: true,
          lastSeenAt: date,
        },
        {
          id: 2,
          storeId: 1,
          productId: null,
          url: "https://store.example/2",
          title: "Oferta Ya Inactiva 2",
          normalizedTitle: "oferta ya inactiva 2",
          category: "Bongs",
          price: 20000,
          originalPrice: null,
          currency: "CLP",
          inStock: false,
          lastSeenAt: date,
        },
      ],
      initialHistories: [
        {
          id: 10,
          offerId: 1,
          price: 15000,
          originalPrice: null,
          inStock: true,
          recordedAt: date,
        },
        {
          id: 11,
          offerId: 2,
          price: 20000,
          originalPrice: null,
          inStock: false,
          recordedAt: date,
        },
      ],
    });

    const activeCount = await markOffersOutOfStock([1, 2, 1], mock);

    assert.equal(activeCount, 1);

    const offers = mock.getCommittedOffers();
    const offer1 = offers.find((o) => o.id === 1);
    const offer2 = offers.find((o) => o.id === 2);
    assert.ok(offer1 && offer2);
    assert.equal(offer1.inStock, false);
    assert.notEqual(offer1.lastSeenAt.getTime(), date.getTime());
    assert.equal(offer2.inStock, false);

    const histories = mock.getCommittedHistories();
    assert.equal(histories.length, 3);
    const newHistory = histories[histories.length - 1];
    assert.equal(newHistory.offerId, 1);
    assert.equal(newHistory.inStock, false);
  });

  it("markOffersOutOfStock returns 0 immediately without DB calls when ids array is empty", async () => {
    const mock = createMockPrismaClient();
    const count = await markOffersOutOfStock([], mock);

    assert.equal(count, 0);
    assert.equal(mock.getTransactionAttempts(), 0);
  });

  it("markOffersOutOfStock rolls back everything if history creation fails", async () => {
    const date = new Date("2026-10-01T10:00:00Z");
    const mock = createMockPrismaClient({
      initialOffers: [
        {
          id: 1,
          storeId: 1,
          productId: null,
          url: "https://store.example/1",
          title: "Oferta Activa",
          normalizedTitle: "oferta activa",
          category: "Bongs",
          price: 15000,
          originalPrice: null,
          currency: "CLP",
          inStock: true,
          lastSeenAt: date,
        },
      ],
      initialHistories: [
        {
          id: 10,
          offerId: 1,
          price: 15000,
          originalPrice: null,
          inStock: true,
          recordedAt: date,
        },
      ],
      failOnPriceHistoryCreateMany: new Error("History write failure"),
    });

    await assert.rejects(
      async () => {
        await markOffersOutOfStock([1], mock);
      },
      { message: "History write failure" },
    );

    const committed = mock.getCommittedOffers();
    assert.equal(committed[0].inStock, true);
    assert.equal(committed[0].lastSeenAt.getTime(), date.getTime());
  });

  it("isSerializationConflict identifies P2034 correctly and rejects other errors", () => {
    assert.equal(isSerializationConflict(createP2034ConflictError()), true);

    const genericError = new Error("General error");
    assert.equal(isSerializationConflict(genericError), false);

    const otherPrismaError = Object.assign(new Error("Unique constraint violation"), { code: "P2002" });
    assert.equal(isSerializationConflict(otherPrismaError), false);

    assert.equal(isSerializationConflict(null), false);
    assert.equal(isSerializationConflict(undefined), false);
    assert.equal(isSerializationConflict("P2034"), false);
  });
});
