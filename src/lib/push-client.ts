import type { PriceAlert } from "./price-alerts";

export type PushStatusResponse = {
  alertCount: number;
  available: boolean;
  lastSeenAt: string | null;
  publicKey: string | null;
  subscribed: boolean;
};

type PushResponsePayload = {
  error?: string;
  [key: string]: unknown;
};

export class PushClientError extends Error {
  code: "config" | "denied" | "gone" | "unsupported" | "request";

  constructor(message: string, code: PushClientError["code"]) {
    super(message);
    this.name = "PushClientError";
    this.code = code;
  }
}

export function supportsPush() {
  return typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;
}

export function isStandaloneDisplay() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}

export async function getPushStatus(): Promise<PushStatusResponse> {
  const response = await fetch("/api/alertas/push", { cache: "no-store" });
  const payload = await readPayload(response);
  if (!response.ok) throw new PushClientError(payload.error ?? "No se pudo consultar el estado push.", "request");
  return payload as PushStatusResponse;
}

export async function enablePush(alerts: readonly PriceAlert[]) {
  if (!supportsPush()) {
    throw new PushClientError("Este navegador no admite notificaciones push.", "unsupported");
  }
  if (isIosLikeBrowserWithoutStandalone()) {
    throw new PushClientError("En iPhone/iPad agrega SoloWeed a la pantalla de inicio y abre la app desde ahí.", "unsupported");
  }

  // En iOS/iPadOS WebKit el permiso debe solicitarse dentro del gesto que
  // inicio la accion; no esperes una peticion de red antes del prompt.
  if (Notification.permission !== "granted") {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      throw new PushClientError("El permiso de notificaciones fue rechazado. Puedes habilitarlo desde los ajustes del navegador.", "denied");
    }
  }

  const status = await getPushStatus();
  if (!status.available || !status.publicKey) {
    throw new PushClientError("Las notificaciones push todavía no están habilitadas en SoloWeed.", "config");
  }

  const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeVapidKey(status.publicKey),
    });
  }

  const response = await fetch("/api/alertas/push", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ subscription: subscription.toJSON(), alerts: serializeAlerts(alerts) }),
  });
  const payload = await readPayload(response);
  if (!response.ok) throw new PushClientError(payload.error ?? "No se pudo activar el push.", "request");
  return payload as { alertCount: number; ignoredProductIds?: number[]; subscribed: boolean };
}

export async function syncPushAlerts(alerts: readonly PriceAlert[]) {
  let registration: ServiceWorkerRegistration | undefined;
  let subscription: PushSubscription | null = null;
  try {
    registration = await navigator.serviceWorker.getRegistration("/");
    subscription = registration ? await registration.pushManager.getSubscription() : null;
  } catch {
    throw new PushClientError("La suscripción del navegador ya no existe.", "gone");
  }
  if (!registration) throw new PushClientError("La suscripción del navegador ya no existe.", "gone");
  if (!subscription) throw new PushClientError("La suscripción del navegador ya no existe.", "gone");
  const response = await fetch("/api/alertas/push", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ subscription: subscription.toJSON(), alerts: serializeAlerts(alerts) }),
  });
  const payload = await readPayload(response);
  if (!response.ok) throw new PushClientError(payload.error ?? "No se pudieron sincronizar las alertas.", response.status === 401 ? "gone" : "request");
  return payload as { alertCount: number; ignoredProductIds?: number[] };
}

/**
 * Best-effort background sync for mutations triggered outside `/alertas`
 * (e.g. from product detail pages). Does nothing unless the browser already
 * has notification permission and an active PushSubscription.
 */
export async function syncPushAlertsIfSubscribed(alerts: readonly PriceAlert[]): Promise<boolean> {
  if (!supportsPush() || Notification.permission !== "granted") {
    return false;
  }
  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    const subscription = registration ? await registration.pushManager.getSubscription() : null;
    if (!subscription) return false;
    await syncPushAlerts(alerts);
    return true;
  } catch {
    return false;
  }
}

export async function disablePush() {
  // Keep the browser subscription while the server is unreachable. If the
  // DELETE fails after a local unsubscribe, the server would keep an active
  // endpoint that this device can no longer re-register or remove cleanly.
  const response = await fetch("/api/alertas/push", { method: "DELETE" });
  const payload = await readPayload(response);
  if (!response.ok) throw new PushClientError(payload.error ?? "No se pudieron desactivar las notificaciones.", "request");

  if (supportsPush()) {
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = registration ? await registration.pushManager.getSubscription() : null;
      await subscription?.unsubscribe().catch(() => false);
    } catch {
      // The server is already disabled. A browser API failure must not make
      // the UI report a failed operation or keep the management cookie active.
    }
  }
  return payload as { subscribed: false };
}

function serializeAlerts(alerts: readonly PriceAlert[]) {
  return alerts.map((alert) => ({ productId: alert.productId, targetPrice: alert.targetPrice }));
}

function decodeVapidKey(value: string) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from([...raw].map((character) => character.charCodeAt(0)));
}

function isIosLikeBrowserWithoutStandalone() {
  if (isStandaloneDisplay()) return false;
  const userAgent = navigator.userAgent.toLowerCase();
  const isIos = /iphone|ipad|ipod/.test(userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return isIos;
}

async function readPayload(response: Response): Promise<PushResponsePayload> {
  try {
    const value = await response.json();
    return value && typeof value === "object" ? value as PushResponsePayload : {};
  } catch {
    return {};
  }
}
