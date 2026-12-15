import { DEFAULT_CATALOG_FRESHNESS_HOURS } from "./catalog-freshness";

export type HistoryWindowDays = 30 | 90;

export interface PriceHistoryPoint {
  price: number;
  recordedAt: Date | string | number;
}

export interface StoreHistoryInput {
  storeName: string;
  currentPrice: number;
  histories: PriceHistoryPoint[];
  lastSeenAt?: Date | string | number | null;
  inStock?: boolean;
}

export interface ChartDataPoint {
  time: number;
  [storeName: string]: number | null;
}

export interface ChartPreparationResult {
  chartData: ChartDataPoint[];
  hasSufficientData: boolean;
  activeStores: StoreHistoryInput[];
}

export type PriceHistoryRecord = {
  id: number;
  offerId: number;
  price: number;
  originalPrice: number | null;
  inStock: boolean;
  recordedAt: Date;
};

/**
 * Builds the data points for the price evolution chart.
 *
 * Rules:
 * 1. Window bounds: [now - windowDays, now].
 * 2. Anchor: If a store has history entries before the window start AND was confirmed
 *    active into the window (lastSeenAt >= windowStart), the most recent entry prior to
 *    the window serves as an anchor starting at windowStart.
 * 3. Never use windowStart as a recent observation: If lastSeenAt was before windowStart,
 *    the offer stopped being observed before the window, so no line is drawn.
 * 4. No backfilling without evidence: If a store has no observations before windowStart,
 *    its price before its first observation in the window is strictly null.
 * 5. Future entries are ignored (recordedAt > now).
 * 6. Deduplication & Ordering: Unordered entries are sorted; duplicates at the same
 *    timestamp keep the latest price.
 * 7. Freshness threshold: Uses freshnessHours (or DEFAULT_CATALOG_FRESHNESS_HOURS).
 *    If the last confirmed observation (lastSeenAt) is older than freshness threshold,
 *    the line ends at that observation and is NOT extended to now.
 * 8. Insufficient data: When no store has valid observations across the window,
 *    hasSufficientData is false and no invented series is drawn.
 */
export function buildPriceHistoryChartData(options: {
  stores: StoreHistoryInput[];
  windowDays: HistoryWindowDays;
  now?: Date | number;
  freshnessHours?: number;
  freshnessMaxAgeMs?: number;
  onlyOnFullCoverage?: boolean;
  totalStores?: number;
}): ChartPreparationResult {
  const { stores, windowDays } = options;
  const nowMs = typeof options.now === "number"
    ? options.now
    : (options.now instanceof Date ? options.now.getTime() : Date.now());

  const windowStartMs = nowMs - windowDays * 24 * 60 * 60 * 1000;
  const freshnessMaxAgeMs = options.freshnessMaxAgeMs ??
    ((options.freshnessHours ?? DEFAULT_CATALOG_FRESHNESS_HOURS) * 60 * 60 * 1000);

  if (options.onlyOnFullCoverage && options.totalStores !== undefined && options.totalStores < 2) {
    return { chartData: [], hasSufficientData: false, activeStores: [] };
  }

  type NormalizedEntry = { time: number; price: number };

  const processedStores: Array<{
    store: StoreHistoryInput;
    anchorPrice: number | null;
    entriesInWindow: NormalizedEntry[];
    startObservationTime: number | null;
    endObservationTime: number | null;
  }> = [];

  const allTimestamps = new Set<number>();

  for (const store of stores) {
    // 1. Filter out invalid/future entries and sort ascending
    const rawValid: NormalizedEntry[] = [];
    for (const h of store.histories || []) {
      const price = Number(h.price);
      const time = h.recordedAt instanceof Date ? h.recordedAt.getTime() : new Date(h.recordedAt).getTime();
      if (Number.isFinite(price) && price > 0 && Number.isFinite(time) && time <= nowMs) {
        rawValid.push({ time, price });
      }
    }

    rawValid.sort((a, b) => a.time - b.time);

    // Deduplicate entries at the exact same millisecond (last one wins)
    const deduped: NormalizedEntry[] = [];
    for (const entry of rawValid) {
      if (deduped.length > 0 && deduped[deduped.length - 1].time === entry.time) {
        deduped[deduped.length - 1] = entry;
      } else {
        deduped.push(entry);
      }
    }

    const beforeWindow = deduped.filter((e) => e.time < windowStartMs);
    const inWindow = deduped.filter((e) => e.time >= windowStartMs && e.time <= nowMs);

    // Anchor: last entry prior to windowStartMs
    const anchor = beforeWindow.length > 0 ? beforeWindow[beforeWindow.length - 1] : null;

    // Determine latest confirmed observation time
    let lastSeenMs: number | null = null;
    if (store.lastSeenAt) {
      const parsed = store.lastSeenAt instanceof Date ? store.lastSeenAt.getTime() : new Date(store.lastSeenAt).getTime();
      if (Number.isFinite(parsed) && parsed <= nowMs) {
        lastSeenMs = parsed;
      }
    }

    const latestHistoryTime = inWindow.length > 0
      ? inWindow[inWindow.length - 1].time
      : (anchor ? anchor.time : null);

    const lastConfirmedTime = lastSeenMs !== null
      ? (latestHistoryTime !== null ? Math.max(lastSeenMs, latestHistoryTime) : lastSeenMs)
      : latestHistoryTime;

    // If the offer was never confirmed inside the window (last confirmed before windowStartMs):
    // Do NOT draw series! Never use windowStart of anchor as if it were a recent observation.
    if (lastConfirmedTime === null || lastConfirmedTime < windowStartMs) {
      processedStores.push({
        store,
        anchorPrice: null,
        entriesInWindow: [],
        startObservationTime: null,
        endObservationTime: null,
      });
      continue;
    }

    // Determine start of observation in this window
    let startObsTime: number | null = null;
    let effectiveAnchorPrice: number | null = null;

    if (anchor) {
      effectiveAnchorPrice = anchor.price;
      startObsTime = windowStartMs;
      allTimestamps.add(windowStartMs);
    } else if (inWindow.length > 0) {
      startObsTime = inWindow[0].time;
    }

    if (startObsTime === null) {
      processedStores.push({
        store,
        anchorPrice: null,
        entriesInWindow: [],
        startObservationTime: null,
        endObservationTime: null,
      });
      continue;
    }

    for (const entry of inWindow) {
      allTimestamps.add(entry.time);
    }

    // Determine end of observation in this window
    const isFresh = (nowMs - lastConfirmedTime) <= freshnessMaxAgeMs;
    let endObsTime: number;

    if (isFresh) {
      endObsTime = nowMs;
      allTimestamps.add(nowMs);
    } else {
      endObsTime = lastConfirmedTime;
      allTimestamps.add(endObsTime);
    }

    processedStores.push({
      store,
      anchorPrice: effectiveAnchorPrice,
      entriesInWindow: inWindow,
      startObservationTime: startObsTime,
      endObservationTime: endObsTime,
    });
  }

  // Active stores are stores with confirmed observation time in window
  const activeStores = processedStores
    .filter((ps) => ps.startObservationTime !== null)
    .map((ps) => ps.store);

  if (activeStores.length === 0 || allTimestamps.size === 0) {
    return { chartData: [], hasSufficientData: false, activeStores: [] };
  }

  const sortedTimes = Array.from(allTimestamps).sort((a, b) => a - b);
  const chartData: ChartDataPoint[] = [];

  for (const time of sortedTimes) {
    const point: ChartDataPoint = { time };

    for (const ps of processedStores) {
      const { store, anchorPrice, entriesInWindow, startObservationTime, endObservationTime } = ps;

      if (
        startObservationTime === null ||
        endObservationTime === null ||
        time < startObservationTime ||
        time > endObservationTime
      ) {
        point[store.storeName] = null;
        continue;
      }

      let currentPriceAtTime: number | null = null;

      if (anchorPrice !== null && time >= windowStartMs) {
        currentPriceAtTime = anchorPrice;
      }

      for (const entry of entriesInWindow) {
        if (entry.time <= time) {
          currentPriceAtTime = entry.price;
        } else {
          break;
        }
      }

      point[store.storeName] = currentPriceAtTime;
    }

    chartData.push(point);
  }

  const storesWithDrawnPoints = activeStores.filter((store) =>
    chartData.some((pt) => pt[store.storeName] !== null)
  );

  const hasSufficientData = chartData.length >= 2 && storesWithDrawnPoints.length > 0;

  return {
    chartData: hasSufficientData ? chartData : [],
    hasSufficientData,
    activeStores,
  };
}
