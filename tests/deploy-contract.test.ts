import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const deployScript = readFileSync(new URL("../deploy.sh", import.meta.url), "utf8");
const composeFile = readFileSync(new URL("../docker-compose.yml", import.meta.url), "utf8");
const monitorScript = readFileSync(new URL("../scripts/ops/check-health.sh", import.meta.url), "utf8");
const releaseVerifyScript = readFileSync(new URL("../scripts/ops/verify-release.sh", import.meta.url), "utf8");
const priceAlertRunner = readFileSync(new URL("../scripts/ops/run-price-alerts-scheduled.sh", import.meta.url), "utf8");
const timerInstaller = readFileSync(new URL("../scripts/ops/install-systemd-user.sh", import.meta.url), "utf8");
const priceAlertTimer = readFileSync(new URL("../scripts/ops/systemd/soloweed-price-alerts.timer", import.meta.url), "utf8");
const priceAlertRetryTimer = readFileSync(new URL("../scripts/ops/systemd/soloweed-price-alerts-retry.timer", import.meta.url), "utf8");
const priceAlertRetryService = readFileSync(new URL("../scripts/ops/systemd/soloweed-price-alerts-retry.service", import.meta.url), "utf8");
const manifestRoute = readFileSync(new URL("../src/app/manifest.ts", import.meta.url), "utf8");
const pushMigration = readFileSync(new URL("../prisma/migrations/20260901090000_web_push_price_alerts/migration.sql", import.meta.url), "utf8");

describe("contrato de despliegue", () => {
  it("usa api/health como endpoint predeterminado y exige catálogo fresco", () => {
    assert.match(deployScript, /HEALTH_URL=.*\/api\/health/);
    assert.match(deployScript, /catalog.*fresh/);
    assert.match(deployScript, /database.*ok/);
  });

  it("permite comprobar liveness por la portada únicamente durante rollback", () => {
    assert.match(deployScript, /require_release.*== '0'.*fallback_url/);
    assert.match(deployScript, /Rollback verificado mediante/);
  });

  it("mantiene el healthcheck de Compose alineado con el endpoint de producción", () => {
    assert.match(composeFile, /127\.0\.0\.1:3000\/api\/health/);
    assert.match(composeFile, /body\.ok === true/);
    assert.match(composeFile, /body\.catalog === 'fresh'/);
  });

  it("mantiene el monitor externo alineado aunque el JSON tenga espacios", () => {
    assert.match(monitorScript, /"ok"\[\[:space:\]\]\*:\[\[:space:\]\]\*true/);
    assert.match(monitorScript, /"database"\[\[:space:\]\]\*:\[\[:space:\]\]\*"ok"/);
    assert.match(monitorScript, /"catalog"\[\[:space:\]\]\*:\[\[:space:\]\]\*"fresh"/);
  });

  it("propaga el gate push de forma opt-in al verificador de release", () => {
    assert.match(deployScript, /RELEASE_REQUIRE_PUSH=/);
    assert.match(releaseVerifyScript, /manifest\.webmanifest/);
    assert.match(releaseVerifyScript, /notificationclick/);
    assert.match(releaseVerifyScript, /RELEASE_REQUIRE_PUSH/);
  });

  it("exige backup y secretos VAPID antes del timer diario", () => {
    assert.match(priceAlertRunner, /PUSH_SUBSCRIPTION_ENCRYPTION_KEY/);
    assert.match(priceAlertRunner, /WEB_PUSH_VAPID_PUBLIC_KEY/);
    assert.match(priceAlertRunner, /PRICE_ALERT_REFRESH_STALE_HOURS/);
    assert.match(priceAlertRunner, /PRICE_ALERT_REFRESH_LIMIT=\"\$PRICE_ALERT_LIMIT\"/);
    assert.match(priceAlertRunner, /PRICE_ALERT_REFRESH_STORES=\"\$PRICE_ALERT_STORES\"/);
    assert.match(priceAlertRunner, /PRICE_ALERT_REFRESH_STALE_HOURS=\"\$PRICE_ALERT_STALE_HOURS\"/);
    assert.match(priceAlertRunner, /PRICE_ALERT_LIMIT=\"\$\{PRICE_ALERT_REFRESH_LIMIT:-0\}\"/);
    assert.doesNotMatch(priceAlertRunner, /PRICE_ALERT_LIMIT=\"\$\{PRICE_ALERT_REFRESH_LIMIT:-\$REFRESH_LIMIT\}\"/);
    assert.match(priceAlertRunner, /env -u REFRESH_LIMIT -u REFRESH_STORES -u REFRESH_STALE_HOURS/);
    assert.match(priceAlertRunner, /sha256sum --check --status/);
    assert.match(priceAlertRunner, /soloweed-catalog-weekly\.lock/);
    assert.match(timerInstaller, /ENABLE_PRICE_ALERTS_TIMER/);
    assert.match(priceAlertTimer, /OnCalendar=.*09:00:00 America\/Santiago/);
    assert.match(manifestRoute, /start_url: "\/"/);
    assert.match(manifestRoute, /scope: "\/"/);
  });

  it("configura el timer de reintentos frecuentes desacoplado con lock propio", () => {
    assert.match(priceAlertRunner, /--deliver-only/);
    assert.match(priceAlertRunner, /PRICE_ALERT_DISPATCH_LOCK_FILE/);
    assert.match(priceAlertRunner, /soloweed-price-alerts-dispatch\.lock/);
    assert.match(priceAlertRunner, /degraded, codigo 2/);
    assert.match(priceAlertRetryService, /Environment=PRICE_ALERT_DELIVER_ONLY=1/);
    assert.match(priceAlertRetryService, /run-price-alerts-scheduled\.sh --deliver-only/);
    assert.match(priceAlertRetryTimer, /OnCalendar=\*:0\/5/);
    assert.match(priceAlertRetryTimer, /Unit=soloweed-price-alerts-retry\.service/);
    assert.match(timerInstaller, /soloweed-price-alerts-retry\.timer/);
    assert.match(releaseVerifyScript, /soloweed-price-alerts-retry\.timer/);
  });

  it("mantiene la migracion Web Push aditiva y protegida contra operaciones destructivas", () => {
    for (const table of ["WebPushSubscription", "WebPushPriceAlert", "WebPushDelivery", "WebPushRun"]) {
      assert.match(pushMigration, new RegExp(`CREATE TABLE "${table}"`));
    }
    assert.match(pushMigration, /WebPushSubscription_endpointHash_key/);
    assert.match(pushMigration, /WebPushPriceAlert_subscriptionId_productId_key/);
    assert.match(pushMigration, /WebPushDelivery_alertId_crossingVersion_key/);
    assert.match(pushMigration, /WebPushPriceAlert_subscriptionId_fkey.*ON DELETE CASCADE/);
    assert.match(pushMigration, /WebPushDelivery_alertId_fkey.*ON DELETE CASCADE/);
    assert.doesNotMatch(pushMigration, /\b(?:DROP TABLE|TRUNCATE|DELETE FROM)\b/i);
  });
});
