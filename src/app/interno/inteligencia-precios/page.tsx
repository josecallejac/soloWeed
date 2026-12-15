import { randomBytes } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatPrice, formatShortDate } from "@/lib/format";
import { SITE_URL } from "@/lib/site";
import { ConfirmActionButton } from "../confirm-action-button";
import { LogoutButton } from "../logout-button";
import { ShareLink } from "./share-link";
import {
  ALERT_WINDOW_DAYS,
  GAP_MIN_STORES,
  OUTLIER_RATIO,
  getAssortmentGap,
  getPriceIntelligence,
  positionStatus,
  summarizeCategories,
} from "./data";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Inteligencia de precios",
  robots: { index: false, follow: false },
};

async function generateShareToken(formData: FormData) {
  "use server";

  await requireAdmin();

  const storeId = Number(formData.get("storeId"));
  if (!Number.isInteger(storeId)) return;

  const store = await prisma.store.findFirst({ where: { id: storeId, enabled: true }, select: { id: true } });
  if (!store) return;

  await prisma.store.update({
    where: { id: store.id },
    data: { shareToken: randomBytes(16).toString("base64url") },
  });

  revalidatePath("/interno/inteligencia-precios");
}

async function disableShareToken(formData: FormData) {
  "use server";

  await requireAdmin();

  const storeId = Number(formData.get("storeId"));
  if (!Number.isInteger(storeId)) return;

  await prisma.store.update({ where: { id: storeId }, data: { shareToken: null } });

  revalidatePath("/interno/inteligencia-precios");
}

type InteligenciaPreciosPageProps = {
  searchParams?: Promise<{ store?: string }>;
};

export default async function InteligenciaPreciosPage({ searchParams }: InteligenciaPreciosPageProps) {
  await requireAdmin();

  const stores = await prisma.store.findMany({ where: { enabled: true }, orderBy: { name: "asc" } });
  const params = (await searchParams) ?? {};
  const selectedStore = stores.find((s) => s.slug === params.store) ?? stores[0];

  const [data, gap] = selectedStore
    ? await Promise.all([getPriceIntelligence(selectedStore.id), getAssortmentGap(selectedStore.id)])
    : [null, null];

  return (
    <div className="min-h-screen overflow-x-clip bg-[#f6f6f3] text-[#09090b] dark:bg-[#050507] dark:text-[#fafafa]">
      <header className="border-b border-black/10 bg-[#09090d] text-white dark:border-white/10">
        <div className="mx-auto w-full max-w-7xl px-5 py-6 sm:px-8 lg:px-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.2em] text-[#86B874]" href="/">
              <span aria-hidden="true" className="size-2 rounded-full bg-[#74A662]" />
              SoloWeed · Panel interno
            </Link>
            <div className="flex flex-wrap items-center gap-3">
              <Link className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white/70 transition-colors hover:text-[#86B874]" href="/interno/reportes">
                Reportes
              </Link>
              <Link className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white/70 transition-colors hover:text-[#86B874]" href="/interno/matches">
                Matches
              </Link>
              <LogoutButton />
            </div>
          </div>
          <h1 className="mt-4 font-display text-3xl font-extrabold tracking-[-0.035em] text-white sm:text-5xl">
            Inteligencia de precios
          </h1>
          <p className="mt-2.5 max-w-3xl text-sm leading-6 text-white/65">
            Demo para mostrarle a una tienda cómo se compara su precio frente a las otras que scrapeamos, y cuándo
            un competidor le bajó el precio en los últimos {ALERT_WINDOW_DAYS} días. Vista interna, no pública.
          </p>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-5 py-8 sm:px-8 lg:px-10" id="main-content">
        <nav aria-label="Tiendas monitoreadas" className="flex flex-wrap gap-2">
          {stores.map((store) => {
            const active = store.id === selectedStore?.id;

            return (
              <Link
                aria-current={active ? "page" : undefined}
                className={`rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                  active
                    ? "bg-accent text-accent-foreground"
                    : "border border-black/10 bg-white text-zinc-700 hover:border-accent dark:border-white/10 dark:bg-[#0c0c10] dark:text-white/75 dark:hover:border-accent"
                }`}
                href={`/interno/inteligencia-precios?store=${encodeURIComponent(store.slug)}`}
                key={store.slug}
              >
                {store.name}
              </Link>
            );
          })}
        </nav>

        {selectedStore ? (
          <section className="mt-6 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#0c0c10] sm:p-6">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">Link para compartir</p>
            <h2 className="mt-1 font-display text-2xl font-extrabold tracking-tight">Demo pública de {selectedStore.name}</h2>
            {selectedStore.shareToken ? (
              <div className="mt-4 space-y-3">
                <ShareLink url={`${SITE_URL}/precios/${selectedStore.shareToken}`} />
                <div className="flex flex-wrap gap-2">
                  <form action={generateShareToken}>
                    <input name="storeId" type="hidden" value={selectedStore.id} />
                    <ConfirmActionButton
                      className="rounded-xl border border-black/15 bg-[#f6f6f3] px-4 py-2 text-xs font-bold text-zinc-800 transition-colors hover:border-accent dark:border-white/15 dark:bg-[#14141a] dark:text-white/80 dark:hover:border-accent"
                      confirmMessage={`¿Rotar el link público de ${selectedStore.name}? El enlace anterior dejará de funcionar inmediatamente.`}
                    >
                      Rotar link
                    </ConfirmActionButton>
                  </form>
                  <form action={disableShareToken}>
                    <input name="storeId" type="hidden" value={selectedStore.id} />
                    <ConfirmActionButton
                      className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-2 text-xs font-bold text-red-700 transition-colors hover:bg-red-500/15 dark:text-red-300"
                      confirmMessage={`¿Desactivar el link público de ${selectedStore.name}? Quienes tengan la URL ya no podrán ver la demo.`}
                    >
                      Desactivar
                    </ConfirmActionButton>
                  </form>
                </div>
                <p className="text-xs text-zinc-500 dark:text-white/50">
                  Solo lectura, sin login. Rotar invalida el link anterior; desactivar lo apaga por completo.
                </p>
              </div>
            ) : (
              <div className="mt-4">
                <form action={generateShareToken}>
                  <input name="storeId" type="hidden" value={selectedStore.id} />
                  <button className="rounded-xl bg-accent px-5 py-2.5 text-xs font-bold text-accent-foreground transition-colors hover:bg-accent-hover" type="submit">
                    Generar link público
                  </button>
                </form>
                <p className="mt-2 text-xs text-zinc-500 dark:text-white/50">
                  Crea un enlace de solo lectura para mandarle esta demo a {selectedStore.name} sin darle acceso al panel.
                </p>
              </div>
            )}
          </section>
        ) : null}

        {!data ? (
          <div className="mt-6 rounded-2xl border border-black/10 bg-white p-8 text-center text-sm text-zinc-500 dark:border-white/10 dark:bg-[#0c0c10] dark:text-white/55">
            No hay tiendas configuradas.
          </div>
        ) : (
          <>
            <section className="mt-6 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#0c0c10] sm:p-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
                    Posición competitiva de {selectedStore!.name}
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
                    {data.positions.length} productos comparables
                  </h2>
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-sm sm:min-w-[24rem] sm:grid-cols-4">
                  <Stat label="Bajo mediana" value={data.summary.cheapest} highlight />
                  <Stat label="En mediana" value={data.summary.tied} />
                  <Stat label="Sobre mediana" value={data.summary.overpriced} />
                  <Stat label="Clics 30d" value={data.clicks.last30Days} />
                </div>
              </div>
              {data.summary.overpriced > 0 ? (
                <p className="mt-4 text-sm font-semibold text-zinc-600 dark:text-white/65">
                  Diferencia promedio sobre la mediana: {data.summary.avgGapPct.toFixed(1)}%
                </p>
              ) : null}
              {data.summary.suspects > 0 ? (
                <p className="mt-2 text-xs text-zinc-500 dark:text-white/50">
                  {data.summary.suspects} pares con diferencia mayor a {OUTLIER_RATIO}x quedan fuera del resumen
                  (probable repuesto/variante mal emparejado) — marcados como &quot;Revisar&quot; al final de la tabla.
                </p>
              ) : null}
              {data.positions.length > 0 ? (
                <a
                  className="mt-4 inline-flex items-center rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-foreground transition-colors hover:bg-accent-hover"
                  href={`/interno/inteligencia-precios/export?store=${encodeURIComponent(selectedStore!.slug)}`}
                >
                  Exportar CSV
                </a>
              ) : null}

              {data.positions.length > 0 ? (
                <div className="mt-5 max-h-[60vh] overflow-auto rounded-xl border border-black/10 dark:border-white/10">
                  <table className="min-w-full border-collapse text-left text-sm">
                    <thead className="sticky top-0 z-10 bg-[#09090d] text-white">
                      <tr>
                        <th className="whitespace-nowrap px-3 py-3 text-xs font-bold uppercase tracking-[0.12em]" scope="col">Producto</th>
                        <th className="whitespace-nowrap px-3 py-3 text-xs font-bold uppercase tracking-[0.12em]" scope="col">Tu precio</th>
                        <th className="whitespace-nowrap px-3 py-3 text-xs font-bold uppercase tracking-[0.12em]" scope="col">Mediana / mínimo</th>
                        <th className="whitespace-nowrap px-3 py-3 text-xs font-bold uppercase tracking-[0.12em]" scope="col">Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.positions.map((row) => {
                        const gap = row.myPrice - row.marketMedianPrice;
                        const status = positionStatus(row);
                        const statusClass = row.suspect
                          ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                          : gap > 0
                            ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                            : gap < 0
                              ? "border-accent/50 bg-accent/15 text-[#09090b] dark:bg-accent/15 dark:text-accent-text"
                              : "border-black/10 bg-black/5 text-zinc-700 dark:border-white/10 dark:bg-white/5 dark:text-white/70";

                        return (
                          <tr className="border-t border-black/8 odd:bg-black/[0.02] dark:border-white/8 dark:odd:bg-white/[0.02]" key={row.productId}>
                            <td className="max-w-[320px] whitespace-normal break-words px-3 py-2.5 align-top text-zinc-800 dark:text-white/85">
                              {row.productPath ? (
                                <Link className="underline decoration-black/25 underline-offset-2 hover:decoration-accent dark:decoration-white/25" href={row.productPath} rel="noreferrer" target="_blank">
                                  {row.productName}
                                </Link>
                              ) : (
                                row.productName
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 align-top font-mono font-bold tabular-nums">{formatPrice(row.myPrice)}</td>
                            <td className="whitespace-nowrap px-3 py-2.5 align-top font-mono tabular-nums text-zinc-700 dark:text-white/75">
                              {formatPrice(row.marketMedianPrice)} <span className="text-zinc-500 dark:text-white/45">/ {formatPrice(row.bestOtherPrice)} ({row.bestOtherStore})</span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 align-top">
                              <span className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-bold ${statusClass}`}>
                                {status}
                                {row.suspect
                                  ? ` ${(Math.max(row.myPrice, row.marketMedianPrice) / Math.min(row.myPrice, row.marketMedianPrice)).toFixed(1)}x`
                                  : gap !== 0
                                    ? ` ${formatPrice(Math.abs(gap))}`
                                    : ""}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="mt-5 text-sm text-zinc-500 dark:text-white/55">
                  Esta tienda no tiene productos comparables (con al menos otra tienda ofreciéndolo) todavía.
                </p>
              )}
            </section>

            <section className="mt-6 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#0c0c10] sm:p-6">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">Últimos {ALERT_WINDOW_DAYS} días</p>
              <h2 className="mt-1 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">Alertas de undercut</h2>
              {data.alerts.length > 0 ? (
                <div className="mt-4 space-y-2.5">
                  {data.alerts.map((alert, index) => (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-500/25 bg-red-500/5 px-4 py-3" key={`${alert.productId}-${index}`}>
                      <div>
                        {alert.productPath ? (
                          <Link className="font-semibold text-[#09090b] underline decoration-black/25 underline-offset-2 hover:decoration-accent dark:text-white dark:decoration-white/25" href={alert.productPath} rel="noreferrer" target="_blank">
                            {alert.productName}
                          </Link>
                        ) : (
                          <p className="font-semibold">{alert.productName}</p>
                        )}
                        <p className="text-xs text-zinc-600 dark:text-white/55">
                          {alert.competitorStore} bajó de {formatPrice(alert.previousPrice)} a {formatPrice(alert.newPrice)} · {formatShortDate(alert.recordedAt)}
                        </p>
                      </div>
                      <span className="rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-1 font-mono text-xs font-bold text-red-700 dark:text-red-300">
                        Tu precio: {formatPrice(alert.myPrice)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-sm text-zinc-500 dark:text-white/55">
                  Ningún competidor te bajó el precio en los últimos {ALERT_WINDOW_DAYS} días.
                </p>
              )}
            </section>

            {gap ? (
              <section className="mt-6 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#0c0c10] sm:p-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
                      Lo observado en varias tiendas y no detectado aquí
                    </p>
                    <h2 className="mt-1 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">Brecha de surtido</h2>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5 text-sm sm:min-w-72">
                    <Stat label={`En ${GAP_MIN_STORES}+ tiendas`} value={gap.summary.total} />
                    <Stat label="En 4+ tiendas" value={gap.summary.wide} highlight />
                    <Stat label="Marcas ausentes" value={gap.summary.missingBrands} />
                  </div>
                </div>
                {gap.brands.length > 0 ? (
                  <div className="mt-5 max-h-[60vh] overflow-auto rounded-xl border border-black/10 dark:border-white/10">
                    <table className="min-w-full border-collapse text-left text-sm">
                      <thead className="sticky top-0 z-10 bg-[#09090d] text-white">
                        <tr>
                          <th className="whitespace-nowrap px-3 py-3 text-xs font-bold uppercase tracking-[0.12em]" scope="col">Marca</th>
                          <th className="whitespace-nowrap px-3 py-3 text-xs font-bold uppercase tracking-[0.12em]" scope="col">Productos</th>
                          <th className="whitespace-nowrap px-3 py-3 text-xs font-bold uppercase tracking-[0.12em]" scope="col">En 4+</th>
                          <th className="whitespace-nowrap px-3 py-3 text-xs font-bold uppercase tracking-[0.12em]" scope="col">Desde</th>
                          <th className="whitespace-nowrap px-3 py-3 text-xs font-bold uppercase tracking-[0.12em]" scope="col">Categorías</th>
                        </tr>
                      </thead>
                      <tbody>
                        {gap.brands.map((brand) => (
                          <tr className="border-t border-black/8 odd:bg-black/[0.02] dark:border-white/8 dark:odd:bg-white/[0.02]" key={brand.brandKey}>
                            <td className="px-3 py-2.5 align-top font-semibold">
                              {brand.brandName}
                              {!brand.carriedByStore ? (
                                <span className="ml-2 whitespace-nowrap rounded-md bg-accent px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-accent-foreground">
                                  no detectada
                                </span>
                              ) : null}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 align-top font-mono font-bold tabular-nums">{brand.products}</td>
                            <td className="whitespace-nowrap px-3 py-2.5 align-top font-mono tabular-nums text-zinc-600 dark:text-white/70">{brand.wideProducts}</td>
                            <td className="whitespace-nowrap px-3 py-2.5 align-top font-mono tabular-nums text-zinc-600 dark:text-white/70">{formatPrice(brand.minPrice)}</td>
                            <td className="px-3 py-2.5 align-top text-xs text-zinc-500 dark:text-white/55">{summarizeCategories(brand.categories)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-zinc-500 dark:text-white/55">
                    Esta tienda no tiene brecha: vende todo lo que venden {GAP_MIN_STORES}+ competidores.
                  </p>
                )}
              </section>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}

function Stat({ label, value, highlight = false }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-black/10 bg-[#f6f6f3] px-3.5 py-3 pl-4 dark:border-white/10 dark:bg-[#14141a]">
      {highlight ? <span aria-hidden="true" className="absolute inset-y-2.5 left-0 w-1 rounded-r-full bg-accent" /> : null}
      <span className={`block font-mono text-2xl font-extrabold tabular-nums ${highlight ? "text-[#09090b] dark:text-accent-text" : "text-[#09090b] dark:text-white"}`}>{value}</span>
      <span className="mt-0.5 block text-[11px] font-semibold text-zinc-500 dark:text-white/55">{label}</span>
    </div>
  );
}
