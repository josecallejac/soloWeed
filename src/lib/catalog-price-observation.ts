export type PriceObservationOffer = {
  inStock?: boolean | null;
  price?: number | null;
  lastSeenAt?: Date | string | number | null;
};

function isValidDate(value: unknown): value is Date {
  return value instanceof Date && !Number.isNaN(value.getTime()) && Number.isFinite(value.getTime());
}

function parseValidDate(value: Date | string | number | null | undefined): Date | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    return isValidDate(value) ? value : null;
  }
  const date = new Date(value);
  return isValidDate(date) ? date : null;
}

/**
 * Retorna la fecha más reciente (`lastSeenAt`) entre las ofertas en stock que empatan
 * con el precio mínimo elegible (> 0, numérico y finito).
 *
 * Si no hay ofertas elegibles en stock con precio válido, o todas sus fechas son inválidas,
 * retorna null.
 *
 * Función pura: no muta el array ni los objetos de entrada, y no depende de Prisma ni Next.js.
 */
export function calculatePriceLastSeenAt(
  offers: readonly PriceObservationOffer[],
  explicitMinPrice?: number,
): Date | null {
  if (!offers || offers.length === 0) return null;

  const eligibleOffers = offers.filter((offer): offer is PriceObservationOffer & { price: number } => {
    return (
      Boolean(offer.inStock) === true &&
      typeof offer.price === "number" &&
      Number.isFinite(offer.price) &&
      offer.price > 0
    );
  });

  if (eligibleOffers.length === 0) return null;

  let targetMinPrice: number;

  if (explicitMinPrice !== undefined) {
    if (typeof explicitMinPrice !== "number" || !Number.isFinite(explicitMinPrice) || explicitMinPrice <= 0) {
      return null;
    }
    targetMinPrice = explicitMinPrice;
  } else {
    targetMinPrice = Math.min(...eligibleOffers.map((o) => o.price));
  }

  const minOffers = eligibleOffers.filter((o) => o.price === targetMinPrice);
  if (minOffers.length === 0) return null;

  let latestDate: Date | null = null;
  let latestTime = -Infinity;

  for (const offer of minOffers) {
    const validDate = parseValidDate(offer.lastSeenAt);
    if (validDate) {
      const time = validDate.getTime();
      if (time > latestTime) {
        latestTime = time;
        latestDate = validDate;
      }
    }
  }

  return latestDate;
}

export const getPriceLastSeenAt = calculatePriceLastSeenAt;
