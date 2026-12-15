import { pathToFileURL } from "node:url";
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "../src/lib/prisma";
import { productPath } from "../src/lib/site";
import {
  decryptPushSubscription as defaultDecryptPushSubscription,
  getWebPushConfig as defaultGetWebPushConfig,
  isPushEncryptionConfigured as defaultIsPushEncryptionConfigured,
  sendWebPushNotification as defaultSendWebPushNotification,
  type WebPushNotification,
} from "../src/lib/web-push";
import {
  classifyDeliveryFailure,
  evaluateAlert,
  MAX_PUSH_DELIVERY_ATTEMPTS,
  notificationTopic,
  shouldBundleNotifications,
} from "../src/lib/price-alert-engine";
import { runPriceRefresh as defaultRunPriceRefresh } from "./refresh-product-prices";

export const CLAIM_LEASE_MS = 2 * 60 * 60_000;

export type AlertRunResult = {
  alerts: number;
  errors: number;
  notificationsSent: number;
  pagesVisited: number;
  productsRefreshed: number;
  productsRequested: number;
  status: "ok" | "degraded" | "failed";
  subscriptions: number;
};

export type AlertRunOptions = {
  deliverOnly?: boolean;
};

export type DeliverPendingResult = {
  attempted: number;
  errors: number;
  failed: number;
  missingConfig?: boolean;
  sent: number;
};

type ProductObservation = {
  complete: boolean;
  currentPrice: number | null;
  fresh: boolean;
  productId: number;
  storeName: string | null;
};

export type AlertPrismaClient = Pick<
  PrismaClient,
  "$transaction" | "product" | "webPushDelivery" | "webPushPriceAlert" | "webPushRun" | "webPushSubscription"
>;

type CandidateDelivery = Prisma.WebPushDeliveryGetPayload<{
  include: {
    alert: {
      include: {
        product: { select: { brandKey: true; id: true; modelSlug: true; name: true } };
        subscription: true;
      };
    };
  };
}>;

export type AlertRunDependencies = {
  decryptPushSubscription: typeof defaultDecryptPushSubscription;
  getWebPushConfig: typeof defaultGetWebPushConfig;
  isPushEncryptionConfigured: typeof defaultIsPushEncryptionConfigured;
  now: () => Date;
  prisma: AlertPrismaClient;
  runPriceRefresh: (args: { productIds: number[] }) => Promise<{
    errors: number;
    pages: number;
    skipped: number;
  }>;
  sendWebPushNotification: typeof defaultSendWebPushNotification;
};

export const defaultDependencies: AlertRunDependencies = {
  decryptPushSubscription: defaultDecryptPushSubscription,
  getWebPushConfig: defaultGetWebPushConfig,
  isPushEncryptionConfigured: defaultIsPushEncryptionConfigured,
  now: () => new Date(),
  prisma: defaultPrisma,
  runPriceRefresh: defaultRunPriceRefresh,
  sendWebPushNotification: defaultSendWebPushNotification,
};

export async function runPriceAlerts(
  options: AlertRunOptions = {},
  deps: AlertRunDependencies = defaultDependencies,
): Promise<AlertRunResult> {
  if (process.env.PRICE_ALERT_DRY_RUN === "1") {
    throw new Error("PRICE_ALERT_DRY_RUN no esta soportado: el refresco de precios y el estado de alertas son persistentes.");
  }
  const isDeliverOnly = Boolean(options.deliverOnly || process.argv.includes("--deliver-only"));
  const startedAt = deps.now();

  let result: AlertRunResult = {
    alerts: 0,
    errors: 0,
    notificationsSent: 0,
    pagesVisited: 0,
    productsRefreshed: 0,
    productsRequested: 0,
    status: "failed",
    subscriptions: 0,
  };

  // En modo --deliver-only, evitar crear miles de filas vacías en WebPushRun y
  // correr limpiezas de 90 días cuando no hay entregas pendientes vencidas.
  if (isDeliverOnly) {
    const dueCandidates = await deps.prisma.webPushDelivery.findMany({
      where: {
        status: { in: ["pending", "sending"] },
        nextAttemptAt: { lte: startedAt },
      },
      take: 1,
      select: { id: true },
    });
    if (dueCandidates.length === 0) {
      result.status = "ok";
      return result;
    }
  }

  const run = await deps.prisma.webPushRun.create({ data: { status: "running" } });

  try {
    if (isDeliverOnly) {
      const delivery = await deliverPending(run.id, deps);
      result = {
        ...result,
        notificationsSent: delivery.sent,
        errors: delivery.errors,
      };

      if (delivery.missingConfig) {
        result.status = "failed";
      } else if (delivery.errors === 0) {
        result.status = "ok";
      } else if (delivery.sent > 0) {
        result.status = "degraded";
      } else if (delivery.failed === delivery.attempted && delivery.attempted > 0) {
        result.status = "failed";
      } else {
        result.status = "degraded";
      }
      console.log(`Alertas (deliver-only): reclamadas=${delivery.attempted} enviadas=${delivery.sent} errores=${delivery.errors} estado=${result.status}`);
    } else {
      const subscriptions = await deps.prisma.webPushSubscription.findMany({
        where: { enabled: true, alerts: { some: { enabled: true } } },
        include: {
          alerts: {
            where: { enabled: true },
            include: { product: { select: { id: true, name: true, brandKey: true, modelSlug: true } } },
          },
        },
      });
      const activeAlerts = subscriptions.flatMap((subscription) => subscription.alerts ?? []);
      const productIds = [...new Set(activeAlerts.filter(Boolean).map((alert) => alert.productId))];
      result = { ...result, alerts: activeAlerts.length, productsRequested: productIds.length, subscriptions: subscriptions.length };

      let refreshErrors = 0;
      let refreshSkipped = 0;
      let refreshFailed = false;
      let refreshErrorMessage = "";

      if (productIds.length > 0) {
        const pushConfig = deps.getWebPushConfig();
        const encryptionConfigured = deps.isPushEncryptionConfigured();
        if (!pushConfig.configured || !encryptionConfigured) {
          throw new Error("WEB_PUSH_VAPID_* y PUSH_SUBSCRIPTION_ENCRYPTION_KEY deben estar configurados; no se procesan alertas push activas.");
        }

        try {
          const refresh = await deps.runPriceRefresh({ productIds });
          result.pagesVisited = refresh.pages;
          refreshErrors = refresh.errors;
          refreshSkipped = refresh.skipped;

          const observations = await getObservations(deps.prisma, productIds, startedAt);
          result.productsRefreshed = [...observations.values()].filter((observation) => observation.fresh).length;
          const triggered = await applyObservations(deps.prisma, activeAlerts, observations, startedAt);
          console.log(`Alertas: observadas=${observations.size} cruces=${triggered}`);
        } catch (refreshError) {
          refreshFailed = true;
          refreshErrorMessage = refreshError instanceof Error ? refreshError.message : String(refreshError);
          console.error(`Alertas: fallo en refresco de tiendas (${refreshErrorMessage}); se procede con outbox.`);
        }
      } else {
        console.log("Alertas: no hay productos vigilados; no se visitaron tiendas.");
      }

      const delivery = await deliverPending(run.id, deps);
      result.notificationsSent = delivery.sent;
      result.errors = refreshErrors + refreshSkipped + delivery.errors + (refreshFailed ? 1 : 0);

      if (delivery.missingConfig) {
        result.status = "failed";
      } else if (refreshFailed && delivery.sent === 0) {
        result.status = "failed";
      } else if (refreshFailed || refreshErrors > 0 || refreshSkipped > 0 || delivery.errors > 0) {
        result.status = "degraded";
      } else {
        result.status = "ok";
      }

      console.log(`Alertas: enviadas=${delivery.sent} errores=${result.errors} estado=${result.status}`);
    }

    await deps.prisma.webPushRun.update({
      where: { id: run.id },
      data: {
        finishedAt: deps.now(),
        status: result.status,
        subscriptions: result.subscriptions,
        alerts: result.alerts,
        productsRequested: result.productsRequested,
        productsRefreshed: result.productsRefreshed,
        pagesVisited: result.pagesVisited,
        notificationsSent: result.notificationsSent,
        errors: result.errors,
      },
    });

    await cleanupOldData(deps.prisma, deps.now());
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Alertas: fallo fatal (${message})`);
    await deps.prisma.webPushRun.update({
      where: { id: run.id },
      data: { finishedAt: deps.now(), status: "failed", errors: 1, errorMessage: message.slice(0, 500) },
    }).catch(() => undefined);
    throw error;
  }
}

async function getObservations(
  prismaClient: AlertPrismaClient,
  productIds: number[],
  startedAt: Date,
) {
  const products = await prismaClient.product.findMany({
    where: { id: { in: productIds } },
    select: {
      id: true,
      offers: {
        where: { store: { enabled: true } },
        select: { price: true, currency: true, inStock: true, lastSeenAt: true, store: { select: { name: true } } },
      },
    },
  });
  const result = new Map<number, ProductObservation>();

  for (const product of products) {
    const freshOffers = product.offers.filter((offer) => offer.lastSeenAt >= startedAt);
    const priced = freshOffers.filter((offer) => offer.currency === "CLP" && offer.inStock && offer.price > 0);
    const cheapest = [...priced].sort((a, b) => a.price - b.price)[0];
    result.set(product.id, {
      productId: product.id,
      fresh: freshOffers.length > 0,
      complete: product.offers.length > 0 && product.offers.every((offer) => offer.lastSeenAt >= startedAt),
      currentPrice: cheapest?.price ?? null,
      storeName: cheapest?.store.name ?? null,
    });
  }

  return result;
}

async function applyObservations(
  prismaClient: AlertPrismaClient,
  alerts: Array<{
    armed: boolean;
    crossingVersion: number;
    id: number;
    product: { brandKey: string | null; id: number; modelSlug: string | null; name: string };
    productId: number;
    subscriptionId: number;
    targetPrice: number;
  }>,
  observations: Map<number, ProductObservation>,
  observedAt: Date,
) {
  let triggered = 0;
  for (const alert of alerts) {
    const observation = observations.get(alert.productId);
    if (!observation) continue;
    const decision = evaluateAlert(
      { armed: alert.armed, crossingVersion: alert.crossingVersion, targetPrice: alert.targetPrice },
      observation,
    );
    if (decision.kind === "stale") continue;

    const update = {
      armed: decision.nextArmed,
      crossingVersion: decision.nextVersion,
      lastObservedPrice: observation.currentPrice,
      lastObservedAt: observedAt,
      ...(decision.kind === "trigger" ? { lastTriggeredAt: observedAt } : {}),
    };
    const created = await prismaClient.$transaction(async (tx) => {
      const changed = await tx.webPushPriceAlert.updateMany({
        where: { id: alert.id, armed: alert.armed, crossingVersion: alert.crossingVersion, enabled: true },
        data: update,
      });
      if (changed.count !== 1 || decision.kind !== "trigger" || observation.currentPrice === null) return false;
      await tx.webPushDelivery.create({
        data: {
          alertId: alert.id,
          crossingVersion: decision.nextVersion,
          observedPrice: observation.currentPrice,
          storeName: observation.storeName ?? "SoloWeed",
        },
      });
      return true;
    });
    if (created) triggered += 1;
  }
  return triggered;
}

export async function deliverPending(
  runId: number,
  deps: AlertRunDependencies = defaultDependencies,
): Promise<DeliverPendingResult> {
  const now = deps.now();

  await deps.prisma.webPushDelivery.updateMany({
    where: { status: "sending", attempts: { lt: MAX_PUSH_DELIVERY_ATTEMPTS }, nextAttemptAt: { lte: now } },
    data: { status: "pending", lastError: "lease de entrega expirada; se reintenta" },
  });
  await deps.prisma.webPushDelivery.updateMany({
    where: { status: "sending", attempts: { gte: MAX_PUSH_DELIVERY_ATTEMPTS }, nextAttemptAt: { lte: now } },
    data: { status: "failed", lastError: "lease de entrega expirada" },
  });

  const candidates = await deps.prisma.webPushDelivery.findMany({
    where: {
      status: "pending",
      attempts: { lt: MAX_PUSH_DELIVERY_ATTEMPTS },
      nextAttemptAt: { lte: now },
      alert: { enabled: true, subscription: { enabled: true } },
    },
    include: {
      alert: {
        include: {
          subscription: true,
          product: { select: { id: true, name: true, brandKey: true, modelSlug: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  if (candidates.length === 0) {
    return { attempted: 0, errors: 0, failed: 0, sent: 0 };
  }

  const pushConfig = deps.getWebPushConfig();
  const encryptionConfigured = deps.isPushEncryptionConfigured();
  if (!pushConfig.configured || !encryptionConfigured) {
    console.warn("Alertas: Web Push no configurado; se preservan intentos sin reclamar entregas.");
    return {
      attempted: 0,
      errors: candidates.length,
      failed: 0,
      missingConfig: true,
      sent: 0,
    };
  }

  const claimed: CandidateDelivery[] = [];
  for (const candidate of candidates) {
    const result = await deps.prisma.webPushDelivery.updateMany({
      where: {
        id: candidate.id,
        status: "pending",
        attempts: candidate.attempts,
        nextAttemptAt: { lte: now },
        alert: { enabled: true, subscription: { enabled: true } },
      },
      data: { status: "sending", attempts: { increment: 1 }, nextAttemptAt: new Date(now.getTime() + CLAIM_LEASE_MS) },
    });
    if (result.count === 1) {
      claimed.push({ ...candidate, attempts: candidate.attempts + 1 });
    }
  }

  if (claimed.length === 0) {
    return { attempted: 0, errors: 0, failed: 0, sent: 0 };
  }

  const bySubscription = new Map<number, CandidateDelivery[]>();
  for (const delivery of claimed) {
    const list = bySubscription.get(delivery.alert.subscriptionId) ?? [];
    list.push(delivery);
    bySubscription.set(delivery.alert.subscriptionId, list);
  }

  let sent = 0;
  let errors = 0;
  let failed = 0;

  for (const [subscriptionId, deliveries] of bySubscription) {
    const subscription = deliveries[0].alert.subscription;
    if (!subscription.enabled) {
      await deps.prisma.webPushDelivery.updateMany({
        where: { id: { in: deliveries.map((d) => d.id) }, status: "sending" },
        data: { status: "failed", lastError: "suscripcion deshabilitada" },
      });
      failed += deliveries.length;
      errors += deliveries.length;
      continue;
    }

    let pushSubscription;
    try {
      pushSubscription = deps.decryptPushSubscription(subscription.encryptedPayload);
    } catch {
      errors += deliveries.length;
      failed += deliveries.length;
      await deps.prisma.webPushDelivery.updateMany({
        where: { id: { in: deliveries.map((d) => d.id) }, status: "sending" },
        data: { status: "failed", lastError: "payload de suscripcion invalido" },
      });
      await deps.prisma.webPushSubscription.update({
        where: { id: subscriptionId },
        data: { enabled: false, failureCount: { increment: 1 }, lastFailureAt: now },
      }).catch(() => undefined);
      continue;
    }

    if (shouldBundleNotifications(deliveries.length)) {
      const notification: WebPushNotification = {
        title: `${deliveries.length} alertas de precio alcanzadas`,
        body: "Revisa tus productos vigilados en SoloWeed.",
        url: "/alertas",
        tag: `alerts-summary-${runId}-${subscriptionId}`,
      };
      try {
        await deps.sendWebPushNotification(pushSubscription, notification, { topic: `sum${runId}${subscriptionId}` });
        await deps.prisma.$transaction([
          deps.prisma.webPushDelivery.updateMany({
            where: { id: { in: deliveries.map((delivery) => delivery.id) }, status: "sending" },
            data: { status: "sent", sentAt: now, nextAttemptAt: now },
          }),
          deps.prisma.webPushSubscription.update({
            where: { id: subscriptionId },
            data: { failureCount: 0, lastSuccessAt: now, lastFailureAt: null, lastSeenAt: now },
          }),
        ]);
        sent += deliveries.length;
      } catch (error) {
        const firstDecision = classifyDeliveryFailure(error, deliveries[0].attempts, now);

        if (firstDecision.action === "expire") {
          await deps.prisma.webPushSubscription.delete({ where: { id: subscriptionId } }).catch(() => undefined);
          await deps.prisma.webPushDelivery.updateMany({
            where: { id: { in: deliveries.map((d) => d.id) }, status: "sending" },
            data: { status: "failed", lastError: firstDecision.lastError },
          }).catch(() => undefined);
          errors += deliveries.length;
          failed += deliveries.length;
          continue;
        }

        errors += deliveries.length;
        const updates = deliveries.map((delivery) => {
          const decision = classifyDeliveryFailure(error, delivery.attempts, now);
          const nextStatus = decision.action === "retry" ? "pending" : "failed";
          if (nextStatus === "failed") failed += 1;
          return deps.prisma.webPushDelivery.updateMany({
            where: { id: delivery.id, status: "sending" },
            data: {
              status: nextStatus,
              lastError: decision.lastError,
              ...(decision.nextAttemptAt ? { nextAttemptAt: decision.nextAttemptAt } : {}),
            },
          });
        });

        await deps.prisma.$transaction([
          ...updates,
          deps.prisma.webPushSubscription.update({
            where: { id: subscriptionId },
            data: { failureCount: { increment: 1 }, lastFailureAt: now },
          }),
        ]);
      }
    } else {
      let subscriptionHasSuccess = false;
      let subscriptionHasFailure = false;
      let isSubscriptionExpired = false;

      for (let index = 0; index < deliveries.length; index++) {
        const delivery = deliveries[index];
        const product = delivery.alert.product;
        const url = product.brandKey && product.modelSlug ? productPath(product.brandKey, product.modelSlug) : "/alertas";
        const notification: WebPushNotification = {
          title: `¡Bajó a $${delivery.observedPrice.toLocaleString("es-CL")}!`,
          body: `${product.name} alcanzó tu objetivo en ${delivery.storeName}.`,
          url,
          tag: `price-alert-${delivery.alertId}`,
          productId: product.id,
        };

        try {
          await deps.sendWebPushNotification(pushSubscription, notification, {
            topic: notificationTopic(delivery.alertId, delivery.crossingVersion),
          });
          await deps.prisma.webPushDelivery.updateMany({
            where: { id: delivery.id, status: "sending" },
            data: { status: "sent", sentAt: now, nextAttemptAt: now },
          });
          sent += 1;
          subscriptionHasSuccess = true;
        } catch (error) {
          const decision = classifyDeliveryFailure(error, delivery.attempts, now);

          if (decision.action === "expire") {
            await deps.prisma.webPushSubscription.delete({ where: { id: subscriptionId } }).catch(() => undefined);
            const remainingDeliveries = deliveries.slice(index).map((d) => d.id);
            await deps.prisma.webPushDelivery.updateMany({
              where: { id: { in: remainingDeliveries }, status: "sending" },
              data: { status: "failed", lastError: decision.lastError },
            }).catch(() => undefined);
            errors += remainingDeliveries.length;
            failed += remainingDeliveries.length;
            isSubscriptionExpired = true;
            break;
          }

          errors += 1;
          if (decision.action === "fail") failed += 1;
          subscriptionHasFailure = true;

          await deps.prisma.webPushDelivery.updateMany({
            where: { id: delivery.id, status: "sending" },
            data: {
              status: decision.action === "retry" ? "pending" : "failed",
              lastError: decision.lastError,
              ...(decision.nextAttemptAt ? { nextAttemptAt: decision.nextAttemptAt } : {}),
            },
          });
        }
      }

      if (!isSubscriptionExpired) {
        if (subscriptionHasSuccess) {
          await deps.prisma.webPushSubscription.update({
            where: { id: subscriptionId },
            data: {
              lastSuccessAt: now,
              lastSeenAt: now,
              ...(subscriptionHasFailure
                ? { failureCount: { increment: 1 }, lastFailureAt: now }
                : { failureCount: 0, lastFailureAt: null }),
            },
          }).catch(() => undefined);
        } else if (subscriptionHasFailure) {
          await deps.prisma.webPushSubscription.update({
            where: { id: subscriptionId },
            data: { failureCount: { increment: 1 }, lastFailureAt: now },
          }).catch(() => undefined);
        }
      }
    }
  }

  return { attempted: claimed.length, errors, failed, sent };
}

async function cleanupOldData(prismaClient: AlertPrismaClient, now: Date) {
  const deliveryCutoff = new Date(now.getTime() - 90 * 24 * 60 * 60_000);
  const runCutoff = new Date(now.getTime() - 90 * 24 * 60 * 60_000);
  await prismaClient.webPushDelivery.deleteMany({
    where: { createdAt: { lt: deliveryCutoff }, status: { in: ["sent", "failed"] } },
  }).catch(() => undefined);
  await prismaClient.webPushRun.deleteMany({
    where: { startedAt: { lt: runCutoff } },
  }).catch(() => undefined);
}

const isDirectRun = process.argv[1]
  ? import.meta.url === pathToFileURL(process.argv[1]).href
  : false;

if (isDirectRun) {
  runPriceAlerts()
    .then((result) => {
      if (result.status === "degraded") {
        console.warn(`Alertas: corrida finalizada en estado degraded (errores=${result.errors}, enviadas=${result.notificationsSent})`);
        process.exitCode = 2;
      } else if (result.status === "failed") {
        console.error(`Alertas: corrida finalizada en estado failed (errores=${result.errors})`);
        process.exitCode = 1;
      } else {
        process.exitCode = 0;
      }
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await defaultPrisma.$disconnect();
    });
}
