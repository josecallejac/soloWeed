import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isPriceAlert, MAX_PRICE_ALERT_TARGET } from "../src/lib/price-alerts";
import {
  classifyDeliveryFailure,
  evaluateAlert,
  MAX_PUSH_DELIVERY_ATTEMPTS,
  notificationTopic,
  pushRetryDelayMs,
  shouldBundleNotifications,
} from "../src/lib/price-alert-engine";
import {
  decryptPushSubscription,
  encryptPushSubscription,
  endpointHash,
  isPushEncryptionConfigured,
  normalizePushAlerts,
  validatePushSubscription,
} from "../src/lib/web-push";

describe("alertas locales de precio", () => {
  it("acepta una alerta válida", () => {
    assert.equal(isPriceAlert({
      productId: 1,
      title: "RAW Classic",
      href: "/productos/raw/classic",
      targetPrice: 9000,
      currentPrice: 10000,
      category: "Papelillos",
      brand: "RAW",
      storeCount: 2,
      imageUrl: null,
      createdAt: "2026-08-25T12:00:00.000Z",
    }), true);
  });

  it("rechaza objetivos inválidos o datos incompletos", () => {
    assert.equal(isPriceAlert({ productId: 1, title: "RAW", href: "/raw", targetPrice: 0, currentPrice: 1000, category: "Papelillos", brand: null, storeCount: 1, imageUrl: null, createdAt: "now" }), false);
    assert.equal(isPriceAlert({ productId: -1, title: "RAW", href: "/raw", targetPrice: 9000, currentPrice: 1000, category: "Papelillos", brand: null, storeCount: 1, imageUrl: null, createdAt: "now" }), false);
    assert.equal(isPriceAlert({ productId: 1, title: "RAW", href: "https://evil.example/push", targetPrice: 9000, currentPrice: 1000, category: "Papelillos", brand: null, storeCount: 1, imageUrl: null, createdAt: "now" }), false);
    assert.equal(isPriceAlert({ productId: 1, title: "RAW", href: "/raw", targetPrice: 9000.5, currentPrice: 1000, category: "Papelillos", brand: null, storeCount: 1, imageUrl: null, createdAt: "now" }), false);
    assert.equal(isPriceAlert({ productId: 1, title: "RAW", href: "/raw", targetPrice: MAX_PRICE_ALERT_TARGET + 1, currentPrice: 1000, category: "Papelillos", brand: null, storeCount: 1, imageUrl: null, createdAt: "now" }), false);
    assert.equal(isPriceAlert(null), false);
  });
});

describe("motor de cruces push", () => {
  it("dispara una sola vez y solo rearma con una observacion completa por encima", () => {
    const initial = { armed: true, crossingVersion: 0, targetPrice: 9000 };
    const trigger = evaluateAlert(initial, { productId: 1, fresh: true, complete: false, currentPrice: 8800 });
    assert.deepEqual(trigger, { kind: "trigger", nextArmed: false, nextVersion: 1 });

    const held = evaluateAlert({ armed: false, crossingVersion: 1, targetPrice: 9000 }, { productId: 1, fresh: true, complete: true, currentPrice: 8800 });
    assert.deepEqual(held, { kind: "observe", nextArmed: false, nextVersion: 1 });

    const partialHigh = evaluateAlert({ armed: false, crossingVersion: 1, targetPrice: 9000 }, { productId: 1, fresh: true, complete: false, currentPrice: 9500 });
    assert.deepEqual(partialHigh, { kind: "observe", nextArmed: false, nextVersion: 1 });

    const rearmed = evaluateAlert({ armed: false, crossingVersion: 1, targetPrice: 9000 }, { productId: 1, fresh: true, complete: true, currentPrice: 9500 });
    assert.deepEqual(rearmed, { kind: "rearm", nextArmed: true, nextVersion: 1 });
  });

  it("ignora observaciones stale y agrupa solo desde cuatro avisos", () => {
    assert.equal(evaluateAlert({ armed: true, crossingVersion: 2, targetPrice: 1000 }, { productId: 1, fresh: false, complete: false, currentPrice: 500 }).kind, "stale");
    assert.equal(shouldBundleNotifications(3), false);
    assert.equal(shouldBundleNotifications(4), true);
    assert.equal(notificationTopic(42, 3), "a42v3");
  });

  it("aplica el backoff al numero de intento ya reclamado", () => {
    assert.equal(pushRetryDelayMs(1), 5 * 60_000);
    assert.equal(pushRetryDelayMs(2), 30 * 60_000);
    assert.equal(pushRetryDelayMs(3), 6 * 60 * 60_000);
    assert.equal(pushRetryDelayMs(0), 5 * 60_000);
    assert.equal(MAX_PUSH_DELIVERY_ATTEMPTS, 3);
  });

  it("clasifica fallos de entrega distinguiendo expirado, reintento y limite de intentos", () => {
    const now = new Date("2026-11-11T12:00:00.000Z");

    const expired404 = classifyDeliveryFailure({ statusCode: 404 }, 1, now);
    assert.equal(expired404.action, "expire");
    assert.equal(expired404.status, 404);

    const expired410 = classifyDeliveryFailure({ statusCode: 410 }, 2, now);
    assert.equal(expired410.action, "expire");
    assert.equal(expired410.status, 410);

    const retry1 = classifyDeliveryFailure({ statusCode: 503 }, 1, now);
    assert.equal(retry1.action, "retry");
    assert.equal(retry1.delayMs, 5 * 60_000);
    assert.equal(retry1.nextAttemptAt?.toISOString(), "2026-11-11T12:05:00.000Z");

    const retry2 = classifyDeliveryFailure({ statusCode: 429 }, 2, now);
    assert.equal(retry2.action, "retry");
    assert.equal(retry2.delayMs, 30 * 60_000);
    assert.equal(retry2.nextAttemptAt?.toISOString(), "2026-11-11T12:30:00.000Z");

    const thirdFailure = classifyDeliveryFailure({ statusCode: 503 }, 3, now);
    assert.equal(thirdFailure.action, "fail");
    assert.equal(thirdFailure.nextAttemptAt, null);

    const nonRetryable = classifyDeliveryFailure({ statusCode: 400 }, 1, now);
    assert.equal(nonRetryable.action, "fail");
  });
});

describe("contrato seguro de suscripcion push", () => {
  const subscription = {
    endpoint: "https://fcm.googleapis.com/fcm/send/example-token",
    expirationTime: null,
    keys: { p256dh: "a".repeat(87), auth: "b".repeat(22) },
  };

  it("rechaza endpoints externos y acepta los proveedores soportados", () => {
    assert.equal(validatePushSubscription(subscription).ok, true);
    assert.equal(validatePushSubscription({ ...subscription, endpoint: "https://evil.example/push" }).ok, false);
    assert.equal(validatePushSubscription({ ...subscription, endpoint: "http://fcm.googleapis.com/push" }).ok, false);
  });

  it("deduplica productos y limita el payload a cincuenta alertas", () => {
    assert.deepEqual(normalizePushAlerts([{ productId: 1, targetPrice: 9000 }, { productId: 1, targetPrice: 8000 }]), [{ productId: 1, targetPrice: 9000 }]);
    assert.equal(normalizePushAlerts(Array.from({ length: 51 }, (_, index) => ({ productId: index + 1, targetPrice: 9000 }))), null);
  });

  it("cifra y descifra el payload sin guardar claves en texto plano", () => {
    const previous = process.env.PUSH_SUBSCRIPTION_ENCRYPTION_KEY;
    process.env.PUSH_SUBSCRIPTION_ENCRYPTION_KEY = "a".repeat(64);
    try {
      assert.equal(isPushEncryptionConfigured(), true);
      const encrypted = encryptPushSubscription(subscription);
      assert.match(encrypted, /^v1\./);
      assert.equal(encrypted.includes(subscription.endpoint), false);
      assert.deepEqual(decryptPushSubscription(encrypted), subscription);
      assert.equal(endpointHash(subscription.endpoint).length, 64);
    } finally {
      if (previous === undefined) delete process.env.PUSH_SUBSCRIPTION_ENCRYPTION_KEY;
      else process.env.PUSH_SUBSCRIPTION_ENCRYPTION_KEY = previous;
    }
  });
});
