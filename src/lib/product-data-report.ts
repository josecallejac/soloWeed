import { mailtoUrl } from "./contact";
import { formatPrice } from "./format";

export type ProductDataReportInput = {
  productId: number;
  productName: string;
  productUrl: string;
  variant?: string;
  offers: readonly {
    storeName: string;
    title: string;
    url: string;
    price: number;
    inStock: boolean;
  }[];
};

export function productDataReportUrl(input: ProductDataReportInput) {
  const offerLines = input.offers.map((offer) => {
    const price = Number.isFinite(offer.price) && offer.price > 0 ? formatPrice(offer.price) : "Sin precio";
    return `- ${offer.storeName}: ${offer.title}\n  ${price} (${offer.inStock ? "con stock" : "sin stock"})\n  ${offer.url}`;
  });
  const body = [
    "Hola, quisiera reportar un dato de este producto.",
    "",
    `Producto: ${input.productName} (#${input.productId})`,
    `URL: ${input.productUrl}`,
    `Variante: ${input.variant || "Todas las variantes"}`,
    "",
    "Ofertas mostradas:",
    ...(offerLines.length > 0 ? offerLines : ["No hay ofertas activas para esta selección."]),
    "",
    "Dato a corregir (precio, stock, imagen o agrupación):",
    "",
    "Qué observé:",
    "",
  ].join("\n");

  return mailtoUrl(`Corrección de catálogo: ${input.productName.replace(/\s+/g, " ").trim()}`, body);
}
