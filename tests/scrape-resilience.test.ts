import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluateStoreRunOk,
  fetchText,
  isRetryableHttpStatus,
  mergeRefreshedOffers,
} from "../scripts/scrape";

describe("Scraper resilience and operational guards", () => {
  it("classifies retryable HTTP statuses correctly", () => {
    assert.equal(isRetryableHttpStatus(429), true);
    assert.equal(isRetryableHttpStatus(500), true);
    assert.equal(isRetryableHttpStatus(502), true);
    assert.equal(isRetryableHttpStatus(503), true);
    assert.equal(isRetryableHttpStatus(504), true);
    assert.equal(isRetryableHttpStatus(408), true);
    assert.equal(isRetryableHttpStatus(404), false);
    assert.equal(isRetryableHttpStatus(410), false);
    assert.equal(isRetryableHttpStatus(400), false);
    assert.equal(isRetryableHttpStatus(403), false);
  });

  it("retries transient 503/429 responses and succeeds on recovery", async () => {
    let calls = 0;
    const sleeps: number[] = [];
    const html = await fetchText("https://example.test/item", {
      maxAttempts: 3,
      baseDelayMs: 10,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      fetchImpl: (async () => {
        calls += 1;
        if (calls === 1) return new Response("rate limited", { status: 429 });
        if (calls === 2) return new Response("unavailable", { status: 503 });
        return new Response("<html>ok</html>", { status: 200 });
      }) as typeof fetch,
    });

    assert.equal(html, "<html>ok</html>");
    assert.equal(calls, 3);
    assert.deepEqual(sleeps, [10, 20]);
  });

  it("does not retry non-retryable 404 or 410 responses", async () => {
    let calls = 0;
    await assert.rejects(
      fetchText("https://example.test/missing", {
        maxAttempts: 3,
        baseDelayMs: 5,
        sleep: async () => undefined,
        fetchImpl: (async () => {
          calls += 1;
          return new Response("not found", { status: 404 });
        }) as typeof fetch,
      }),
      /HTTP 404/,
    );
    assert.equal(calls, 1);
  });

  it("flags total store outage or >=80% failure rate as ok=false", () => {
    assert.equal(evaluateStoreRunOk({ processedPages: 0, saved: 0, gone: 0, failed: 0 }), true);
    assert.equal(evaluateStoreRunOk({ processedPages: 20, saved: 18, gone: 1, failed: 1 }), true);
    assert.equal(evaluateStoreRunOk({ processedPages: 5, saved: 0, gone: 2, failed: 3 }), true);
    assert.equal(evaluateStoreRunOk({ processedPages: 5, saved: 0, gone: 0, failed: 5 }), false);
    assert.equal(evaluateStoreRunOk({ processedPages: 10, saved: 1, gone: 1, failed: 8 }), false);
  });

  it("merges Jumpseller base offer with variant offers without dropping variants", () => {
    const baseUrl = "https://store.example.test/bong-x";
    const variantUrl = "https://store.example.test/bong-x?variant=azul";
    const refreshUrls = new Set([baseUrl, variantUrl]);

    const variantOffer = {
      url: variantUrl,
      title: "Bong X Azul",
      normalizedTitle: "bong x azul",
      category: "Bongs",
      price: 25000,
      currency: "CLP",
      inStock: true,
    };
    const baseOffer = {
      url: baseUrl,
      title: "Bong X",
      normalizedTitle: "bong x",
      category: "Bongs",
      price: 24000,
      currency: "CLP",
      inStock: true,
    };

    const merged = mergeRefreshedOffers(
      [variantOffer as never],
      [baseOffer as never],
      refreshUrls,
    );
    assert.equal(merged.length, 2);
    assert.deepEqual(
      merged.map((offer) => offer.url).sort(),
      [baseUrl, variantUrl],
    );
  });
});
