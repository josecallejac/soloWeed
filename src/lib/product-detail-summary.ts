import { calculatePriceLastSeenAt } from "./catalog-price-observation";
import { summarizePrices } from "./price-summary";

type ProductDetailOffer = {
  inStock: boolean;
  lastSeenAt: Date;
  price: number;
  storeId: number;
  store: { enabled: boolean };
};

/** Keep metadata and the selected comparison on the same price/freshness rules. */
export function summarizeProductDetailOffers(offers: readonly ProductDetailOffer[]) {
  const activeOffers = offers.filter((offer) => offer.store.enabled);
  const prices = summarizePrices(activeOffers);

  return {
    ...prices,
    storeCount: new Set(activeOffers.map((offer) => offer.storeId)).size,
    priceLastSeenAt: calculatePriceLastSeenAt(activeOffers, prices.minPrice),
  };
}
