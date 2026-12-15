import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";

import { ParaphernaliaIcon, getShortCategoryLabel } from "../src/components/paraphernalia-icons";

const PUBLIC_CATEGORIES = [
  "Bongs",
  "Vaporizadores herbales",
  "Vaporizadores de extractos",
  "Papelillos",
  "Conos y blunts",
  "Moledores",
  "Pipas",
  "Contenedores y estuches",
  "Bandejas y ceniceros",
  "Filtros y boquillas",
  "Encendedores y sopletes",
  "Accesorios de extraccion",
  "Repuestos para bongs y vaporizadores",
];

describe("Paraphernalia visual system", () => {
  it("renders accessible inline SVG icons for every public paraphernalia category and fallback", () => {
    const fallbackHtml = renderToStaticMarkup(createElement(ParaphernaliaIcon, { category: "Otras categorías" }));
    assert.match(fallbackHtml, /^<svg\b/);

    for (const category of PUBLIC_CATEGORIES) {
      const html = renderToStaticMarkup(createElement(ParaphernaliaIcon, { category }));
      assert.match(html, /^<svg\b/, `Expected <svg> for ${category}`);
      assert.match(html, /aria-hidden="true"/, `Icon for ${category} should be aria-hidden`);
      assert.doesNotMatch(html, /Gradient/i, `Icon for ${category} must not use SVG gradients`);
      assert.notEqual(html, fallbackHtml, `Expected bespoke paraphernalia icon for ${category}, not generic fallback`);
    }
  });

  it("maps long category names to compact shelf labels", () => {
    assert.equal(getShortCategoryLabel("Vaporizadores herbales"), "Vaporizadores");
    assert.equal(getShortCategoryLabel("Contenedores y estuches"), "Contenedores");
    assert.equal(getShortCategoryLabel("Repuestos para bongs y vaporizadores"), "Repuestos");
    assert.equal(getShortCategoryLabel("Accesorios de extraccion"), "Extracción");
    assert.equal(getShortCategoryLabel("Bongs"), "Bongs");
  });

  it("keeps public UI files and global CSS free of gradients", () => {
    const root = process.cwd();
    const filesToCheck = [
      "src/app/globals.css",
      "src/app/page.tsx",
      "src/app/catalog-landing.tsx",
      "src/app/search-box.tsx",
      "src/app/productos/[...slug]/page.tsx",
      "src/app/productos/[...slug]/loading.tsx",
      "src/app/productos/[...slug]/price-history-chart.tsx",
      "src/app/interno/loading.tsx",
      "src/app/oportunidades/page.tsx",
      "src/app/metodologia/page.tsx",
      "src/app/canasta/page.tsx",
      "src/app/lista/page.tsx",
      "src/app/alertas/page.tsx",
      "src/app/not-found.tsx",
      "src/app/error.tsx",
      "src/app/global-error.tsx",
      "src/app/loading.tsx",
      "src/app/precios/[token]/pricing-report.tsx",
      "src/app/interno/login/page.tsx",
      "src/app/interno/reportes/page.tsx",
      "src/app/interno/matches/page.tsx",
      "src/app/interno/matches/match-client.tsx",
      "src/app/interno/inteligencia-precios/page.tsx",
      "public/og-default.svg",
      "public/icon-192.svg",
      "public/icon-512.svg",
    ];

    const componentsDir = join(root, "src", "components");
    for (const entry of readdirSync(componentsDir)) {
      if (entry.endsWith(".tsx") || entry.endsWith(".ts")) {
        filesToCheck.push(`src/components/${entry}`);
      }
    }

    const gradientPattern = /(?:linear-gradient|radial-gradient|conic-gradient|bg-gradient-|linearGradient|radialGradient)/i;
    const offenders: string[] = [];

    for (const relPath of filesToCheck) {
      const content = readFileSync(join(root, relPath), "utf8");
      if (gradientPattern.test(content)) {
        offenders.push(relPath);
      }
    }

    assert.deepEqual(offenders, [], `Unexpected gradients found in public UI files: ${offenders.join(", ")}`);
  });
});
