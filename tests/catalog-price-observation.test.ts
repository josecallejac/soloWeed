import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  calculatePriceLastSeenAt,
  type PriceObservationOffer,
} from "../src/lib/catalog-price-observation";

describe("catalog price observation (calculatePriceLastSeenAt)", () => {
  const FIXED_NOW = new Date("2026-08-10T12:00:00Z");

  it("selecciona la fecha del mínimo antiguo frente a una oferta mayor más reciente", () => {
    const offers: PriceObservationOffer[] = [
      {
        price: 10000,
        inStock: true,
        lastSeenAt: new Date("2026-08-01T08:00:00Z"), // Mínimo antiguo
      },
      {
        price: 25000,
        inStock: true,
        lastSeenAt: new Date("2026-08-10T11:00:00Z"), // Mayor reciente
      },
    ];

    const result = calculatePriceLastSeenAt(offers);
    assert.ok(result instanceof Date);
    assert.equal(result.toISOString(), "2026-08-01T08:00:00.000Z");
  });

  it("selecciona la fecha válida más reciente entre mínimos empatados con fechas distintas", () => {
    const offers: PriceObservationOffer[] = [
      {
        price: 15000,
        inStock: true,
        lastSeenAt: new Date("2026-08-03T10:00:00Z"),
      },
      {
        price: 15000,
        inStock: true,
        lastSeenAt: new Date("2026-08-07T14:30:00Z"), // Mínimo empatado más reciente
      },
      {
        price: 15000,
        inStock: true,
        lastSeenAt: new Date("2026-08-01T09:00:00Z"),
      },
      {
        price: 30000,
        inStock: true,
        lastSeenAt: new Date("2026-08-10T11:00:00Z"),
      },
    ];

    const result = calculatePriceLastSeenAt(offers);
    assert.ok(result instanceof Date);
    assert.equal(result.toISOString(), "2026-08-07T14:30:00.000Z");
  });

  it("ignora ofertas más baratas sin stock (no rejuvenecen ni determinan el mínimo)", () => {
    const offers: PriceObservationOffer[] = [
      {
        price: 5000,
        inStock: false, // Más barata pero sin stock
        lastSeenAt: new Date("2026-08-10T11:59:00Z"),
      },
      {
        price: 12000,
        inStock: true,
        lastSeenAt: new Date("2026-08-04T10:00:00Z"),
      },
      {
        price: 18000,
        inStock: true,
        lastSeenAt: new Date("2026-08-09T08:00:00Z"),
      },
    ];

    const result = calculatePriceLastSeenAt(offers);
    assert.ok(result instanceof Date);
    assert.equal(result.toISOString(), "2026-08-04T10:00:00.000Z");
  });

  it("descarta precios inválidos (0, negativos, NaN, Infinity)", () => {
    const offers: PriceObservationOffer[] = [
      { price: 0, inStock: true, lastSeenAt: FIXED_NOW },
      { price: -1500, inStock: true, lastSeenAt: FIXED_NOW },
      { price: Number.NaN, inStock: true, lastSeenAt: FIXED_NOW },
      { price: Number.POSITIVE_INFINITY, inStock: true, lastSeenAt: FIXED_NOW },
      { price: Number.NEGATIVE_INFINITY, inStock: true, lastSeenAt: FIXED_NOW },
      {
        price: 8000,
        inStock: true,
        lastSeenAt: new Date("2026-08-02T15:00:00Z"),
      },
    ];

    const result = calculatePriceLastSeenAt(offers);
    assert.ok(result instanceof Date);
    assert.equal(result.toISOString(), "2026-08-02T15:00:00.000Z");
  });

  it("retorna null si no hay ofertas elegibles", () => {
    assert.equal(calculatePriceLastSeenAt([]), null);

    const outOfStockOnly: PriceObservationOffer[] = [
      { price: 10000, inStock: false, lastSeenAt: FIXED_NOW },
      { price: 20000, inStock: false, lastSeenAt: FIXED_NOW },
    ];
    assert.equal(calculatePriceLastSeenAt(outOfStockOnly), null);

    const invalidPricesOnly: PriceObservationOffer[] = [
      { price: 0, inStock: true, lastSeenAt: FIXED_NOW },
      { price: -5000, inStock: true, lastSeenAt: FIXED_NOW },
      { price: Number.NaN, inStock: true, lastSeenAt: FIXED_NOW },
    ];
    assert.equal(calculatePriceLastSeenAt(invalidPricesOnly), null);
  });

  it("en empate con fechas inválidas y válidas selecciona la fecha válida más reciente", () => {
    const offers: PriceObservationOffer[] = [
      {
        price: 10000,
        inStock: true,
        lastSeenAt: new Date("invalid date string"),
      },
      {
        price: 10000,
        inStock: true,
        lastSeenAt: null,
      },
      {
        price: 10000,
        inStock: true,
        lastSeenAt: new Date("2026-08-06T10:00:00Z"),
      },
    ];

    const result = calculatePriceLastSeenAt(offers);
    assert.ok(result instanceof Date);
    assert.equal(result.toISOString(), "2026-08-06T10:00:00.000Z");
  });

  it("retorna null si todas las fechas del mínimo son inválidas o nulas", () => {
    const offers: PriceObservationOffer[] = [
      {
        price: 10000,
        inStock: true,
        lastSeenAt: new Date("invalid date string"),
      },
      {
        price: 10000,
        inStock: true,
        lastSeenAt: null,
      },
      {
        price: 10000,
        inStock: true,
        lastSeenAt: undefined,
      },
    ];

    const result = calculatePriceLastSeenAt(offers);
    assert.equal(result, null);
  });

  it("no muta el array de entrada ni los objetos contenidos", () => {
    const offer1 = Object.freeze({
      price: 10000,
      inStock: true,
      lastSeenAt: new Date("2026-08-01T00:00:00Z"),
    });
    const offer2 = Object.freeze({
      price: 20000,
      inStock: true,
      lastSeenAt: new Date("2026-08-05T00:00:00Z"),
    });
    const offers = Object.freeze([offer1, offer2]);

    const result = calculatePriceLastSeenAt(offers);
    assert.ok(result instanceof Date);
    assert.equal(result.toISOString(), "2026-08-01T00:00:00.000Z");
    assert.equal(offers.length, 2);
    assert.equal(offers[0], offer1);
    assert.equal(offers[1], offer2);
  });

  it("soporta pasar un explicitMinPrice opcional correspondiente", () => {
    const offers: PriceObservationOffer[] = [
      {
        price: 10000,
        inStock: true,
        lastSeenAt: new Date("2026-08-02T00:00:00Z"),
      },
      {
        price: 20000,
        inStock: true,
        lastSeenAt: new Date("2026-08-09T00:00:00Z"),
      },
    ];

    const result = calculatePriceLastSeenAt(offers, 10000);
    assert.ok(result instanceof Date);
    assert.equal(result.toISOString(), "2026-08-02T00:00:00.000Z");
  });

  it("retorna null si explicitMinPrice es 0, negativo, NaN o +/-Infinity (sin fallback al mínimo calculado)", () => {
    const offers: PriceObservationOffer[] = [
      {
        price: 10000,
        inStock: true,
        lastSeenAt: new Date("2026-08-05T00:00:00Z"),
      },
    ];

    assert.equal(calculatePriceLastSeenAt(offers, 0), null);
    assert.equal(calculatePriceLastSeenAt(offers, -1), null);
    assert.equal(calculatePriceLastSeenAt(offers, -5000), null);
    assert.equal(calculatePriceLastSeenAt(offers, Number.NaN), null);
    assert.equal(calculatePriceLastSeenAt(offers, Number.POSITIVE_INFINITY), null);
    assert.equal(calculatePriceLastSeenAt(offers, Number.NEGATIVE_INFINITY), null);
  });

  it("retorna null si explicitMinPrice es un precio válido pero está ausente del grupo", () => {
    const offers: PriceObservationOffer[] = [
      {
        price: 10000,
        inStock: true,
        lastSeenAt: new Date("2026-08-05T00:00:00Z"),
      },
      {
        price: 20000,
        inStock: true,
        lastSeenAt: new Date("2026-08-08T00:00:00Z"),
      },
    ];

    assert.equal(calculatePriceLastSeenAt(offers, 15000), null);
    assert.equal(calculatePriceLastSeenAt(offers, 50000), null);
  });
});
