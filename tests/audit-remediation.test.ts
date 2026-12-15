import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";

import { verifyPassword } from "../src/lib/password";
import {
  PUSH_MUTATION_LIMIT,
  allowPushMutation,
  isAllowedPushEndpoint,
  isSameOriginRequest,
  resetPushMutationBucketsForTest,
} from "../src/lib/web-push";
import { syncPushAlertsIfSubscribed } from "../src/lib/push-client";
import { buildCatalogOffersQuery } from "../src/lib/catalog-query";
import { formatCsvCell } from "../src/lib/csv";
import { mailtoUrl } from "../src/lib/contact";
import { getCoverageCounts, getSpreadPct, toCsv } from "../src/lib/export-catalog-audit";
import { FiltersPanel } from "../src/app/filters-panel";
import { PricingReport, getStoreInitials } from "../src/app/precios/[token]/pricing-report";
import { friendlyGrowPreview } from "../src/app/precios/[token]/preview-data";

describe("Bloque A: hardening de autenticación, push, CSV y B2B", () => {
  it("rechaza hashes malformados, no hexadecimales o con longitud distinta a 64 bytes", async () => {
    assert.equal(await verifyPassword("secret", ""), false);
    assert.equal(await verifyPassword("secret", "salt:"), false);
    assert.equal(await verifyPassword("secret", ":deadbeef"), false);
    assert.equal(await verifyPassword("secret", "salt:not-hex-at-all"), false);
    assert.equal(await verifyPassword("secret", `salt:${"a".repeat(64)}`), false);
    assert.equal(await verifyPassword("secret", `salt:${"g".repeat(128)}`), false);
    assert.equal(await verifyPassword("secret", `salt:${"a".repeat(128)}:extra`), false);
  });

  it("acepta endpoints Edge WNS junto a FCM, Mozilla y Apple y rechaza hosts arbitrarios", () => {
    assert.equal(isAllowedPushEndpoint("https://wns2-bl2p.notify.windows.com/w/?token=abc"), true);
    assert.equal(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc"), true);
    assert.equal(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc"), true);
    assert.equal(isAllowedPushEndpoint("https://web.push.apple.com/abc"), true);
    assert.equal(isAllowedPushEndpoint("http://wns2-bl2p.notify.windows.com/w/?token=abc"), false);
    assert.equal(isAllowedPushEndpoint("https://notify.windows.com.evil.example/w"), false);
  });

  it("exige Origin o Referer coincidente en mutaciones Web Push", () => {
    const noHeaders = new Request("https://soloweed.store/api/alertas/push", { method: "POST" });
    assert.equal(isSameOriginRequest(noHeaders), false);

    const sameOrigin = new Request("https://soloweed.store/api/alertas/push", {
      method: "POST",
      headers: { origin: "https://soloweed.store" },
    });
    assert.equal(isSameOriginRequest(sameOrigin), true);

    const crossOrigin = new Request("https://soloweed.store/api/alertas/push", {
      method: "POST",
      headers: { origin: "https://evil.example" },
    });
    assert.equal(isSameOriginRequest(crossOrigin), false);

    const sameReferer = new Request("https://soloweed.store/api/alertas/push", {
      method: "POST",
      headers: { referer: "https://soloweed.store/alertas" },
    });
    assert.equal(isSameOriginRequest(sameReferer), true);
  });

  it("aplica rate limit push usando resolveClientIp e ignora X-Forwarded-For falsificado", () => {
    const prevHeader = process.env.AUTH_TRUSTED_IP_HEADER;
    delete process.env.AUTH_TRUSTED_IP_HEADER;
    resetPushMutationBucketsForTest();
    try {
      for (let i = 0; i < PUSH_MUTATION_LIMIT; i += 1) {
        const req = new Request("https://soloweed.store/api/alertas/push", {
          method: "POST",
          headers: { "x-forwarded-for": `198.51.100.${i + 1}` },
        });
        assert.equal(allowPushMutation(req), true);
      }

      const overLimit = new Request("https://soloweed.store/api/alertas/push", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.99" },
      });
      assert.equal(allowPushMutation(overLimit), false);
    } finally {
      resetPushMutationBucketsForTest();
      if (prevHeader === undefined) delete process.env.AUTH_TRUSTED_IP_HEADER;
      else process.env.AUTH_TRUSTED_IP_HEADER = prevHeader;
    }
  });

  it("no intenta sincronizar push en segundo plano cuando el navegador no soporta Push", async () => {
    const synced = await syncPushAlertsIfSubscribed([]);
    assert.equal(synced, false);
  });

  it("neutraliza inyección de fórmulas en celdas CSV sin alterar números", () => {
    assert.equal(formatCsvCell("=CMD|' /C calc'!A0"), "'=CMD|' /C calc'!A0");
    assert.equal(formatCsvCell("+1+2"), "'+1+2");
    assert.equal(formatCsvCell("-100"), "'-100");
    assert.equal(formatCsvCell("@SUM(A1:A2)"), "'@SUM(A1:A2)");
    assert.equal(formatCsvCell(-1500), "-1500");
    assert.equal(formatCsvCell('Bong "Classic"; 30cm'), '"Bong ""Classic""; 30cm"');
  });

  it("calcula iniciales dinámicas por tienda en el reporte B2B", () => {
    assert.equal(getStoreInitials("Friendly Grow"), "FG");
    assert.equal(getStoreInitials("Astro Growshop"), "AG");
    assert.equal(getStoreInitials("Piranha"), "PI");
    assert.equal(getStoreInitials("Ácido Verde"), "AV");
    assert.equal(getStoreInitials(""), "SW");
  });

  it("codifica espacios de mailto con %20 y sin signos + literales", () => {
    const href = mailtoUrl("Corrección de catálogo SoloWeed", "Hola equipo de soporte");
    assert.match(href, /^mailto:/);
    assert.doesNotMatch(href, /\+/);
    assert.match(href, /subject=Correcci%C3%B3n%20de%20cat%C3%A1logo%20SoloWeed/);
    assert.match(href, /body=Hola%20equipo%20de%20soporte/);
  });
});

describe("Bloques B y C: consultas curadas e integridad de scripts ops", () => {
  it("filtra productId IS NOT NULL en buildCatalogOffersQuery solo cuando curatedOnly está activo", () => {
    const defaultQuery = buildCatalogOffersQuery({
      normalizedQuery: "",
      selectedCategory: "",
      brandFilter: "",
    });
    assert.doesNotMatch(defaultQuery.sql, /"Offer"\."productId" IS NOT NULL/);

    const curatedQuery = buildCatalogOffersQuery({
      normalizedQuery: "",
      selectedCategory: "",
      brandFilter: "",
      curatedOnly: true,
    });
    assert.match(curatedQuery.sql, /"Offer"\."productId" IS NOT NULL/);
  });

  it("mantiene los scripts shell de ops y deploy en LF puro y define SCRIPT_DIR en verify-release.sh", () => {
    const root = process.cwd();
    const shellFiles = [
      "deploy.sh",
      "scripts/deploy-webhook.sh",
      "scripts/ops/backup-postgres.sh",
      "scripts/ops/check-health.sh",
      "scripts/ops/install-systemd-user.sh",
      "scripts/ops/notify-telegram.sh",
      "scripts/ops/restore-postgres-test.sh",
      "scripts/ops/run-backup-scheduled.sh",
      "scripts/ops/run-price-alerts-scheduled.sh",
      "scripts/ops/run-weekly-catalog-scheduled.sh",
      "scripts/ops/run-weekly-catalog.sh",
      "scripts/ops/verify-release.sh",
    ];

    for (const relPath of shellFiles) {
      const raw = readFileSync(join(root, relPath), "utf8");
      assert.equal(raw.includes("\r"), false, `${relPath} must use LF line endings`);
    }

    const verifyRelease = readFileSync(join(root, "scripts/ops/verify-release.sh"), "utf8");
    const defIndex = verifyRelease.indexOf("SCRIPT_DIR=");
    const useIndex = verifyRelease.search(/\$\{?SCRIPT_DIR\}?/);
    assert.ok(defIndex >= 0, "verify-release.sh must define SCRIPT_DIR");
    assert.ok(useIndex > defIndex, "verify-release.sh must define SCRIPT_DIR before using it");
  });

  it("expone export-catalog-audit desde src/lib sin que reportes importe scripts/", () => {
    assert.equal(getSpreadPct(10_000, 12_500), 25);
    assert.equal(getCoverageCounts([{ storeCount: 2 }, { storeCount: 6 }]).sixStoreProducts, 1);
    assert.equal(toCsv([{ a: "uno", b: "dos" }]), "a,b\nuno,dos");

    const reportesSource = readFileSync(join(process.cwd(), "src/app/interno/reportes/page.tsx"), "utf8");
    assert.match(reportesSource, /from "@\/lib\/export-catalog-audit"/);
    assert.doesNotMatch(reportesSource, /scripts\/export-catalog-audit/);
  });
});

describe("Bloque D: Service Worker, FiltersPanel y PricingReport SSR", () => {
  it("usa íconos PNG raster y protege focused nulo en public/sw.js", () => {
    const sw = readFileSync(join(process.cwd(), "public/sw.js"), "utf8");
    assert.match(sw, /\/icon-192\.png/);
    assert.match(sw, /\/badge-96\.png/);
    assert.doesNotMatch(sw, /icon-192\.svg/);
    assert.match(sw, /if\s*\(\s*focused\s*&&\s*"navigate"\s+in\s+focused/);
  });

  it("expone exactamente un botón Filtros accesible en móvil al iniciar en y=0", () => {
    const html = renderToStaticMarkup(
      createElement(FiltersPanel, { activeCount: 2 }, createElement("div", null, "Contenido filtros")),
    );
    const $ = load(html);
    const accessibleFilterButtons = $("button").filter((_, el) => {
      const text = $(el).text().trim();
      const hidden = $(el).attr("aria-hidden") === "true";
      return text.includes("Filtros") && !hidden;
    });
    assert.equal(accessibleFilterButtons.length, 1);
  });

  it("renderiza PricingReport con iniciales dinámicas, orden #surtido antes de #impacto y sin degradados", () => {
    const html = renderToStaticMarkup(
      createElement(PricingReport, {
        storeName: "Astro Growshop",
        data: friendlyGrowPreview.data,
        gap: friendlyGrowPreview.gap,
      }),
    );

    assert.doesNotMatch(html, /linear-gradient|radial-gradient/i);
    const $ = load(html);
    const watermark = $('header div[aria-hidden="true"]').filter((_, el) => $(el).text().trim() === "AG");
    assert.equal(watermark.length, 1);
    const fgWatermark = $('header div[aria-hidden="true"]').filter((_, el) => $(el).text().trim() === "FG");
    assert.equal(fgWatermark.length, 0);

    // Landmarks hermanos: header y footer fuera de main
    assert.equal($("main header").length, 0);
    assert.equal($("main footer").length, 0);

    // Orden de secciones: #surtido (Paso 3) aparece antes de #impacto (Paso 4)
    const surtidoIndex = html.indexOf('id="surtido"');
    const impactoIndex = html.indexOf('id="impacto"');
    assert.ok(surtidoIndex > 0 && impactoIndex > 0);
    assert.ok(surtidoIndex < impactoIndex, "#surtido debe aparecer antes de #impacto");
  });
});
