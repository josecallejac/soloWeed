import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CONTACT_EMAIL } from "../src/lib/contact";
import { productDataReportUrl, type ProductDataReportInput } from "../src/lib/product-data-report";

const report: ProductDataReportInput = {
  productId: 123,
  productName: "RAW Classic & Tips #1",
  productUrl: "https://catalog.example.test/productos/raw/classic?v=Pink+%26+Gold",
  variant: "Pink & Gold",
  offers: [
    { storeName: "Tienda A", title: "RAW Classic Pink & Gold", url: "https://a.example.test/raw?size=small&color=pink", price: 1200, inStock: true },
    { storeName: "Tienda B", title: "RAW Classic", url: "https://b.example.test/raw", price: 1000, inStock: false },
  ],
};

function readMailto(input: ProductDataReportInput) {
  const url = new URL(productDataReportUrl(input));
  assert.equal(url.protocol, "mailto:");
  assert.equal(url.pathname, CONTACT_EMAIL);
  return url.searchParams;
}

describe("contextual product data reports", () => {
  it("preserves product, variant and source URLs without turning their query parameters into email headers", () => {
    const params = readMailto(report);
    assert.deepEqual([...params.keys()], ["subject", "body"]);
    assert.equal(params.get("subject"), "Corrección de catálogo: RAW Classic & Tips #1");
    const body = params.get("body")!;
    assert.ok(body.includes("RAW Classic & Tips #1 (#123)"));
    assert.ok(body.includes(`URL: ${report.productUrl}`));
    assert.ok(body.includes("Variante: Pink & Gold"));
    assert.ok(body.includes(report.offers[0].url));
    assert.ok(body.includes("$1.200 (con stock)"));
    assert.ok(body.includes("$1.000 (sin stock)"));
    assert.ok(body.includes("Dato a corregir (precio, stock, imagen o agrupación):"));
  });

  it("can report a product without active offers or a selected variant", () => {
    const params = readMailto({ ...report, variant: undefined, offers: [] });
    assert.ok(params.get("body")!.includes("Variante: Todas las variantes"));
    assert.ok(params.get("body")!.includes("No hay ofertas activas para esta selección."));
    assert.ok(params.get("body")!.includes(`URL: ${report.productUrl}`));
  });

  it("does not format missing or invalid prices as a real offer price", () => {
    const params = readMailto({ ...report, offers: report.offers.map((offer) => ({ ...offer, price: 0 })) });
    assert.equal(params.get("body")!.match(/Sin precio/g)?.length, 2);
    assert.ok(!params.get("body")!.includes("$0"));
  });

  it("keeps multiline product names out of the email subject headers", () => {
    const params = readMailto({ ...report, productName: "RAW\r\nClassic" });
    assert.equal(params.get("subject"), "Corrección de catálogo: RAW Classic");
    assert.equal(params.get("cc"), null);
  });
});
