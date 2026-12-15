import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { disablePush, PushClientError, syncPushAlerts } from "../src/lib/push-client";
import type { PriceAlert } from "../src/lib/price-alerts";

const alert: PriceAlert = {
  productId: 42,
  title: "RAW Classic",
  href: "/productos/raw/classic",
  targetPrice: 9000,
  currentPrice: 10000,
  category: "Papelillos",
  brand: "RAW",
  storeCount: 2,
  imageUrl: null,
  createdAt: "2026-08-25T12:00:00.000Z",
};

const originalFetch = globalThis.fetch;
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");

afterEach(() => {
  globalThis.fetch = originalFetch;
  restoreGlobal("window", originalWindow);
  restoreGlobal("navigator", originalNavigator);
});

describe("cliente local de Web Push", () => {
  it("trata una suscripcion de navegador inexistente como suscripcion perdida", async () => {
    installBrowser({ subscription: null });
    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls += 1;
      return jsonResponse({ alertCount: 1 });
    };

    await assert.rejects(
      syncPushAlerts([alert]),
      (error: unknown) => error instanceof PushClientError && error.code === "gone",
    );
    assert.equal(fetchCalls, 0);
  });

  it("mapea una excepcion de Service Worker durante la sincronizacion a suscripcion perdida", async () => {
    installBrowser({ subscription: fakeSubscription(), registrationFailure: true });
    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls += 1;
      return jsonResponse({ alertCount: 1 });
    };

    await assert.rejects(
      syncPushAlerts([alert]),
      (error: unknown) => error instanceof PushClientError && error.code === "gone",
    );
    assert.equal(fetchCalls, 0);
  });

  it("mapea HTTP 401 del servidor a suscripcion perdida", async () => {
    installBrowser({ subscription: fakeSubscription() });
    globalThis.fetch = async () => jsonResponse({ error: "La suscripcion push no esta activa." }, 401);

    await assert.rejects(
      syncPushAlerts([alert]),
      (error: unknown) => error instanceof PushClientError && error.code === "gone",
    );
  });

  it("sincroniza el estado local con el servidor al volver online", async () => {
    installBrowser({ subscription: fakeSubscription() });
    let request: RequestInit | undefined;
    globalThis.fetch = async (_input, init) => {
      request = init;
      return jsonResponse({ alertCount: 1, ignoredProductIds: [] });
    };

    const result = await syncPushAlerts([alert]);

    assert.deepEqual(result, { alertCount: 1, ignoredProductIds: [] });
    assert.equal(request?.method, "POST");
    assert.deepEqual(JSON.parse(String(request?.body)), {
      subscription: { endpoint: "https://fcm.googleapis.com/fcm/send/example", keys: {} },
      alerts: [{ productId: 42, targetPrice: 9000 }],
    });
  });

  it("conserva la suscripcion local si el DELETE remoto falla", async () => {
    let unsubscribeCalls = 0;
    installBrowser({
      subscription: {
        ...fakeSubscription(),
        unsubscribe: async () => {
          unsubscribeCalls += 1;
          return true;
        },
      },
    });
    globalThis.fetch = async () => jsonResponse({ error: "Servidor no disponible." }, 503);

    await assert.rejects(
      disablePush(),
      (error: unknown) => error instanceof PushClientError && error.code === "request",
    );
    assert.equal(unsubscribeCalls, 0);
  });

  it("desactiva primero en servidor y luego revoca la suscripcion local", async () => {
    const sequence: string[] = [];
    installBrowser({
      subscription: {
        ...fakeSubscription(),
        unsubscribe: async () => {
          sequence.push("unsubscribe");
          return true;
        },
      },
    });
    globalThis.fetch = async () => {
      sequence.push("delete");
      return jsonResponse({ subscribed: false });
    };

    await disablePush();
    assert.deepEqual(sequence, ["delete", "unsubscribe"]);
  });

  it("conserva el exito remoto si la API local del navegador falla", async () => {
    installBrowser({ subscription: fakeSubscription(), registrationFailure: true });
    globalThis.fetch = async () => jsonResponse({ subscribed: false });

    assert.deepEqual(await disablePush(), { subscribed: false });
  });
});

function installBrowser({
  subscription,
  registrationFailure = false,
}: {
  subscription: { unsubscribe?: () => Promise<boolean>; toJSON?: () => unknown } | null;
  registrationFailure?: boolean;
}) {
  const registration = {
    pushManager: {
      getSubscription: async () => subscription,
    },
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      PushManager: class PushManager {},
      Notification: {},
      matchMedia: () => ({ matches: false }),
    },
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      serviceWorker: {
        getRegistration: async () => {
          if (registrationFailure) throw new Error("API local no disponible");
          return registration;
        },
      },
    },
  });
}

function fakeSubscription() {
  return {
    toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/example", keys: {} }),
    unsubscribe: async () => true,
  };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function restoreGlobal(name: "window" | "navigator", descriptor: PropertyDescriptor | undefined) {
  if (descriptor) Object.defineProperty(globalThis, name, descriptor);
  else delete (globalThis as Record<string, unknown>)[name];
}
