import { createServer as createHttpsServer } from "node:https";
import { request as httpRequest } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import type { Duplex } from "node:stream";
import type { AddressInfo } from "node:net";

/**
 * Validador estricto para asegurar que el upstream sea exclusivamente
 * HTTP en loopback (localhost o 127.0.0.1), sin credenciales, rutas ni queries.
 */
export function validateLoopbackHttpUpstream(rawUrl: string): URL {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    throw new Error(`Upstream URL must be a non-empty string, received: ${String(rawUrl)}`);
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid upstream URL: "${rawUrl}"`);
  }

  if (parsed.protocol !== "http:") {
    throw new Error(`Upstream protocol must be "http:", got "${parsed.protocol}"`);
  }

  if (parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
    throw new Error(`Upstream hostname must be "localhost" or "127.0.0.1", got "${parsed.hostname}"`);
  }

  if (parsed.username || parsed.password) {
    throw new Error("Upstream URL must not contain credentials");
  }

  if (parsed.pathname !== "/" && parsed.pathname !== "") {
    throw new Error(`Upstream URL pathname must be root "/", got "${parsed.pathname}"`);
  }

  if (parsed.search || parsed.hash) {
    throw new Error("Upstream URL must not contain search query or hash fragment");
  }

  return parsed;
}

interface HttpsQaProxy {
  origin: string;
  close: () => Promise<void>;
}

/**
 * Inicia un proxy HTTPS local efímero vinculado estrictamente a loopback (127.0.0.1)
 * con puerto dinámico (0) para retransmitir tráfico hacia la instancia HTTP de Next.js.
 */
export async function startHttpsQaProxy(rawUpstreamUrl: string): Promise<HttpsQaProxy> {
  const upstream = validateLoopbackHttpUpstream(rawUpstreamUrl);

  const keyPath = process.env.E2E_TLS_KEY_FILE;
  const certPath = process.env.E2E_TLS_CERT_FILE;

  if (!keyPath || !certPath) {
    throw new Error(
      "Missing TLS certificate files in environment: E2E_TLS_KEY_FILE and E2E_TLS_CERT_FILE must be set with valid paths."
    );
  }

  if (!existsSync(keyPath)) {
    throw new Error(`TLS key file not found on disk at: "${keyPath}"`);
  }

  if (!existsSync(certPath)) {
    throw new Error(`TLS certificate file not found on disk at: "${certPath}"`);
  }

  const key = readFileSync(keyPath, "utf8");
  const cert = readFileSync(certPath, "utf8");

  const activeSockets = new Set<Duplex>();

  const server = createHttpsServer({ key, cert }, (req, res) => {
    const upstreamPort = upstream.port ? Number(upstream.port) : 80;

    const proxyReq = httpRequest(
      {
        hostname: upstream.hostname,
        port: upstreamPort,
        path: req.url,
        method: req.method,
        headers: {
          ...req.headers,
          "x-forwarded-host": req.headers.host,
          "x-forwarded-proto": "https",
        },
      },
      (upstreamRes) => {
        res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
        upstreamRes.pipe(res);
      },
    );

    proxyReq.on("error", () => {
      if (!res.headersSent) {
        res.writeHead(502);
        res.end("QA upstream unavailable");
      }
    });

    req.pipe(proxyReq);
  });

  server.on("connection", (socket) => {
    activeSockets.add(socket);
    socket.once("close", () => {
      activeSockets.delete(socket);
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.listen(0, "127.0.0.1", () => resolve());
    server.once("error", reject);
  });

  const address = server.address() as AddressInfo;
  const origin = `https://127.0.0.1:${address.port}`;

  return {
    origin,
    close: async () => {
      for (const socket of activeSockets) {
        socket.destroy();
      }
      activeSockets.clear();

      await new Promise<void>((resolve, reject) => {
        server.close((err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        });
      });
    },
  };
}
