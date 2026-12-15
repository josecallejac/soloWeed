import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Prisma } from "@prisma/client";
import type { SendResult } from "web-push";
import {
  type AlertPrismaClient,
  type AlertRunDependencies,
  deliverPending,
  runPriceAlerts,
} from "../scripts/run-price-alerts";

type MockProduct = {
  brandKey: string | null;
  id: number;
  modelSlug: string | null;
  name: string;
};

type MockSubscription = {
  alerts?: MockPriceAlert[];
  enabled: boolean;
  encryptedPayload: string;
  failureCount: number;
  id: number;
  lastFailureAt: Date | null;
  lastSeenAt: Date | null;
  lastSuccessAt: Date | null;
};

type MockPriceAlert = {
  armed: boolean;
  crossingVersion: number;
  enabled: boolean;
  id: number;
  product: MockProduct;
  productId: number;
  subscription?: MockSubscription;
  subscriptionId: number;
  targetPrice: number;
};

type MockDelivery = {
  alert: MockPriceAlert & { subscription: MockSubscription };
  alertId: number;
  attempts: number;
  crossingVersion: number;
  id: number;
  lastError: string | null;
  nextAttemptAt: Date;
  observedPrice: number;
  sentAt: Date | null;
  status: string;
  storeName: string;
};

type MockRun = {
  alerts?: number;
  errors?: number;
  finishedAt?: Date | null;
  id: number;
  notificationsSent?: number;
  pagesVisited?: number;
  productsRefreshed?: number;
  productsRequested?: number;
  startedAt: Date;
  status: string;
  subscriptions?: number;
};

type MockPrismaReturn = {
  client: AlertPrismaClient;
  deliveries: MockDelivery[];
  runs: MockRun[];
  subscriptions: MockSubscription[];
};

function createMockPrisma(initialData: {
  deliveries?: MockDelivery[];
  runs?: MockRun[];
  subscriptions?: MockSubscription[];
}): MockPrismaReturn {
  let nextRunId = 1;
  const runs: MockRun[] = [...(initialData.runs ?? [])];
  const subscriptions: MockSubscription[] = (initialData.subscriptions ?? []).map((s) => ({ ...s }));
  const deliveries: MockDelivery[] = (initialData.deliveries ?? []).map((d) => ({ ...d }));

  const client = {
    $transaction: async <T>(
      work: ((tx: AlertPrismaClient) => Promise<T>) | Promise<unknown>[],
    ): Promise<T> => {
      if (Array.isArray(work)) {
        const results = await Promise.all(work);
        return results as unknown as T;
      }
      return work(client as unknown as AlertPrismaClient);
    },
    product: {
      findMany: async () => [],
    },
    webPushDelivery: {
      create: async (args: Prisma.WebPushDeliveryCreateArgs) => {
        const alertId = typeof args.data.alertId === "number" ? args.data.alertId : 1;
        const crossingVersion = typeof args.data.crossingVersion === "number" ? args.data.crossingVersion : 1;
        const item: MockDelivery = {
          id: deliveries.length + 1,
          alertId,
          crossingVersion,
          observedPrice: typeof args.data.observedPrice === "number" ? args.data.observedPrice : 0,
          storeName: typeof args.data.storeName === "string" ? args.data.storeName : "SoloWeed",
          status: "pending",
          attempts: 0,
          nextAttemptAt: new Date(),
          sentAt: null,
          lastError: null,
          alert: {
            id: alertId,
            subscriptionId: 1,
            productId: 1,
            targetPrice: 1000,
            armed: false,
            crossingVersion,
            enabled: true,
            product: { id: 1, name: "Product", brandKey: null, modelSlug: null },
            subscription: {
              id: 1,
              enabled: true,
              encryptedPayload: "sub",
              failureCount: 0,
              lastFailureAt: null,
              lastSeenAt: null,
              lastSuccessAt: null,
            },
          },
        };
        deliveries.push(item);
        return item;
      },
      deleteMany: async () => ({ count: 0 }),
      findMany: async (args?: Prisma.WebPushDeliveryFindManyArgs) => {
        const where = args?.where;
        return deliveries
          .filter((d) => {
            if (where?.status && typeof where.status === "string" && d.status !== where.status) return false;
            if (where?.attempts && typeof where.attempts === "object" && "lt" in where.attempts) {
              if (typeof where.attempts.lt === "number" && d.attempts >= where.attempts.lt) return false;
            }
            if (where?.nextAttemptAt && typeof where.nextAttemptAt === "object" && "lte" in where.nextAttemptAt) {
              const lte = where.nextAttemptAt.lte;
              if (lte instanceof Date && d.nextAttemptAt > lte) return false;
            }
            if (where?.alert && typeof where.alert === "object" && "is" in where.alert) {
              const alertFilter = where.alert.is;
              if (alertFilter && "enabled" in alertFilter && alertFilter.enabled && !d.alert.enabled) return false;
            }
            return true;
          })
          .map((d) => ({ ...d }));
      },
      updateMany: async (args: Prisma.WebPushDeliveryUpdateManyArgs) => {
        const where = args.where;
        const data = args.data;
        let count = 0;
        for (const item of deliveries) {
          if (where?.id !== undefined) {
            if (typeof where.id === "object" && where.id !== null && "in" in where.id) {
              const inList = where.id.in;
              if (Array.isArray(inList) && !inList.includes(item.id)) continue;
            } else if (typeof where.id === "number" && item.id !== where.id) {
              continue;
            }
          }
          if (where?.status !== undefined) {
            if (typeof where.status === "string" && item.status !== where.status) continue;
          }
          if (where?.attempts !== undefined) {
            if (typeof where.attempts === "number" && item.attempts !== where.attempts) continue;
            if (typeof where.attempts === "object" && where.attempts !== null) {
              if ("lt" in where.attempts && typeof where.attempts.lt === "number" && item.attempts >= where.attempts.lt) continue;
              if ("gte" in where.attempts && typeof where.attempts.gte === "number" && item.attempts < where.attempts.gte) continue;
            }
          }
          if (where?.nextAttemptAt !== undefined && typeof where.nextAttemptAt === "object" && where.nextAttemptAt !== null) {
            if ("lte" in where.nextAttemptAt && where.nextAttemptAt.lte instanceof Date) {
              if (item.nextAttemptAt > where.nextAttemptAt.lte) continue;
            }
          }
          if (where?.alert !== undefined && typeof where.alert === "object" && where.alert !== null) {
            if ("is" in where.alert && where.alert.is) {
              const alertObj = where.alert.is;
              if ("enabled" in alertObj && alertObj.enabled && !item.alert.enabled) continue;
              if (
                "subscription" in alertObj &&
                alertObj.subscription &&
                typeof alertObj.subscription === "object" &&
                "is" in alertObj.subscription
              ) {
                const subObj = alertObj.subscription.is;
                if (subObj && "enabled" in subObj && subObj.enabled && !item.alert.subscription.enabled) continue;
              }
            }
          }

          if (data.attempts !== undefined) {
            if (typeof data.attempts === "number") item.attempts = data.attempts;
            else if (
              typeof data.attempts === "object" &&
              "increment" in data.attempts &&
              typeof data.attempts.increment === "number"
            ) {
              item.attempts += data.attempts.increment;
            }
          }
          if (typeof data.status === "string") item.status = data.status;
          if (typeof data.lastError === "string" || data.lastError === null) item.lastError = data.lastError;
          if (data.sentAt instanceof Date || data.sentAt === null) item.sentAt = data.sentAt;
          if (data.nextAttemptAt instanceof Date) item.nextAttemptAt = data.nextAttemptAt;
          count++;
        }
        return { count };
      },
    },
    webPushPriceAlert: {
      updateMany: async () => ({ count: 1 }),
    },
    webPushRun: {
      create: async (args: Prisma.WebPushRunCreateArgs) => {
        const item: MockRun = {
          id: nextRunId++,
          startedAt: new Date(),
          status: typeof args.data.status === "string" ? args.data.status : "running",
        };
        runs.push(item);
        return item;
      },
      deleteMany: async () => ({ count: 0 }),
      update: async (args: Prisma.WebPushRunUpdateArgs) => {
        const id = typeof args.where.id === "number" ? args.where.id : 0;
        const item = runs.find((r) => r.id === id);
        if (item) {
          if (typeof args.data.status === "string") item.status = args.data.status;
          if (typeof args.data.errors === "number") item.errors = args.data.errors;
          if (typeof args.data.notificationsSent === "number") item.notificationsSent = args.data.notificationsSent;
        }
        return item ?? { id: 0, startedAt: new Date(), status: "unknown" };
      },
    },
    webPushSubscription: {
      delete: async (args: Prisma.WebPushSubscriptionDeleteArgs) => {
        const id = typeof args.where.id === "number" ? args.where.id : 0;
        const index = subscriptions.findIndex((s) => s.id === id);
        if (index >= 0) {
          const [removed] = subscriptions.splice(index, 1);
          return removed;
        }
        return null;
      },
      findMany: async (args?: Prisma.WebPushSubscriptionFindManyArgs) => {
        const where = args?.where;
        return subscriptions.filter((s) => {
          if (where?.enabled !== undefined && typeof where.enabled === "boolean" && s.enabled !== where.enabled) return false;
          return true;
        });
      },
      update: async (args: Prisma.WebPushSubscriptionUpdateArgs) => {
        const id = typeof args.where.id === "number" ? args.where.id : 0;
        const item = subscriptions.find((s) => s.id === id);
        if (item) {
          const data = args.data;
          if (typeof data.failureCount === "number") item.failureCount = data.failureCount;
          else if (
            data.failureCount &&
            typeof data.failureCount === "object" &&
            "increment" in data.failureCount &&
            typeof data.failureCount.increment === "number"
          ) {
            item.failureCount += data.failureCount.increment;
          }
          if (data.lastSuccessAt instanceof Date || data.lastSuccessAt === null) item.lastSuccessAt = data.lastSuccessAt;
          if (data.lastFailureAt instanceof Date || data.lastFailureAt === null) item.lastFailureAt = data.lastFailureAt;
          if (data.lastSeenAt instanceof Date) item.lastSeenAt = data.lastSeenAt;
          if (typeof data.enabled === "boolean") item.enabled = data.enabled;
        }
        return item ?? {
          id: 0,
          enabled: false,
          encryptedPayload: "",
          failureCount: 0,
          lastFailureAt: null,
          lastSeenAt: null,
          lastSuccessAt: null,
        };
      },
    },
  } as unknown as AlertPrismaClient;

  return { client, deliveries, runs, subscriptions };
}

function makeSubscription(id: number): MockSubscription {
  return {
    id,
    enabled: true,
    encryptedPayload: `encrypted-sub-${id}`,
    failureCount: 0,
    lastFailureAt: null,
    lastSeenAt: new Date("2026-11-10T10:00:00Z"),
    lastSuccessAt: null,
  };
}

function makeDelivery(params: {
  alertId: number;
  attempts?: number;
  crossingVersion?: number;
  id: number;
  nextAttemptAt?: Date;
  observedPrice?: number;
  productName?: string;
  status?: string;
  subscription: MockSubscription;
}): MockDelivery {
  return {
    id: params.id,
    alertId: params.alertId,
    crossingVersion: params.crossingVersion ?? 1,
    observedPrice: params.observedPrice ?? 8500,
    storeName: "Astro Growshop",
    status: params.status ?? "pending",
    attempts: params.attempts ?? 0,
    nextAttemptAt: params.nextAttemptAt ?? new Date("2026-11-11T09:00:00Z"),
    sentAt: null,
    lastError: null,
    alert: {
      id: params.alertId,
      subscriptionId: params.subscription.id,
      enabled: true,
      subscription: params.subscription,
      productId: 100 + params.alertId,
      targetPrice: 9000,
      armed: true,
      crossingVersion: params.crossingVersion ?? 1,
      product: {
        id: 100 + params.alertId,
        name: params.productName ?? `Producto ${params.alertId}`,
        brandKey: "raw",
        modelSlug: "classic",
      },
    },
  };
}

const baseDeps: Omit<AlertRunDependencies, "prisma"> = {
  decryptPushSubscription: (payload: string) => ({
    endpoint: `https://fcm.googleapis.com/fcm/send/${payload}`,
    keys: { auth: "auth123", p256dh: "p256dh123" },
  }),
  getWebPushConfig: () => ({
    configured: true,
    privateKey: "a".repeat(32),
    publicKey: "b".repeat(65),
    subject: "mailto:ops@soloweed.store",
  }),
  isPushEncryptionConfigured: () => true,
  now: () => new Date("2026-11-11T09:05:00Z"),
  runPriceRefresh: async () => ({ errors: 0, pages: 1, skipped: 0 }),
  sendWebPushNotification: async (): Promise<SendResult> => ({ statusCode: 201 } as unknown as SendResult),
};

describe("despacho y reintentos de Web Push con dobles (BM05)", () => {
  it("201+503 en misma suscripcion mantiene enviado primero y reintenta solo segundo", async () => {
    const sub = makeSubscription(1);
    const del1 = makeDelivery({ id: 10, alertId: 1, subscription: sub });
    const del2 = makeDelivery({ id: 20, alertId: 2, subscription: sub });
    const mock = createMockPrisma({ subscriptions: [sub], deliveries: [del1, del2] });

    let sendCount = 0;
    const deps: AlertRunDependencies = {
      ...baseDeps,
      prisma: mock.client,
      sendWebPushNotification: async (_sub, notif): Promise<SendResult> => {
        sendCount++;
        if (notif.tag === "price-alert-2") {
          const error = new Error("Gateway Timeout") as Error & { statusCode?: number };
          error.statusCode = 503;
          throw error;
        }
        return { statusCode: 201 } as unknown as SendResult;
      },
    };

    const res = await deliverPending(100, deps);
    assert.equal(res.sent, 1);
    assert.equal(res.errors, 1);
    assert.equal(sendCount, 2);

    const savedDel1 = mock.deliveries.find((d) => d.id === 10);
    assert.equal(savedDel1?.status, "sent");
    assert.equal(savedDel1?.attempts, 1);
    assert.ok(savedDel1?.sentAt);

    const savedDel2 = mock.deliveries.find((d) => d.id === 20);
    assert.equal(savedDel2?.status, "pending");
    assert.equal(savedDel2?.attempts, 1);
    assert.equal(savedDel2?.nextAttemptAt.toISOString(), "2026-11-11T09:10:00.000Z");

    const savedSub = mock.subscriptions.find((s) => s.id === 1);
    assert.equal(savedSub?.lastSuccessAt?.toISOString(), "2026-11-11T09:05:00.000Z");
    assert.equal(savedSub?.failureCount, 1);
  });

  it("503 en primera no impide segunda exitosa y registra lastSuccessAt", async () => {
    const sub = makeSubscription(2);
    const del1 = makeDelivery({ id: 11, alertId: 3, subscription: sub });
    const del2 = makeDelivery({ id: 22, alertId: 4, subscription: sub });
    const mock = createMockPrisma({ subscriptions: [sub], deliveries: [del1, del2] });

    const deps: AlertRunDependencies = {
      ...baseDeps,
      prisma: mock.client,
      sendWebPushNotification: async (_sub, notif): Promise<SendResult> => {
        if (notif.tag === "price-alert-3") {
          const err = new Error("Service Unavailable") as Error & { statusCode?: number };
          err.statusCode = 503;
          throw err;
        }
        return { statusCode: 201 } as unknown as SendResult;
      },
    };

    const res = await deliverPending(101, deps);
    assert.equal(res.sent, 1);
    assert.equal(res.errors, 1);

    const savedDel1 = mock.deliveries.find((d) => d.id === 11);
    assert.equal(savedDel1?.status, "pending");
    assert.equal(savedDel1?.attempts, 1);

    const savedDel2 = mock.deliveries.find((d) => d.id === 22);
    assert.equal(savedDel2?.status, "sent");
    assert.equal(savedDel2?.attempts, 1);

    const savedSub = mock.subscriptions.find((s) => s.id === 2);
    assert.equal(savedSub?.lastSuccessAt?.toISOString(), "2026-11-11T09:05:00.000Z");
    assert.equal(savedSub?.failureCount, 1);
  });

  it("reintento de tercera falla queda failed sin volver a pending", async () => {
    const sub = makeSubscription(3);
    const del = makeDelivery({ id: 30, alertId: 5, attempts: 2, subscription: sub });
    const mock = createMockPrisma({ subscriptions: [sub], deliveries: [del] });

    const deps: AlertRunDependencies = {
      ...baseDeps,
      prisma: mock.client,
      sendWebPushNotification: async (): Promise<SendResult> => {
        const err = new Error("Service Unavailable") as Error & { statusCode?: number };
        err.statusCode = 503;
        throw err;
      },
    };

    const res = await deliverPending(102, deps);
    assert.equal(res.sent, 0);
    assert.equal(res.errors, 1);
    assert.equal(res.failed, 1);

    const saved = mock.deliveries.find((d) => d.id === 30);
    assert.equal(saved?.status, "failed");
    assert.equal(saved?.attempts, 3);
    assert.equal(saved?.lastError, "HTTP 503");
  });

  it("404/410 deshabilita solo suscripcion caducada y no borra otras suscripciones", async () => {
    const expiredSub = makeSubscription(4);
    const activeSub = makeSubscription(5);
    const delExpired = makeDelivery({ id: 41, alertId: 6, subscription: expiredSub });
    const delActive = makeDelivery({ id: 42, alertId: 7, subscription: activeSub });
    const mock = createMockPrisma({
      subscriptions: [expiredSub, activeSub],
      deliveries: [delExpired, delActive],
    });

    const deps: AlertRunDependencies = {
      ...baseDeps,
      prisma: mock.client,
      sendWebPushNotification: async (_sub, notif): Promise<SendResult> => {
        if (notif.tag === "price-alert-6") {
          const err = new Error("Gone") as Error & { statusCode?: number };
          err.statusCode = 410;
          throw err;
        }
        return { statusCode: 201 } as unknown as SendResult;
      },
    };

    const res = await deliverPending(103, deps);
    assert.equal(res.sent, 1);
    assert.equal(res.errors, 1);

    assert.equal(mock.subscriptions.some((s) => s.id === 4), false);
    assert.equal(mock.subscriptions.some((s) => s.id === 5), true);

    const savedDelExpired = mock.deliveries.find((d) => d.id === 41);
    assert.equal(savedDelExpired?.status, "failed");

    const savedDelActive = mock.deliveries.find((d) => d.id === 42);
    assert.equal(savedDelActive?.status, "sent");
  });

  it("claim con snapshot obsoleto por intentos o fecha no incrementa ni envia", async () => {
    const sub = makeSubscription(6);
    const del = makeDelivery({ id: 50, alertId: 8, subscription: sub });
    const mock = createMockPrisma({ subscriptions: [sub], deliveries: [del] });

    let attemptedSend = false;
    const deps: AlertRunDependencies = {
      ...baseDeps,
      prisma: {
        ...mock.client,
        webPushDelivery: {
          ...mock.client.webPushDelivery,
          findMany: async (args?: Prisma.WebPushDeliveryFindManyArgs) => {
            const result = await mock.client.webPushDelivery.findMany(args);
            // Simulate race condition: another concurrent runner claimed and failed the delivery,
            // returning it to 'pending' with attempts=1 and nextAttemptAt in the future.
            const item = mock.deliveries.find((d) => d.id === 50);
            if (item) {
              item.attempts = 1;
              item.nextAttemptAt = new Date("2026-11-11T09:10:00Z"); // 5m in future
            }
            return result;
          },
        },
      } as unknown as AlertPrismaClient,
      sendWebPushNotification: async (): Promise<SendResult> => {
        attemptedSend = true;
        return { statusCode: 201 } as unknown as SendResult;
      },
    };

    const res = await deliverPending(104, deps);
    // Because snapshot had attempts=0 and nextAttemptAt<=09:05, but actual DB had attempts=1 and nextAttemptAt=09:10,
    // the conditional claim update matched 0 rows. It was not sent!
    assert.equal(attemptedSend, false);
    assert.equal(res.sent, 0);
    assert.equal(res.attempted, 0);

    const saved = mock.deliveries.find((d) => d.id === 50);
    assert.equal(saved?.attempts, 1); // Not incremented again to 2
  });

  it("lote agrupado >= 4 con intentos mixtos clasifica cada delivery por su propio intento", async () => {
    const sub = makeSubscription(7);
    const d1 = makeDelivery({ id: 71, alertId: 11, attempts: 0, subscription: sub });
    const d2 = makeDelivery({ id: 72, alertId: 12, attempts: 1, subscription: sub });
    const d3 = makeDelivery({ id: 73, alertId: 13, attempts: 2, subscription: sub }); // will be 3rd attempt!
    const d4 = makeDelivery({ id: 74, alertId: 14, attempts: 0, subscription: sub });
    const mock = createMockPrisma({ subscriptions: [sub], deliveries: [d1, d2, d3, d4] });

    const deps: AlertRunDependencies = {
      ...baseDeps,
      prisma: mock.client,
      sendWebPushNotification: async (): Promise<SendResult> => {
        const err = new Error("Service Unavailable") as Error & { statusCode?: number };
        err.statusCode = 503;
        throw err;
      },
    };

    const res = await deliverPending(105, deps);
    assert.equal(res.sent, 0);
    assert.equal(res.errors, 4);
    assert.equal(res.failed, 1); // Exactly 1 delivery failed permanently (d3 reached 3 attempts)

    const saved1 = mock.deliveries.find((d) => d.id === 71);
    assert.equal(saved1?.status, "pending");
    assert.equal(saved1?.attempts, 1);
    assert.equal(saved1?.nextAttemptAt.toISOString(), "2026-11-11T09:10:00.000Z"); // +5 min

    const saved2 = mock.deliveries.find((d) => d.id === 72);
    assert.equal(saved2?.status, "pending");
    assert.equal(saved2?.attempts, 2);
    assert.equal(saved2?.nextAttemptAt.toISOString(), "2026-11-11T09:35:00.000Z"); // +30 min

    const saved3 = mock.deliveries.find((d) => d.id === 73);
    assert.equal(saved3?.status, "failed");
    assert.equal(saved3?.attempts, 3); // 3rd attempt reached -> failed!

    const saved4 = mock.deliveries.find((d) => d.id === 74);
    assert.equal(saved4?.status, "pending");
    assert.equal(saved4?.attempts, 1);
  });

  it("deliver-only no refresca y procesa outbox sin active alerts", async () => {
    const sub = makeSubscription(8);
    const del = makeDelivery({ id: 80, alertId: 15, subscription: sub });
    const mock = createMockPrisma({ subscriptions: [sub], deliveries: [del] });

    let refreshCalled = false;
    const deps: AlertRunDependencies = {
      ...baseDeps,
      prisma: mock.client,
      runPriceRefresh: async () => {
        refreshCalled = true;
        return { errors: 0, pages: 0, skipped: 0 };
      },
    };

    const runResult = await runPriceAlerts({ deliverOnly: true }, deps);
    assert.equal(refreshCalled, false);
    assert.equal(runResult.notificationsSent, 1);
    assert.equal(runResult.errors, 0);
    assert.equal(runResult.status, "ok");
    assert.equal(runResult.productsRequested, 0);

    const savedDel = mock.deliveries.find((d) => d.id === 80);
    assert.equal(savedDel?.status, "sent");
  });

  it("fallo de refresh se distingue y no pierde outbox pendiente", async () => {
    const sub = makeSubscription(9);
    sub.alerts = [
      {
        id: 16,
        subscriptionId: sub.id,
        productId: 999,
        targetPrice: 1000,
        armed: true,
        crossingVersion: 1,
        enabled: true,
        product: { id: 999, name: "P999", brandKey: null, modelSlug: null },
      },
    ];
    const del = makeDelivery({ id: 90, alertId: 16, subscription: sub });
    const mock = createMockPrisma({ subscriptions: [sub], deliveries: [del] });

    const deps: AlertRunDependencies = {
      ...baseDeps,
      prisma: mock.client,
      runPriceRefresh: async () => {
        throw new Error("Store network error 500");
      },
    };

    const runResult = await runPriceAlerts({ deliverOnly: false }, deps);
    assert.equal(runResult.notificationsSent, 1);
    assert.equal(runResult.status, "degraded");
    assert.ok(runResult.errors >= 1);

    const savedDel = mock.deliveries.find((d) => d.id === 90);
    assert.equal(savedDel?.status, "sent");
  });

  it("falta de configuracion no consume intentos de entrega", async () => {
    const sub = makeSubscription(10);
    const del = makeDelivery({ id: 99, alertId: 17, attempts: 1, subscription: sub });
    const mock = createMockPrisma({ subscriptions: [sub], deliveries: [del] });

    const deps: AlertRunDependencies = {
      ...baseDeps,
      prisma: mock.client,
      getWebPushConfig: () => ({
        configured: false,
        privateKey: null,
        publicKey: null,
        subject: null,
      }),
    };

    const res = await deliverPending(106, deps);
    assert.equal(res.missingConfig, true);
    assert.equal(res.sent, 0);
    assert.equal(res.attempted, 0);

    const savedDel = mock.deliveries.find((d) => d.id === 99);
    assert.equal(savedDel?.attempts, 1);
    assert.equal(savedDel?.status, "pending");
  });

  it("modo normal con outbox pendiente y sin config push falla con status failed", async () => {
    const sub = makeSubscription(11);
    // No active alerts, but an existing pending delivery in outbox
    const del = makeDelivery({ id: 110, alertId: 18, attempts: 0, subscription: sub });
    const mock = createMockPrisma({ subscriptions: [sub], deliveries: [del] });

    const deps: AlertRunDependencies = {
      ...baseDeps,
      prisma: mock.client,
      getWebPushConfig: () => ({
        configured: false,
        privateKey: null,
        publicKey: null,
        subject: null,
      }),
    };

    const runResult = await runPriceAlerts({ deliverOnly: false }, deps);
    // Must be 'failed', not 'ok' or 'degraded'
    assert.equal(runResult.status, "failed");
    assert.ok(runResult.errors >= 1);
    assert.equal(runResult.notificationsSent, 0);

    const savedDel = mock.deliveries.find((d) => d.id === 110);
    assert.equal(savedDel?.attempts, 0);
    assert.equal(savedDel?.status, "pending");
  });
});
