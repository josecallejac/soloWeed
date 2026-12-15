import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { prisma } from "../src/lib/prisma";
import {
  OUTBOUND_SECURITY_HEADERS,
  OUTBOUND_FALLBACK_PATH,
  MAX_SAFE_OFFER_ID,
  parseSafeOfferId,
  validateOutboundUrl,
} from "../src/lib/outbound-redirect";
import { GET } from "../src/app/ir/[offerId]/route";

describe("Constantes de redirección saliente", () => {
  it("exporta cabeceras de seguridad, límite de PostgreSQL Int y ruta de fallback", () => {
    assert.equal(OUTBOUND_FALLBACK_PATH, "/");
    assert.equal(MAX_SAFE_OFFER_ID, 2147483647);
    assert.deepEqual(OUTBOUND_SECURITY_HEADERS, {
      "X-Robots-Tag": "noindex, nofollow",
      "Cache-Control": "private, no-store",
    });
  });
});

describe("Helper parseSafeOfferId", () => {
  it("acepta enteros decimales positivos válidos hasta el límite PostgreSQL Int (2147483647)", () => {
    assert.equal(parseSafeOfferId("1"), 1);
    assert.equal(parseSafeOfferId("42"), 42);
    assert.equal(parseSafeOfferId("999999"), 999999);
    assert.equal(parseSafeOfferId(1), 1);
    assert.equal(parseSafeOfferId(42), 42);
    assert.equal(parseSafeOfferId(2147483647), 2147483647);
    assert.equal(parseSafeOfferId("2147483647"), 2147483647);
  });

  it("rechaza desbordamientos incompatibles con PostgreSQL Int (2147483648 y superiores)", () => {
    assert.equal(parseSafeOfferId(2147483648), null);
    assert.equal(parseSafeOfferId("2147483648"), null);
    assert.equal(parseSafeOfferId(Number.MAX_SAFE_INTEGER), null);
    assert.equal(parseSafeOfferId(String(Number.MAX_SAFE_INTEGER)), null);
    assert.equal(parseSafeOfferId(Number.MAX_SAFE_INTEGER + 1), null);
    assert.equal(parseSafeOfferId("9007199254740992"), null);
  });

  it("rechaza cero y números negativos", () => {
    assert.equal(parseSafeOfferId("0"), null);
    assert.equal(parseSafeOfferId(0), null);
    assert.equal(parseSafeOfferId("-1"), null);
    assert.equal(parseSafeOfferId(-1), null);
    assert.equal(parseSafeOfferId("-42"), null);
  });

  it("rechaza valores no enteros, notación científica y hexadecimales", () => {
    assert.equal(parseSafeOfferId("1.5"), null);
    assert.equal(parseSafeOfferId(1.5), null);
    assert.equal(parseSafeOfferId("0.1"), null);
    assert.equal(parseSafeOfferId("0x10"), null);
    assert.equal(parseSafeOfferId("1e5"), null);
    assert.equal(parseSafeOfferId("1E2"), null);
  });

  it("rechaza ceros a la izquierda y formatos con espacios", () => {
    assert.equal(parseSafeOfferId("01"), null);
    assert.equal(parseSafeOfferId("007"), null);
    assert.equal(parseSafeOfferId(" 123"), null);
    assert.equal(parseSafeOfferId("123 "), null);
    assert.equal(parseSafeOfferId(""), null);
    assert.equal(parseSafeOfferId("   "), null);
  });

  it("rechaza Infinity, NaN y tipos no válidos", () => {
    assert.equal(parseSafeOfferId(Infinity), null);
    assert.equal(parseSafeOfferId(-Infinity), null);
    assert.equal(parseSafeOfferId(NaN), null);
    assert.equal(parseSafeOfferId("Infinity"), null);
    assert.equal(parseSafeOfferId("NaN"), null);
    assert.equal(parseSafeOfferId(null), null);
    assert.equal(parseSafeOfferId(undefined), null);
    assert.equal(parseSafeOfferId({}), null);
    assert.equal(parseSafeOfferId([]), null);
    assert.equal(parseSafeOfferId(true), null);
  });
});

describe("Helper validateOutboundUrl", () => {
  it("acepta esquemas case-insensitive (HTTPS://, Http://) preservando query y hash", () => {
    assert.equal(
      validateOutboundUrl("HTTPS://store.example.test/path?variant=Pink#details"),
      "https://store.example.test/path?variant=Pink#details"
    );
    assert.equal(
      validateOutboundUrl("Http://piranha.cl/item.html?store=1&cat=bongs#review"),
      "http://piranha.cl/item.html?store=1&cat=bongs#review"
    );
    assert.equal(
      validateOutboundUrl("https://astrogrowshop.cl/producto/bong-123"),
      "https://astrogrowshop.cl/producto/bong-123"
    );
    assert.equal(
      validateOutboundUrl("https://www.growbaratochile.cl/oferta?variant=blue&size=large#specs"),
      "https://www.growbaratochile.cl/oferta?variant=blue&size=large#specs"
    );
    // Preserva @ legítimo dentro de la query sin interpretarlo como credencial
    assert.equal(
      validateOutboundUrl("https://fumetas.cl/search?q=blazy+susan&filter=paper@tips"),
      "https://fumetas.cl/search?q=blazy+susan&filter=paper@tips"
    );
    assert.equal(
      validateOutboundUrl("https://store.example:8080/path"),
      "https://store.example:8080/path"
    );
  });

  it("rechaza URLs anómalas con barras faltantes o sobrantes (https:///path, https:/host, https:host)", () => {
    assert.equal(validateOutboundUrl("https:///path"), null);
    assert.equal(validateOutboundUrl("http:///path"), null);
    assert.equal(validateOutboundUrl("https:/path"), null);
    assert.equal(validateOutboundUrl("http:/path"), null);
    assert.equal(validateOutboundUrl("https:path"), null);
    assert.equal(validateOutboundUrl("http:path"), null);
  });

  it("rechaza terminantemente credenciales embebidas (username/password)", () => {
    assert.equal(validateOutboundUrl("https://admin:pass@example.com/offer"), null);
    assert.equal(validateOutboundUrl("http://user:@example.com/offer"), null);
    assert.equal(validateOutboundUrl("http://:secret@example.com/offer"), null);
    assert.equal(validateOutboundUrl("https://user@example.com/"), null);
    assert.equal(validateOutboundUrl("HTTPS://user:pass@example.com/offer"), null);
  });

  it("rechaza esquemas peligrosos y no autorizados", () => {
    assert.equal(validateOutboundUrl("javascript:alert(document.cookie)"), null);
    assert.equal(validateOutboundUrl("javascript://example.com/%0Aalert(1)"), null);
    assert.equal(validateOutboundUrl("data:text/html,<script>alert(1)</script>"), null);
    assert.equal(validateOutboundUrl("file:///C:/Windows/win.ini"), null);
    assert.equal(validateOutboundUrl("file:///etc/passwd"), null);
    assert.equal(validateOutboundUrl("vbscript:msgbox(1)"), null);
    assert.equal(validateOutboundUrl("blob:https://example.com/uuid"), null);
    assert.equal(validateOutboundUrl("mailto:test@example.com"), null);
  });

  it("rechaza caracteres de control CR, LF, TAB, C0 y DEL", () => {
    assert.equal(validateOutboundUrl("https://example.com/path\r\nHeader: Injection"), null);
    assert.equal(validateOutboundUrl("https://example.com/path\twith-tab"), null);
    assert.equal(validateOutboundUrl("https://example.com/\x00null"), null);
    assert.equal(validateOutboundUrl("https://example.com/\x1Fcontrol"), null);
    assert.equal(validateOutboundUrl("https://example.com/\x7Fdel"), null);
  });

  it("rechaza protocol-relative y rutas relativas", () => {
    assert.equal(validateOutboundUrl("//evil.com/path"), null);
    assert.equal(validateOutboundUrl("/local/path"), null);
    assert.equal(validateOutboundUrl("relative/path"), null);
    assert.equal(validateOutboundUrl("\\evil.com/path"), null);
    assert.equal(validateOutboundUrl("https://example.com\\evil.com"), null);
  });

  it("rechaza entradas malformadas y tipos inválidos", () => {
    assert.equal(validateOutboundUrl("http://"), null);
    assert.equal(validateOutboundUrl("http:// "), null);
    assert.equal(validateOutboundUrl("not a url"), null);
    assert.equal(validateOutboundUrl(""), null);
    assert.equal(validateOutboundUrl(null), null);
    assert.equal(validateOutboundUrl(undefined), null);
    assert.equal(validateOutboundUrl(123), null);
  });
});

describe("Ruta GET /ir/[offerId] (con dobles de Prisma)", () => {
  it("para offerId inválido o desbordado (> 2147483647) redirige a home con cabeceras y SIN consultar DB", async () => {
    let dbCalled = false;
    const originalFindUnique = prisma.offer.findUnique;
    prisma.offer.findUnique = (async () => {
      dbCalled = true;
      return null;
    }) as unknown as typeof prisma.offer.findUnique;

    try {
      const badIds = ["bad", "-1", "0", "1.5", "0x10", "1e2", "01", "2147483648", "9007199254740991"];
      for (const badId of badIds) {
        dbCalled = false;
        const res = await GET(new Request("http://localhost:3000/ir/" + badId), {
          params: Promise.resolve({ offerId: badId }),
        });

        assert.equal(res.status, 302);
        assert.equal(dbCalled, false, `No debió consultar DB para offerId inválido: ${badId}`);
        const location = res.headers.get("location");
        assert.ok(location?.endsWith("/"), "Debe redirigir al home");
        assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
        assert.equal(res.headers.get("cache-control"), "private, no-store");
      }
    } finally {
      prisma.offer.findUnique = originalFindUnique;
    }
  });

  it("para oferta inexistente redirige a home con cabeceras y SIN registrar click", async () => {
    let queriedId: number | null = null;
    let clickTracked = false;

    const originalFindUnique = prisma.offer.findUnique;
    const originalCreate = prisma.outboundClick.create;

    prisma.offer.findUnique = (async ({ where }: { where: { id: number } }) => {
      queriedId = where.id;
      return null;
    }) as unknown as typeof prisma.offer.findUnique;

    prisma.outboundClick.create = (async () => {
      clickTracked = true;
      return {} as unknown;
    }) as unknown as typeof prisma.outboundClick.create;

    try {
      const res = await GET(new Request("http://localhost:3000/ir/999"), {
        params: Promise.resolve({ offerId: "999" }),
      });

      assert.equal(res.status, 302);
      assert.equal(queriedId, 999);
      assert.equal(clickTracked, false, "No debe registrar clic si la oferta no existe");
      assert.ok(res.headers.get("location")?.endsWith("/"));
      assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
      assert.equal(res.headers.get("cache-control"), "private, no-store");
    } finally {
      prisma.offer.findUnique = originalFindUnique;
      prisma.outboundClick.create = originalCreate;
    }
  });

  it("para oferta con URL inválida en DB redirige a home con cabeceras y SIN registrar click", async () => {
    let clickTracked = false;

    const originalFindUnique = prisma.offer.findUnique;
    const originalCreate = prisma.outboundClick.create;

    const dangerousUrls = [
      "javascript:alert(1)",
      "https://admin:secret@malicious.com/pay",
      "data:text/html,bad",
      "https://example.com/path\r\ninjected",
      "https:///path",
    ];

    try {
      prisma.outboundClick.create = (async () => {
        clickTracked = true;
        return {} as unknown;
      }) as unknown as typeof prisma.outboundClick.create;

      for (const badUrl of dangerousUrls) {
        clickTracked = false;
        prisma.offer.findUnique = (async () => ({
          url: badUrl,
          storeId: 1,
          productId: 10,
        })) as unknown as typeof prisma.offer.findUnique;

        const res = await GET(new Request("http://localhost:3000/ir/12"), {
          params: Promise.resolve({ offerId: "12" }),
        });

        assert.equal(res.status, 302);
        assert.equal(clickTracked, false, `No debió registrar clic para URL: ${badUrl}`);
        assert.ok(res.headers.get("location")?.endsWith("/"));
        assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
        assert.equal(res.headers.get("cache-control"), "private, no-store");
      }
    } finally {
      prisma.offer.findUnique = originalFindUnique;
      prisma.outboundClick.create = originalCreate;
    }
  });

  it("para oferta válida con esquema en mayúsculas registra OutboundClick y redirige al destino con cabeceras", async () => {
    let trackedData: unknown = null;

    const originalFindUnique = prisma.offer.findUnique;
    const originalCreate = prisma.outboundClick.create;

    prisma.offer.findUnique = (async () => ({
      url: "HTTPS://astrogrowshop.cl/bong-cristal-20cm?ref=soloWeed#specs",
      storeId: 2,
      productId: 55,
    })) as unknown as typeof prisma.offer.findUnique;

    prisma.outboundClick.create = (async ({ data }: { data: unknown }) => {
      trackedData = data;
      return {} as unknown;
    }) as unknown as typeof prisma.outboundClick.create;

    try {
      const res = await GET(new Request("http://localhost:3000/ir/77"), {
        params: Promise.resolve({ offerId: "77" }),
      });

      assert.equal(res.status, 302);
      assert.deepEqual(trackedData, {
        offerId: 77,
        storeId: 2,
        productId: 55,
      });
      assert.equal(
        res.headers.get("location"),
        "https://astrogrowshop.cl/bong-cristal-20cm?ref=soloWeed#specs"
      );
      assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
      assert.equal(res.headers.get("cache-control"), "private, no-store");
    } finally {
      prisma.offer.findUnique = originalFindUnique;
      prisma.outboundClick.create = originalCreate;
    }
  });

  it("tolera fallos de DB en OutboundClick sin romper el redirect y sin loggear secretos", async () => {
    const originalFindUnique = prisma.offer.findUnique;
    const originalCreate = prisma.outboundClick.create;
    const originalConsoleError = console.error;

    let loggedMessage: string | null = null;
    let loggedArgsCount = 0;

    prisma.offer.findUnique = (async () => ({
      url: "https://piranha.cl/vaporizador-crafty",
      storeId: 3,
      productId: 88,
    })) as unknown as typeof prisma.offer.findUnique;

    prisma.outboundClick.create = (async () => {
      throw new Error("Sensitive DB connection error: postgresql://secret_user:secret_pass@10.0.0.1/db");
    }) as unknown as typeof prisma.outboundClick.create;

    console.error = (...args: unknown[]) => {
      loggedArgsCount = args.length;
      loggedMessage = String(args[0]);
    };

    try {
      const res = await GET(new Request("http://localhost:3000/ir/88"), {
        params: Promise.resolve({ offerId: "88" }),
      });

      assert.equal(res.status, 302);
      assert.equal(res.headers.get("location"), "https://piranha.cl/vaporizador-crafty");
      assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
      assert.equal(res.headers.get("cache-control"), "private, no-store");

      // Comprobar que no se filtraron errores crudos con credenciales o URLs
      assert.equal(loggedArgsCount, 1);
      assert.equal(loggedMessage, "No se pudo registrar el clic saliente");
      assert.equal(String(loggedMessage).includes("secret_pass"), false);
      assert.equal(String(loggedMessage).includes("crafty"), false);
    } finally {
      prisma.offer.findUnique = originalFindUnique;
      prisma.outboundClick.create = originalCreate;
      console.error = originalConsoleError;
    }
  });
});
