import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import {
  buildPriceHistoryChartData,
  type StoreHistoryInput,
} from "../src/lib/price-history";
import { fetchOffersPriceHistory90Days } from "../src/lib/price-history-query";

describe("Price History Service & Pure Chart Helper (BM09 - R2/R3)", () => {
  const baseNow = new Date("2026-11-11T12:00:00.000Z");
  const nowMs = baseNow.getTime();
  const dayMs = 24 * 60 * 60 * 1000;

  it("corte 30/90 y ancla previa exacta: uses last entry before window as anchor and cuts properly", () => {
    // Store has observations at:
    // - 120 days ago: $15.000
    // - 50 days ago: $14.000
    // - 10 days ago: $12.000
    const store: StoreHistoryInput = {
      storeName: "Astro Growshop",
      currentPrice: 12000,
      lastSeenAt: baseNow,
      histories: [
        { price: 15000, recordedAt: new Date(nowMs - 120 * dayMs) },
        { price: 14000, recordedAt: new Date(nowMs - 50 * dayMs) },
        { price: 12000, recordedAt: new Date(nowMs - 10 * dayMs) },
      ],
    };

    // 1. In 90-day window:
    // Window start = now - 90d.
    // Entry at -120d is the anchor before the 90d cutoff.
    // At windowStart (-90d), the price must be $15.000 (from the anchor).
    const result90 = buildPriceHistoryChartData({
      stores: [store],
      windowDays: 90,
      now: baseNow,
    });

    assert.equal(result90.hasSufficientData, true);
    const windowStart90 = nowMs - 90 * dayMs;
    const startPoint90 = result90.chartData.find((p) => p.time === windowStart90);
    assert.ok(startPoint90, "windowStart point must exist in 90d window");
    assert.equal(startPoint90["Astro Growshop"], 15000, "Price at window start must equal the anchor (120d ago)");

    const point50d = result90.chartData.find((p) => p.time === nowMs - 50 * dayMs);
    assert.ok(point50d);
    assert.equal(point50d["Astro Growshop"], 14000);

    const point10d = result90.chartData.find((p) => p.time === nowMs - 10 * dayMs);
    assert.ok(point10d);
    assert.equal(point10d["Astro Growshop"], 12000);

    // 2. In 30-day window:
    // Window start = now - 30d.
    // Entry at -50d is the anchor before the 30d cutoff.
    // At windowStart (-30d), the price must be $14.000 (the anchor from 50d ago).
    const result30 = buildPriceHistoryChartData({
      stores: [store],
      windowDays: 30,
      now: baseNow,
    });

    assert.equal(result30.hasSufficientData, true);
    const windowStart30 = nowMs - 30 * dayMs;
    const startPoint30 = result30.chartData.find((p) => p.time === windowStart30);
    assert.ok(startPoint30, "windowStart point must exist in 30d window");
    assert.equal(startPoint30["Astro Growshop"], 14000, "Price at 30d start must equal the anchor from 50d ago");

    const point30_10d = result30.chartData.find((p) => p.time === nowMs - 10 * dayMs);
    assert.ok(point30_10d);
    assert.equal(point30_10d["Astro Growshop"], 12000);

    // Ensure times older than windowStart30 are not in chartData
    assert.ok(result30.chartData.every((p) => p.time >= windowStart30));
  });

  it("casos old anchor + lastSeen antes de ventana: no dibuja serie cuando la tienda cesó antes de la ventana", () => {
    // Store had price change 120d ago, but was last seen 100d ago (before 90d window start)
    const storeExitedBeforeWindow: StoreHistoryInput = {
      storeName: "Tienda Desaparecida",
      currentPrice: 9990,
      lastSeenAt: new Date(nowMs - 100 * dayMs),
      histories: [
        { price: 9990, recordedAt: new Date(nowMs - 120 * dayMs) },
      ],
    };

    // Active store to establish the timeline
    const activeStore: StoreHistoryInput = {
      storeName: "Tienda Activa",
      currentPrice: 5000,
      lastSeenAt: baseNow,
      histories: [
        { price: 5000, recordedAt: new Date(nowMs - 40 * dayMs) },
      ],
    };

    const result90 = buildPriceHistoryChartData({
      stores: [storeExitedBeforeWindow, activeStore],
      windowDays: 90,
      now: baseNow,
    });

    // The store that ceased before the window must NEVER draw series in the window
    for (const point of result90.chartData) {
      assert.equal(
        point["Tienda Desaparecida"],
        null,
        "Never use windowStart of anchor as if it were an active observation when lastSeen is before window"
      );
    }
  });

  it("umbral personalizado de frescura: respeta freshnessHours configurado", () => {
    // Store was last seen 18 hours ago
    const storeSeen18hAgo: StoreHistoryInput = {
      storeName: "Tienda 18h",
      currentPrice: 8000,
      lastSeenAt: new Date(nowMs - 18 * 60 * 60 * 1000),
      histories: [
        { price: 8000, recordedAt: new Date(nowMs - 25 * dayMs) },
      ],
    };

    // Active store to establish now point
    const freshStore: StoreHistoryInput = {
      storeName: "Tienda Fresh",
      currentPrice: 5000,
      lastSeenAt: baseNow,
      histories: [
        { price: 5000, recordedAt: new Date(nowMs - 25 * dayMs) },
      ],
    };

    // With a custom strict threshold of 12 hours: 18h > 12h, so it is considered stale
    const resultStrict = buildPriceHistoryChartData({
      stores: [storeSeen18hAgo, freshStore],
      windowDays: 30,
      now: baseNow,
      freshnessHours: 12,
    });

    const atNowStrict = resultStrict.chartData.find((p) => p.time === nowMs);
    assert.ok(atNowStrict);
    assert.equal(atNowStrict["Tienda Fresh"], 5000);
    assert.equal(atNowStrict["Tienda 18h"], null, "Must not extend to now when exceeding custom freshnessHours");

    // With a relaxed threshold of 24 hours: 18h <= 24h, so it is considered fresh
    const resultRelaxed = buildPriceHistoryChartData({
      stores: [storeSeen18hAgo, freshStore],
      windowDays: 30,
      now: baseNow,
      freshnessHours: 24,
    });

    const atNowRelaxed = resultRelaxed.chartData.find((p) => p.time === nowMs);
    assert.ok(atNowRelaxed);
    assert.equal(atNowRelaxed["Tienda 18h"], 8000, "Extends to now when within custom freshnessHours");
  });

  it("limites inclusive: handles records exactly at windowStart and at now", () => {
    const windowStart30 = nowMs - 30 * dayMs;
    const store: StoreHistoryInput = {
      storeName: "Fumetas",
      currentPrice: 8500,
      lastSeenAt: baseNow,
      histories: [
        { price: 9000, recordedAt: new Date(windowStart30) },
        { price: 8500, recordedAt: new Date(nowMs) },
      ],
    };

    const result = buildPriceHistoryChartData({
      stores: [store],
      windowDays: 30,
      now: baseNow,
    });

    assert.equal(result.hasSufficientData, true);
    const startPoint = result.chartData.find((p) => p.time === windowStart30);
    assert.ok(startPoint);
    assert.equal(startPoint["Fumetas"], 9000);

    const endPoint = result.chartData.find((p) => p.time === nowMs);
    assert.ok(endPoint);
    assert.equal(endPoint["Fumetas"], 8500);
  });

  it("sin precios antes de primera observacion: does not invent prices before the store was first recorded", () => {
    const store: StoreHistoryInput = {
      storeName: "Piranha",
      currentPrice: 7000,
      lastSeenAt: baseNow,
      histories: [
        { price: 7000, recordedAt: new Date(nowMs - 15 * dayMs) },
      ],
    };

    const olderStore: StoreHistoryInput = {
      storeName: "Astro Growshop",
      currentPrice: 10000,
      lastSeenAt: baseNow,
      histories: [
        { price: 10000, recordedAt: new Date(nowMs - 40 * dayMs) },
      ],
    };

    const result = buildPriceHistoryChartData({
      stores: [store, olderStore],
      windowDays: 30,
      now: baseNow,
    });

    const windowStart30 = nowMs - 30 * dayMs;
    const atStart = result.chartData.find((p) => p.time === windowStart30);
    assert.ok(atStart);
    assert.equal(atStart["Piranha"], null, "Piranha had no observation at 30d ago, must be null");
    assert.equal(atStart["Astro Growshop"], 10000);

    const at15d = result.chartData.find((p) => p.time === nowMs - 15 * dayMs);
    assert.ok(at15d);
    assert.equal(at15d["Piranha"], 7000);
  });

  it("registro futuro ignorado y valores actuales dispares no fabrican descensos", () => {
    // Current price is $5.000, but recorded history only shows $6.000.
    // The chart must NOT fabricate a sudden unobserved drop to $5.000.
    const store: StoreHistoryInput = {
      storeName: "GrowBarato",
      currentPrice: 5000,
      lastSeenAt: baseNow,
      histories: [
        { price: 6000, recordedAt: new Date(nowMs - 20 * dayMs) },
        { price: 4000, recordedAt: new Date(nowMs + 5 * dayMs) }, // Future record: must be ignored!
      ],
    };

    const result = buildPriceHistoryChartData({
      stores: [store],
      windowDays: 30,
      now: baseNow,
    });

    assert.ok(!result.chartData.some((p) => p.time > nowMs), "Future timestamps must not exist");
    const endPoint = result.chartData.find((p) => p.time === nowMs);
    assert.ok(endPoint);
    // The price at now must be 6000 based on recorded history, NOT manufactured 5000 or future 4000
    assert.equal(endPoint["GrowBarato"], 6000);
  });

  it("entradas desordenadas y duplicadas: sorts chronologically and deduplicates at same timestamp", () => {
    const t1 = nowMs - 20 * dayMs;
    const t2 = nowMs - 10 * dayMs;

    const store: StoreHistoryInput = {
      storeName: "Astro",
      currentPrice: 7500,
      lastSeenAt: baseNow,
      histories: [
        { price: 8000, recordedAt: new Date(t2) },
        { price: 9000, recordedAt: new Date(t1) },
        { price: 7500, recordedAt: new Date(t2) }, // Duplicate timestamp: last one wins
      ],
    };

    const result = buildPriceHistoryChartData({
      stores: [store],
      windowDays: 30,
      now: baseNow,
    });

    assert.equal(result.hasSufficientData, true);
    const p1 = result.chartData.find((p) => p.time === t1);
    assert.ok(p1);
    assert.equal(p1["Astro"], 9000);

    const p2 = result.chartData.find((p) => p.time === t2);
    assert.ok(p2);
    assert.equal(p2["Astro"], 7500, "Latest price for duplicate timestamp must be preserved");
  });

  it("datos insuficientes: does not draw an invented series when no history exists", () => {
    const storeWithoutHistory: StoreHistoryInput = {
      storeName: "Sin Historial",
      currentPrice: 10000,
      lastSeenAt: baseNow,
      histories: [],
    };

    const result = buildPriceHistoryChartData({
      stores: [storeWithoutHistory],
      windowDays: 30,
      now: baseNow,
    });

    assert.equal(result.hasSufficientData, false, "Must flag hasSufficientData as false");
    assert.deepEqual(result.chartData, [], "Must return empty chartData to avoid drawing invented series");
  });

  it("fetchOffersPriceHistory90Days executes parameterized PostgreSQL query with DISTINCT ON and deterministic tie-breaking", async () => {
    let capturedSql = "";

    const fakePrisma = {
      $queryRaw: async <T>(query: Prisma.Sql): Promise<T> => {
        capturedSql = query.sql;
        assert.ok(capturedSql.includes("WITH window_histories AS"), "Query must contain CTE window_histories");
        assert.ok(capturedSql.includes('DISTINCT ON ("offerId")'), "Query must use PostgreSQL DISTINCT ON for the anchor");
        assert.ok(capturedSql.includes('ORDER BY "offerId", "recordedAt" DESC, "id" DESC'), "Anchor must break ties by id DESC");
        assert.ok(capturedSql.includes('ORDER BY "recordedAt" ASC, "id" ASC'), "Output must be ordered by recordedAt ASC, id ASC");
        assert.ok(capturedSql.includes("UNION ALL"), "Query must combine anchor and window via UNION ALL");
        assert.ok(capturedSql.includes('"offerId" IN'), "Query must parameterize offerIds");
        assert.deepEqual(query.values.slice(0, 2), [101, 102], "First parameters must be offerIds");

        const mockRows = [
          {
            id: 2,
            offerId: 101,
            price: 15000,
            originalPrice: null,
            inStock: true,
            recordedAt: new Date(nowMs - 120 * dayMs),
          },
          {
            id: 1,
            offerId: 101,
            price: 12000,
            originalPrice: null,
            inStock: true,
            recordedAt: new Date(nowMs - 10 * dayMs),
          },
        ];
        return mockRows as unknown as T;
      },
    };

    const historyMap = await fetchOffersPriceHistory90Days(fakePrisma, [101, 102], { now: baseNow, windowDays: 90 });

    assert.ok(historyMap.has(101));
    assert.ok(historyMap.has(102));

    const offer101 = historyMap.get(101)!;
    assert.equal(offer101.length, 2);
    assert.equal(offer101[0].price, 15000, "Anchor record");
    assert.equal(offer101[1].price, 12000, "Window record");

    const offer102 = historyMap.get(102)!;
    assert.equal(offer102.length, 0);
  });

  it("fetchOffersPriceHistory90Days returns empty map immediately when offerIds is empty", async () => {
    let rawQueryCalled = false;
    const fakePrisma = {
      $queryRaw: async <T>(): Promise<T> => {
        rawQueryCalled = true;
        return [] as unknown as T;
      },
    };

    const historyMap = await fetchOffersPriceHistory90Days(fakePrisma, []);
    assert.equal(rawQueryCalled, false, "Must not execute any DB queries when offerIds is empty");
    assert.equal(historyMap.size, 0);
  });
});
