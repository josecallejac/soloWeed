import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { PushSubscription as WebPushSubscriptionPayload } from "web-push";
import { prisma } from "@/lib/prisma";
import {
  PUSH_COOKIE_NAME,
  allowPushMutation,
  createManagementToken,
  endpointHash,
  getWebPushConfig,
  hashManagementToken,
  isPushEncryptionConfigured,
  isSameOriginRequest,
  normalizePushAlerts,
  validatePushSubscription,
  encryptPushSubscription,
  type PushAlertInput,
} from "@/lib/web-push";

export const dynamic = "force-dynamic";

const COOKIE_MAX_AGE = 365 * 24 * 60 * 60;
const MAX_BODY_BYTES = 32_768;
let pushStorageVerified = false;
const JSON_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  "X-Robots-Tag": "noindex, nofollow",
};

type PushRequestBody = {
  alerts?: unknown;
  subscription?: unknown;
};

export async function GET() {
  const config = getWebPushConfig();
  const token = (await cookies()).get(PUSH_COOKIE_NAME)?.value;
  let storageAvailable = true;
  let record: {
    enabled: boolean;
    lastSeenAt: Date;
    _count: { alerts: number };
  } | null = null;
  try {
    if (token) {
      record = await prisma.webPushSubscription.findUnique({
        where: { managementTokenHash: hashManagementToken(token) },
        select: { enabled: true, lastSeenAt: true, _count: { select: { alerts: { where: { enabled: true } } } } },
      });
      pushStorageVerified = true;
    } else if (!pushStorageVerified) {
      await prisma.webPushSubscription.findFirst({ select: { id: true } });
      pushStorageVerified = true;
    }
  } catch (error) {
    console.error("push status unavailable:", error);
    storageAvailable = false;
  }

  return NextResponse.json({
    available: config.configured && isPushEncryptionConfigured() && storageAvailable,
    publicKey: config.publicKey,
    subscribed: Boolean(record?.enabled),
    alertCount: record?._count.alerts ?? 0,
    lastSeenAt: record?.lastSeenAt.toISOString() ?? null,
  }, { headers: JSON_HEADERS });
}

export async function POST(request: Request) {
  if (!isAllowedMutation(request)) return mutationError();
  if (!getWebPushConfig().configured || !isPushEncryptionConfigured()) return errorResponse("Las notificaciones push no están habilitadas.", 503);

  const body = await readBody(request);
  if (!body) return errorResponse("Solicitud JSON inválida.", 400);
  const subscriptionResult = validatePushSubscription(body.subscription);
  if (!subscriptionResult.ok) return errorResponse(subscriptionResult.error, 400);
  const alerts = normalizePushAlerts(body.alerts ?? []);
  if (!alerts) return errorResponse("La lista de alertas no es válida.", 400);

  try {
    const result = await registerSubscription(subscriptionResult.subscription, alerts);
    const response = NextResponse.json(result.body, { headers: JSON_HEADERS });
    setManagementCookie(response, result.token);
    return response;
  } catch (error) {
    console.error("push subscription registration failed:", error);
    return errorResponse("No se pudo activar las notificaciones.", 503);
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request) || !allowPushMutation(request)) return mutationError();
  const token = (await cookies()).get(PUSH_COOKIE_NAME)?.value;

  try {
    if (token) {
      await prisma.webPushSubscription.deleteMany({ where: { managementTokenHash: hashManagementToken(token) } });
    }
    const response = NextResponse.json({ subscribed: false }, { headers: JSON_HEADERS });
    response.cookies.set(PUSH_COOKIE_NAME, "", {
      expires: new Date(0),
      httpOnly: true,
      path: "/api/alertas/push",
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
    });
    return response;
  } catch (error) {
    console.error("push subscription delete failed:", error);
    return errorResponse("No se pudo desactivar las notificaciones.", 503);
  }
}

async function registerSubscription(
  subscription: WebPushSubscriptionPayload,
  alerts: PushAlertInput[],
) {
  const endpoint = endpointHash(subscription.endpoint);
  const currentCookie = (await cookies()).get(PUSH_COOKIE_NAME)?.value;
  const currentHash = currentCookie ? hashManagementToken(currentCookie) : null;
  const [existing, currentRecord] = await Promise.all([
    prisma.webPushSubscription.findUnique({ where: { endpointHash: endpoint }, select: { id: true, managementTokenHash: true } }),
    currentHash
      ? prisma.webPushSubscription.findUnique({ where: { managementTokenHash: currentHash }, select: { id: true } })
      : Promise.resolve(null),
  ]);
  const token = existing && currentHash === existing.managementTokenHash ? currentCookie! : createManagementToken();
  const record = await prisma.webPushSubscription.upsert({
    where: { endpointHash: endpoint },
    update: {
      encryptedPayload: encryptPushSubscription(subscription),
      managementTokenHash: hashManagementToken(token),
      enabled: true,
      failureCount: 0,
      lastFailureAt: null,
      lastSeenAt: new Date(),
    },
    create: {
      endpointHash: endpoint,
      encryptedPayload: encryptPushSubscription(subscription),
      managementTokenHash: hashManagementToken(token),
      lastSeenAt: new Date(),
    },
    select: { id: true },
  });
  const sync = await syncSubscriptionAlerts(record.id, alerts);
  if (currentRecord && currentRecord.id !== record.id) {
    await prisma.webPushSubscription.deleteMany({ where: { id: currentRecord.id } });
  }
  return { token, body: { subscribed: true, ...sync } };
}

async function syncSubscriptionAlerts(subscriptionId: number, alerts: PushAlertInput[]) {
  const ids = alerts.map((alert) => alert.productId);
  const products = ids.length > 0
    ? await prisma.product.findMany({
        where: { id: { in: ids }, brandKey: { not: null }, modelSlug: { not: null } },
        select: {
          id: true,
          offers: {
            where: { store: { enabled: true }, price: { gt: 0 }, inStock: true, currency: "CLP" },
            select: { price: true },
          },
        },
      })
    : [];
  const productsById = new Map(products.map((product) => [product.id, product]));
  const accepted = alerts.filter((alert) => productsById.has(alert.productId));
  const acceptedIds = accepted.map((alert) => alert.productId);

  await prisma.$transaction(async (tx) => {
    const existing = acceptedIds.length > 0
      ? await tx.webPushPriceAlert.findMany({
          where: { subscriptionId, productId: { in: acceptedIds } },
          select: { productId: true, targetPrice: true },
        })
      : [];
    const existingByProduct = new Map(existing.map((alert) => [alert.productId, alert]));

    if (acceptedIds.length > 0) {
      await tx.webPushPriceAlert.deleteMany({ where: { subscriptionId, productId: { notIn: acceptedIds } } });
    } else {
      await tx.webPushPriceAlert.deleteMany({ where: { subscriptionId } });
    }

    for (const alert of accepted) {
      const product = productsById.get(alert.productId)!;
      const prices = product.offers.map((offer) => offer.price).filter((price) => Number.isInteger(price) && price > 0);
      const currentPrice = prices.length > 0 ? Math.min(...prices) : null;
      const previous = existingByProduct.get(alert.productId);
      const targetChanged = !previous || previous.targetPrice !== alert.targetPrice;
      await tx.webPushPriceAlert.upsert({
        where: { subscriptionId_productId: { subscriptionId, productId: alert.productId } },
        update: {
          targetPrice: alert.targetPrice,
          enabled: true,
          ...(targetChanged ? { armed: currentPrice === null || currentPrice > alert.targetPrice } : {}),
        },
        create: {
          subscriptionId,
          productId: alert.productId,
          targetPrice: alert.targetPrice,
          armed: currentPrice === null || currentPrice > alert.targetPrice,
        },
      });
    }
  });

  return { alertCount: accepted.length, ignoredProductIds: ids.filter((id) => !productsById.has(id)) };
}

async function readBody(request: Request): Promise<PushRequestBody | null> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) return null;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) return null;
    const value = JSON.parse(raw);
    return value && typeof value === "object" ? value as PushRequestBody : null;
  } catch {
    return null;
  }
}

function isAllowedMutation(request: Request) {
  return request.headers.get("content-type")?.toLowerCase().startsWith("application/json") === true &&
    isSameOriginRequest(request) && allowPushMutation(request);
}

function setManagementCookie(response: NextResponse, token: string) {
  response.cookies.set(PUSH_COOKIE_NAME, token, {
    httpOnly: true,
    maxAge: COOKIE_MAX_AGE,
    path: "/api/alertas/push",
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
  });
}

function mutationError() {
  return errorResponse("Solicitud no permitida.", 403);
}

function errorResponse(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: JSON_HEADERS });
}
