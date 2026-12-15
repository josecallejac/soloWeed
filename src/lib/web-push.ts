import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import * as webpush from "web-push";
import type { PushSubscription as WebPushSubscriptionPayload, RequestOptions, SendResult } from "web-push";
import { resolveClientIp } from "./login-client-ip";
import { SITE_URL } from "./site";
import { MAX_PRICE_ALERT_TARGET } from "./price-alerts";

export const PUSH_COOKIE_NAME = "soloweed_push";
export const MAX_PUSH_ALERTS = 50;
export const PUSH_MUTATION_LIMIT = 20;
export const PUSH_MUTATION_WINDOW_MS = 60_000;

const ENCRYPTION_AAD = Buffer.from("soloweed-web-push-v1", "utf8");

export type PushAlertInput = {
  productId: number;
  targetPrice: number;
};

export type WebPushConfig = {
  configured: boolean;
  privateKey: string | null;
  publicKey: string | null;
  subject: string | null;
};

export type WebPushNotification = {
  title: string;
  body: string;
  url: string;
  tag: string;
  productId?: number;
};

export function getWebPushConfig(): WebPushConfig {
  const publicKey = process.env.WEB_PUSH_VAPID_PUBLIC_KEY?.trim() || null;
  const privateKey = process.env.WEB_PUSH_VAPID_PRIVATE_KEY?.trim() || null;
  const subject = process.env.WEB_PUSH_VAPID_SUBJECT?.trim() || null;
  const configured = Boolean(
    publicKey &&
    privateKey &&
    subject &&
    isVapidSubject(subject) &&
    isVapidKey(publicKey, 65) &&
    isVapidKey(privateKey, 32),
  );

  return { configured, privateKey, publicKey, subject };
}

export function assertWebPushConfigured() {
  const config = getWebPushConfig();
  if (!config.configured || !config.publicKey || !config.privateKey || !config.subject) {
    throw new Error("Web Push no está configurado");
  }
  return config;
}

export function configureWebPush() {
  const config = assertWebPushConfigured();
  webpush.setVapidDetails(config.subject!, config.publicKey!, config.privateKey!);
  return config;
}

export function isPushEncryptionConfigured() {
  try {
    getEncryptionKey();
    return true;
  } catch {
    return false;
  }
}

export function isVapidSubject(value: string) {
  if (value.startsWith("mailto:")) return value.length > "mailto:".length;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export function isAllowedPushEndpoint(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) {
    return false;
  }

  const host = url.hostname.toLowerCase();
  return (
    host === "fcm.googleapis.com" ||
    host.endsWith(".fcm.googleapis.com") ||
    host === "updates.push.services.mozilla.com" ||
    host.endsWith(".push.services.mozilla.com") ||
    host === "web.push.apple.com" ||
    host.endsWith(".push.apple.com") ||
    host.endsWith(".notify.windows.com")
  );
}

export function validatePushSubscription(value: unknown): { ok: true; subscription: WebPushSubscriptionPayload } | { ok: false; error: string } {
  if (!value || typeof value !== "object") return { ok: false, error: "Suscripción inválida." };
  const candidate = value as Partial<WebPushSubscriptionPayload>;
  if (typeof candidate.endpoint !== "string" || !isAllowedPushEndpoint(candidate.endpoint)) {
    return { ok: false, error: "El endpoint push no es válido." };
  }

  const keys = candidate.keys;
  if (!keys || typeof keys !== "object" || !isBase64UrlBytes(keys.p256dh, 65) || !isBase64UrlBytes(keys.auth, 16)) {
    return { ok: false, error: "Faltan las claves de la suscripción push." };
  }

  if (candidate.expirationTime !== undefined && candidate.expirationTime !== null &&
      (typeof candidate.expirationTime !== "number" || !Number.isFinite(candidate.expirationTime))) {
    return { ok: false, error: "La expiración de la suscripción no es válida." };
  }

  return {
    ok: true,
    subscription: {
      endpoint: candidate.endpoint,
      expirationTime: candidate.expirationTime ?? null,
      keys: { p256dh: keys.p256dh, auth: keys.auth },
    },
  };
}

function isBase64Url(value: unknown): value is string {
  return typeof value === "string" && value.length >= 16 && value.length <= 512 && /^[A-Za-z0-9_-]+$/.test(value);
}

function isBase64UrlBytes(value: unknown, bytes: number): value is string {
  return isBase64Url(value) && Buffer.from(value, "base64url").length === bytes;
}

function isVapidKey(value: string, bytes: number) {
  return isBase64Url(value) && Buffer.from(value, "base64url").length === bytes;
}

export function normalizePushAlerts(value: unknown): PushAlertInput[] | null {
  if (!Array.isArray(value) || value.length > MAX_PUSH_ALERTS) return null;
  const result: PushAlertInput[] = [];
  const seen = new Set<number>();

  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const candidate = item as Partial<PushAlertInput>;
    if (!Number.isInteger(candidate.productId) || candidate.productId! <= 0 ||
        !Number.isInteger(candidate.targetPrice) || candidate.targetPrice! <= 0 || candidate.targetPrice! > MAX_PRICE_ALERT_TARGET) {
      return null;
    }
    if (seen.has(candidate.productId!)) continue;
    seen.add(candidate.productId!);
    result.push({ productId: candidate.productId!, targetPrice: candidate.targetPrice! });
  }

  return result;
}

export function endpointHash(endpoint: string) {
  return createHash("sha256").update(endpoint, "utf8").digest("hex");
}

export function createManagementToken() {
  return randomBytes(32).toString("base64url");
}

export function hashManagementToken(token: string) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function encryptPushSubscription(subscription: WebPushSubscriptionPayload) {
  const key = getEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(ENCRYPTION_AAD);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(subscription), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", encode(iv), encode(tag), encode(encrypted)].join(".");
}

export function decryptPushSubscription(value: string): WebPushSubscriptionPayload {
  const [version, ivText, tagText, encryptedText] = value.split(".");
  if (version !== "v1" || !ivText || !tagText || !encryptedText) throw new Error("Payload push cifrado inválido");
  const decipher = createDecipheriv("aes-256-gcm", getEncryptionKey(), decode(ivText));
  decipher.setAAD(ENCRYPTION_AAD);
  decipher.setAuthTag(decode(tagText));
  const raw = Buffer.concat([decipher.update(decode(encryptedText)), decipher.final()]).toString("utf8");
  const result = validatePushSubscription(JSON.parse(raw));
  if (!result.ok) throw new Error("Payload push descifrado inválido");
  return result.subscription;
}

function getEncryptionKey() {
  const value = process.env.PUSH_SUBSCRIPTION_ENCRYPTION_KEY?.trim();
  if (!value) throw new Error("PUSH_SUBSCRIPTION_ENCRYPTION_KEY no está configurada");

  if (/^[0-9a-f]{64}$/i.test(value)) return Buffer.from(value, "hex");
  if (isBase64Url(value)) {
    const base64 = Buffer.from(value, "base64url");
    if (base64.length === 32) return base64;
  }
  throw new Error("PUSH_SUBSCRIPTION_ENCRYPTION_KEY debe ser una clave de 32 bytes en base64url o hex");
}

function encode(value: Buffer) {
  return value.toString("base64url");
}

function decode(value: string) {
  return Buffer.from(value, "base64url");
}

export function getRequestOrigin(request: Request) {
  return request.headers.get("origin")?.trim() || null;
}

function getAllowedOrigins(request: Request) {
  const allowed = new Set<string>([SITE_URL]);
  if (process.env.NODE_ENV !== "production") {
    try {
      allowed.add(new URL(request.url).origin);
    } catch {
      // ignore invalid request.url in unit tests
    }
  }
  return allowed;
}

export function isSameOriginRequest(request: Request) {
  const allowed = getAllowedOrigins(request);
  const origin = getRequestOrigin(request);
  if (origin) {
    return allowed.has(origin);
  }
  const referer = request.headers.get("referer")?.trim();
  if (referer) {
    try {
      return allowed.has(new URL(referer).origin);
    } catch {
      return false;
    }
  }
  return false;
}

const MAX_MUTATION_BUCKETS = 10_000;
const mutationBuckets = new Map<string, { count: number; resetAt: number }>();

export function allowPushMutation(request: Request) {
  const key = resolveClientIp(request.headers);
  const now = Date.now();
  if (mutationBuckets.size >= MAX_MUTATION_BUCKETS) {
    for (const [bucketKey, value] of mutationBuckets) {
      if (value.resetAt <= now) mutationBuckets.delete(bucketKey);
    }
    while (mutationBuckets.size >= MAX_MUTATION_BUCKETS) {
      const oldest = mutationBuckets.keys().next().value;
      if (oldest === undefined) break;
      mutationBuckets.delete(oldest);
    }
  }
  const bucket = mutationBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    mutationBuckets.set(key, { count: 1, resetAt: now + PUSH_MUTATION_WINDOW_MS });
    return true;
  }
  if (bucket.count >= PUSH_MUTATION_LIMIT) return false;
  bucket.count += 1;
  return true;
}

export function resetPushMutationBucketsForTest() {
  mutationBuckets.clear();
}

export function notificationPayload(notification: WebPushNotification) {
  const url = safeNotificationUrl(notification.url);
  return JSON.stringify({
    title: notification.title,
    body: notification.body,
    url,
    tag: notification.tag.slice(0, 64),
    productId: notification.productId,
  });
}

export function safeNotificationUrl(value: string) {
  try {
    const url = new URL(value, SITE_URL);
    if (url.origin !== SITE_URL) return "/alertas";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/alertas";
  }
}

export async function sendWebPushNotification(
  subscription: WebPushSubscriptionPayload,
  notification: WebPushNotification,
  options: Pick<RequestOptions, "TTL" | "urgency" | "topic"> = {},
): Promise<SendResult> {
  configureWebPush();
  return webpush.sendNotification(subscription, notificationPayload(notification), {
    TTL: options.TTL ?? 86_400,
    urgency: options.urgency ?? "normal",
    ...(options.topic ? { topic: options.topic.slice(0, 32) } : {}),
  });
}

export function pushErrorStatus(error: unknown) {
  if (!error || typeof error !== "object") return null;
  const statusCode = (error as { statusCode?: unknown }).statusCode;
  return typeof statusCode === "number" ? statusCode : null;
}

export function isExpiredPushStatus(status: number | null) {
  return status === 404 || status === 410;
}

export function isRetryablePushStatus(status: number | null) {
  return status === 408 || status === 425 || status === 429 || (status !== null && status >= 500 && status <= 599);
}
