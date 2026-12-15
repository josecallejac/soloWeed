import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it } from "node:test";
import { load } from "cheerio";
import {
  buildHomeMetadata,
  buildCategoryMetadata,
  buildBrandMetadata,
  HOME_DEFAULT_DESCRIPTION,
} from "../src/lib/catalog-seo";
import { buildHomeJsonLd, buildBreadcrumbsJsonLd } from "../src/lib/seo";
import { SeoBreadcrumbs } from "../src/components/seo-breadcrumbs";
import { CatalogSeoContent } from "../src/components/catalog-seo-content";
import { SITE_NAME, SITE_URL } from "../src/lib/site";

describe("Catalog SEO & Metadata Builder (catalog-seo.ts)", () => {
  it("builds honest Home metadata on page 1 with single SoloWeed occurrence and large image preview", () => {
    const meta = buildHomeMetadata({});
    const titleObj = meta.title as { absolute: string };

    assert.ok(titleObj?.absolute);
    assert.equal(titleObj.absolute, `Compara precios de parafernalia en Chile | ${SITE_NAME}`);
    // No promesas infladas ni garantías no verificadas
    assert.ok(!titleObj.absolute.includes("El mejor"));
    assert.ok(!titleObj.absolute.includes("siempre"));
    // SoloWeed debe aparecer exactamente una vez en el título
    const occurrences = (titleObj.absolute.match(new RegExp(SITE_NAME, "g")) || []).length;
    assert.equal(occurrences, 1);

    assert.equal(meta.description, HOME_DEFAULT_DESCRIPTION);
    assert.ok(!meta.description?.includes("El mejor"));
    assert.ok(!meta.description?.includes("siempre"));

    assert.equal(meta.alternates?.canonical, "/");

    const robots = meta.robots as {
      index: boolean;
      follow: boolean;
      googleBot?: { index: boolean; follow: boolean; "max-image-preview": string };
    };
    assert.equal(robots.index, true);
    assert.equal(robots.follow, true);
    assert.equal(robots.googleBot?.["max-image-preview"], "large");

    // OpenGraph & Twitter
    const og = meta.openGraph as {
      url: string;
      images: Array<{ url: string; width: number; height: number }>;
    };
    assert.equal(og.url, `${SITE_URL}/`);
    assert.equal(og.images[0].url, `${SITE_URL}/og-default.png`);
    assert.equal(og.images[0].width, 1200);
    assert.equal(og.images[0].height, 630);

    const tw = meta.twitter as { card: string; images: Array<{ url: string }> };
    assert.equal(tw.card, "summary_large_image");
    assert.equal(tw.images[0].url, `${SITE_URL}/og-default.png`);
  });

  it("builds paginated Home metadata on page 2 with self-canonical and distinct title", () => {
    const meta = buildHomeMetadata({ searchParams: { page: "2" } });
    const titleObj = meta.title as { absolute: string };

    assert.equal(titleObj.absolute, `Compara precios de parafernalia en Chile (Página 2) | ${SITE_NAME}`);
    assert.equal(meta.alternates?.canonical, "/?page=2");
    assert.equal((meta.openGraph as { url: string }).url, `${SITE_URL}/?page=2`);
    assert.equal((meta.robots as { index: boolean }).index, true);
  });

  it("marks filtered home views with noindex, follow and canonical to base /", () => {
    for (const params of [{ q: "bong" }, { minPrice: "1000" }, { store: "astro" }]) {
      const meta = buildHomeMetadata({ searchParams: params });
      assert.equal((meta.robots as { index: boolean }).index, false);
      assert.equal((meta.robots as { follow: boolean }).follow, true);
      assert.equal(meta.alternates?.canonical, "/");
    }
  });

  it("marks invalid page parameters with noindex, nofollow and invalid title", () => {
    for (const badPage of ["-1", "0", "abc", "1.5"]) {
      const meta = buildHomeMetadata({ searchParams: { page: badPage } });
      assert.equal((meta.robots as { index: boolean }).index, false);
      assert.equal((meta.robots as { follow: boolean }).follow, false);
      assert.ok((meta.title as { absolute: string }).absolute.includes("Página no válida"));
    }
  });

  it("builds Category metadata conserving 'Comparar precios' literally for E2E tests", () => {
    const p1 = buildCategoryMetadata("Papelillos", "/categorias/papelillos", {});
    const p1Title = (p1.title as { absolute: string }).absolute;
    assert.ok(p1Title.includes("Papelillos | Comparar precios"));
    assert.equal(p1Title, `Papelillos | Comparar precios | ${SITE_NAME}`);
    assert.equal(p1.alternates?.canonical, "/categorias/papelillos");
    assert.equal((p1.openGraph as { url: string }).url, `${SITE_URL}/categorias/papelillos`);

    // Página 2 con sufijo
    const p2 = buildCategoryMetadata("Papelillos", "/categorias/papelillos", {
      searchParams: { page: "2" },
    });
    const p2Title = (p2.title as { absolute: string }).absolute;
    assert.ok(p2Title.includes("Papelillos | Comparar precios (Página 2)"));
    assert.equal(p2.alternates?.canonical, "/categorias/papelillos?page=2");
    assert.equal((p2.openGraph as { url: string }).url, `${SITE_URL}/categorias/papelillos?page=2`);
  });

  it("builds Brand metadata conserving 'Comparar precios' literally for E2E tests", () => {
    const p1 = buildBrandMetadata("RAW", "/marcas/raw", {});
    const p1Title = (p1.title as { absolute: string }).absolute;
    assert.ok(p1Title.includes("RAW | Comparar precios"));
    assert.equal(p1Title, `RAW | Comparar precios | ${SITE_NAME}`);
    assert.equal(p1.alternates?.canonical, "/marcas/raw");

    const p2 = buildBrandMetadata("RAW", "/marcas/raw", { searchParams: { page: "3" } });
    const p2Title = (p2.title as { absolute: string }).absolute;
    assert.ok(p2Title.includes("RAW | Comparar precios (Página 3)"));
    assert.equal(p2.alternates?.canonical, "/marcas/raw?page=3");
    assert.equal((p2.openGraph as { url: string }).url, `${SITE_URL}/marcas/raw?page=3`);
  });
});

describe("Structured Data Enhancements (seo.ts)", () => {
  it("buildHomeJsonLd includes Organization publisher with existing icon-512 without fake phone/address", () => {
    const jsonLd = buildHomeJsonLd(SITE_URL);

    assert.equal(jsonLd["@type"], "WebSite");
    assert.equal(jsonLd.name, SITE_NAME);
    assert.ok(jsonLd.potentialAction);

    const publisher = jsonLd.publisher as {
      "@type": string;
      "@id": string;
      name: string;
      url: string;
      logo: { "@type": string; url: string; width: number; height: number };
      telephone?: string;
      address?: unknown;
    };
    assert.ok(publisher);
    assert.equal(publisher["@type"], "Organization");
    assert.equal(publisher["@id"], `${SITE_URL}/#organization`);
    assert.equal(publisher.name, SITE_NAME);
    assert.equal(publisher.url, SITE_URL);
    assert.equal(publisher.logo.url, `${SITE_URL}/icon-512.svg`);
    assert.equal(publisher.logo.width, 512);
    assert.equal(publisher.logo.height, 512);
    // Cero datos de contacto inventados
    assert.equal(publisher.telephone, undefined);
    assert.equal(publisher.address, undefined);
  });

  it("buildBreadcrumbsJsonLd builds standard Schema.org BreadcrumbList with 1-based indices", () => {
    const breadcrumbs = buildBreadcrumbsJsonLd([
      { name: "Inicio", url: SITE_URL },
      { name: "Bongs", url: `${SITE_URL}/categorias/bongs` },
      { name: "Bong Lab Matrix 35cm", url: `${SITE_URL}/productos/bonglab/matrix-35cm` },
    ]);

    assert.equal(breadcrumbs["@type"], "BreadcrumbList");
    assert.equal(breadcrumbs.itemListElement.length, 3);
    assert.deepEqual(breadcrumbs.itemListElement[0], {
      "@type": "ListItem",
      position: 1,
      name: "Inicio",
      item: SITE_URL,
    });
    assert.deepEqual(breadcrumbs.itemListElement[2], {
      "@type": "ListItem",
      position: 3,
      name: "Bong Lab Matrix 35cm",
      item: `${SITE_URL}/productos/bonglab/matrix-35cm`,
    });
  });
});

describe("SeoBreadcrumbs Component (seo-breadcrumbs.tsx)", () => {
  it("renders accessible navigation and matching BreadcrumbList JSON-LD script", () => {
    const html = renderToStaticMarkup(
      createElement(SeoBreadcrumbs, {
        items: [
          { name: "Inicio", href: "/" },
          { name: "Papelillos", href: "/categorias/papelillos", current: true },
        ],
        eyebrow: "Categoría",
      }),
    );
    const $ = load(html);

    const nav = $('nav[aria-label="Migas de pan"]');
    assert.equal(nav.length, 1);
    assert.ok(nav.find('a[href="/"]').text().includes("Inicio"));
    assert.equal(nav.find('[aria-current="page"]').text().trim(), "Papelillos");

    const script = $('script[type="application/ld+json"]');
    assert.equal(script.length, 1);
    const parsed = JSON.parse(script.text());
    assert.equal(parsed["@type"], "BreadcrumbList");
    assert.equal(parsed.itemListElement.length, 2);
    assert.equal(parsed.itemListElement[0].name, "Inicio");
    assert.equal(parsed.itemListElement[0].item, SITE_URL);
    assert.equal(parsed.itemListElement[1].name, "Papelillos");
    assert.equal(parsed.itemListElement[1].item, `${SITE_URL}/categorias/papelillos`);
  });
});

describe("CatalogSeoContent Component (catalog-seo-content.tsx)", () => {
  it("renders rich accessible guide on page 1 with h2, h3 and criteria list", () => {
    const html = renderToStaticMarkup(
      createElement(CatalogSeoContent, {
        type: "category",
        title: "Papelillos",
        page: 1,
      }),
    );
    const $ = load(html);

    const section = $('section[aria-labelledby="guia-compra-heading"]');
    assert.equal(section.length, 1);
    assert.ok($("#guia-compra-heading").text().includes("Guía para comparar papelillos"));
    assert.ok($("ul li").length >= 3);
    assert.ok(html.includes("Línea y tipo de papel"));
    assert.ok(html.includes("Formato y tamaño"));
  });

  it("suppresses guide content on page 2 to avoid repetitive indexation", () => {
    const html = renderToStaticMarkup(
      createElement(CatalogSeoContent, {
        type: "category",
        title: "Papelillos",
        page: 2,
      }),
    );
    assert.equal(html, "");
  });

  it("renders brand guide on page 1 with factual text and real category links", () => {
    const mockOffers = [
      { category: "Papelillos" },
      { category: "Filtros y boquillas" },
      { category: "Limpieza" }, // No pública, debe filtrarse
      { category: "Papelillos" }, // Duplicada, debe deduplicarse
    ];

    const html = renderToStaticMarkup(
      createElement(CatalogSeoContent, {
        type: "brand",
        title: "RAW",
        page: 1,
        offers: mockOffers,
      }),
    );
    const $ = load(html);

    assert.ok($("#guia-compra-heading").text().includes("Cómo comparar productos RAW"));
    assert.ok($('h3:contains("Categorías de los productos mostrados")').length === 1);

    const links = $('a[href^="/categorias/"]');
    assert.equal(links.length, 2);
    assert.equal($(links[0]).attr("href"), "/categorias/filtros-y-boquillas");
    assert.equal($(links[1]).attr("href"), "/categorias/papelillos");
  });

  it("suppresses brand guide on page 2", () => {
    const html = renderToStaticMarkup(
      createElement(CatalogSeoContent, {
        type: "brand",
        title: "RAW",
        page: 2,
      }),
    );
    assert.equal(html, "");
  });
});
