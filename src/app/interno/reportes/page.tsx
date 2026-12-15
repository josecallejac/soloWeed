import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Metadata } from "next";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getCatalogFreshnessHours } from "@/lib/health";
import { prisma } from "@/lib/prisma";
import { getWebPushConfig, isPushEncryptionConfigured } from "@/lib/web-push";
import { CATALOG_AUDIT_DIR, CATALOG_AUDIT_RUNS_DIR } from "@/lib/catalog-audit-paths";
import { ConfirmActionButton } from "../confirm-action-button";
import { LogoutButton } from "../logout-button";
import { exportCatalogAudit } from "@/lib/export-catalog-audit";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Reportes de catálogo",
  robots: { index: false, follow: false },
};

type ReportsPageProps = {
  searchParams?: Promise<{
    compareRun?: string;
    file?: string;
    q?: string;
    run?: string;
  }>;
};

type ReportTable = {
  columns: string[];
  file: string;
  rows: Record<string, string>[];
};

const REPORT_FILES = [
  { file: "00-summary.csv", label: "Resumen" },
  { file: "01-home-visible.csv", label: "Home visible" },
  { file: "02-visible-products.csv", label: "Productos visibles" },
  { file: "03-categories.csv", label: "Categorías" },
  { file: "04-risks.csv", label: "Riesgos" },
  { file: "05-opportunities.csv", label: "Oportunidades" },
  { file: "06-single-store-curated.csv", label: "Curados 1 tienda" },
  { file: "07-two-store-curated.csv", label: "Curados 2 tiendas" },
  { file: "08-three-store-curated.csv", label: "Curados 3 tiendas" },
  { file: "09-four-store-curated.csv", label: "Curados 4+ tiendas" },
  { file: "10-five-store-curated.csv", label: "Curados 5 tiendas" },
  { file: "11-six-store-curated.csv", label: "Curados 6 tiendas" },
];

export default async function ReportsPage({ searchParams }: ReportsPageProps) {
  await requireAdmin();

  const params = (await searchParams) ?? {};
  const freshnessHours = getCatalogFreshnessHours();
  const runs = await getReportRuns();
  const selectedRun = runs.includes(params.run ?? "") ? params.run! : runs[0] ?? "legacy";
  const compareRun = runs.includes(params.compareRun ?? "") && params.compareRun !== selectedRun ? params.compareRun! : "";
  const selectedFile = REPORT_FILES.some((report) => report.file === params.file) ? params.file! : REPORT_FILES[0].file;
  const selectedReport = REPORT_FILES.find((report) => report.file === selectedFile) ?? REPORT_FILES[0];
  const query = typeof params.q === "string" ? params.q.trim() : "";
  const table = filterTable(await readReport(selectedReport.file, selectedRun), query);
  const comparison = compareRun ? compareTables(await readReport(selectedReport.file, selectedRun), await readReport(selectedReport.file, compareRun)) : null;
  const [clicks, operations, push] = await Promise.all([getOutboundClickStats(), getOperationsStats(), getPushOperationsStats()]);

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
              <Link className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white/70 transition-colors hover:text-[#86B874]" href="/interno/matches">
                Revisión de matches
              </Link>
              <Link className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white/70 transition-colors hover:text-[#86B874]" href="/interno/inteligencia-precios">
                Inteligencia de precios
              </Link>
              <LogoutButton />
            </div>
          </div>
          <h1 className="mt-4 font-display text-3xl font-extrabold tracking-[-0.035em] text-white sm:text-5xl">Reportes de catálogo</h1>
          <p className="mt-2.5 max-w-3xl text-sm leading-6 text-white/65">
            Vista interna de los CSV generados en <code className="font-mono text-xs text-white/85">reports/catalog-audit/runs</code>. Puedes regenerar reportes, filtrar tablas, comparar
            ejecuciones históricas y limpiar el historial cuando quieras. Al regenerar una vista, se recalcula solo el CSV activo y se conservan las
            demás vistas desde el último run.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <form action={regenerateReport}>
              <input name="file" type="hidden" value={selectedFile} />
              <input name="q" type="hidden" value={query} />
              <button className="rounded-xl bg-[#74A662] px-5 py-2.5 text-xs font-bold text-[#050507] transition-colors hover:bg-[#86B874]" type="submit">
                Regenerar esta vista
              </button>
            </form>
            <form action={clearReportHistory}>
              <input name="file" type="hidden" value={selectedFile} />
              <input name="q" type="hidden" value={query} />
              <input name="run" type="hidden" value={selectedRun} />
              <ConfirmActionButton
                className="rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-xs font-semibold text-white/85 transition-colors hover:border-[#74A662] hover:text-[#86B874]"
                confirmMessage="¿Seguro que quieres eliminar todas las carpetas históricas de reportes excepto la seleccionada?"
              >
                Limpiar histórico
              </ConfirmActionButton>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-5 py-8 sm:px-8 lg:px-10" id="main-content">
        <section className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#0c0c10] sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">Salud del catálogo</p>
              <h2 className="mt-1 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">Cobertura y frescura operativa</h2>
            </div>
            <p className="max-w-md text-sm leading-5 text-zinc-600 dark:text-white/55">
              Datos en vivo, solo lectura. Una oferta se considera pendiente de refresco si no se ve hace más de {freshnessHours} horas.
            </p>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Tiendas activas" value={operations.enabledStores} highlight />
            <Stat label="Ofertas" value={operations.offers} />
            <Stat label="Productos curados" value={operations.products} />
            <Stat label="Ofertas huérfanas" value={operations.orphanOffers} />
          </div>
          <div className="mt-5 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
            <div className="rounded-xl border border-black/10 bg-[#f6f6f3] p-4 dark:border-white/10 dark:bg-[#14141a]">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-500 dark:text-white/50">Frescura por tienda</p>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {operations.stores.map((store) => (
                  <div className="rounded-xl border border-black/8 bg-white px-3.5 py-2.5 dark:border-white/8 dark:bg-[#0c0c10]" key={store.id}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold">{store.name}</span>
                      <span className={store.staleOffers > 0 ? "font-mono text-xs font-bold text-amber-700 dark:text-amber-300" : "font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300"}>
                        {store.staleOffers > 0 ? `${store.staleOffers} vencidas` : "al día"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-500 dark:text-white/50">{store.offers} ofertas · última: {store.lastSeenAt ? formatOperationalDate(store.lastSeenAt) : "sin datos"}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-black/10 bg-[#f6f6f3] p-4 dark:border-white/10 dark:bg-[#14141a]">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-500 dark:text-white/50">Cobertura por producto</p>
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                {operations.coverage.map((tier) => <Stat key={tier.stores} label={`${tier.stores} tienda${tier.stores === 1 ? "" : "s"}`} value={tier.products} />)}
              </div>
            </div>
          </div>
        </section>

        <section className="mt-6 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#0c0c10] sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">Clics salientes (vía /ir)</p>
              <h2 className="mt-1 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">Tráfico referido a tiendas</h2>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-sm sm:min-w-60">
              <Stat label="Últimos 30 días" value={clicks.last30Days} highlight />
              <Stat label="Total histórico" value={clicks.total} />
            </div>
          </div>
          {clicks.byStore.length > 0 ? (
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {clicks.byStore.map((store) => (
                <div className="rounded-xl border border-black/10 bg-[#f6f6f3] px-4 py-3 dark:border-white/10 dark:bg-[#14141a]" key={store.name}>
                  <span className="block font-mono text-2xl font-extrabold tabular-nums">{store.count}</span>
                  <span className="text-xs font-semibold text-zinc-500 dark:text-white/55">{store.name}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-zinc-500 dark:text-white/55">
              Aún no hay clics registrados. Cada clic en &quot;Ir a tienda&quot; desde el catálogo o el detalle de producto queda registrado aquí.
            </p>
          )}
          {clicks.topProducts.length > 0 ? (
            <div className="mt-5">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-500 dark:text-white/50">Top productos por clics (30 días)</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {clicks.topProducts.map((product) => (
                  <span className="rounded-xl border border-black/10 bg-[#f6f6f3] px-3.5 py-2 text-xs font-semibold dark:border-white/10 dark:bg-[#14141a]" key={product.id}>
                    {product.name} · <span className="font-mono font-bold">{product.count}</span>
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </section>

        <section className="mt-6 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#0c0c10] sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">Notificaciones push</p>
              <h2 className="mt-1 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">Estado de alertas por dispositivo</h2>
            </div>
            <p className={`rounded-lg border px-3 py-1 font-mono text-xs font-bold ${push.configured && push.migrationReady ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300" : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"}`}>
              {push.configured && push.migrationReady ? "Listo" : push.configured ? "Migración pendiente" : "Sin VAPID"}
            </p>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Dispositivos activos" value={push.subscriptions} highlight />
            <Stat label="Alertas activas" value={push.alerts} />
            <Stat label="Entregas pendientes" value={push.pendingDeliveries} />
            <Stat label="Errores última corrida" value={push.lastRunErrors} />
          </div>
          <p className="mt-4 text-sm text-zinc-600 dark:text-white/55">
            Última corrida: <strong className="text-[#09090b] dark:text-white">{push.lastRunStatus ?? "sin ejecuciones"}</strong>{push.lastRunAt ? ` (${formatOperationalDate(push.lastRunAt)})` : ""}. Este bloque no expone endpoints ni claves.
          </p>
        </section>

        <form className="mt-6 grid gap-3 rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#0c0c10] lg:grid-cols-[1fr_1fr_1.2fr_auto]" method="get">
          <input name="file" type="hidden" value={selectedFile} />
          <label className="block">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500 dark:text-white/50">Reporte</span>
            <select className="mt-1 w-full rounded-xl border border-black/12 bg-[#f6f6f3] px-3.5 py-2.5 text-sm font-semibold dark:border-white/12 dark:bg-[#14141a]" name="run" defaultValue={selectedRun}>
              {runs.length > 0 ? runs.map((run) => <option key={run} value={run}>{formatRunLabel(run)}</option>) : <option value="legacy">Legacy</option>}
            </select>
          </label>
          <label className="block">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500 dark:text-white/50">Comparar con</span>
            <select className="mt-1 w-full rounded-xl border border-black/12 bg-[#f6f6f3] px-3.5 py-2.5 text-sm font-semibold dark:border-white/12 dark:bg-[#14141a]" name="compareRun" defaultValue={compareRun}>
              <option value="">Sin comparar</option>
              {runs.filter((run) => run !== selectedRun).map((run) => <option key={run} value={run}>{formatRunLabel(run)}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500 dark:text-white/50">Filtro texto</span>
            <input className="mt-1 w-full rounded-xl border border-black/12 bg-[#f6f6f3] px-3.5 py-2.5 text-sm font-semibold dark:border-white/12 dark:bg-[#14141a]" name="q" placeholder="Buscar en todas las columnas" defaultValue={query} />
          </label>
          <button className="self-end rounded-xl bg-accent px-5 py-2.5 text-xs font-bold text-accent-foreground transition-colors hover:bg-accent-hover" type="submit">
            Aplicar
          </button>
        </form>

        <nav aria-label="Vistas del reporte" className="mt-6 flex flex-wrap gap-2">
          {REPORT_FILES.map((report) => {
            const active = report.file === table.file;

            return (
              <Link
                aria-current={active ? "page" : undefined}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                  active
                    ? "bg-accent text-accent-foreground"
                    : "border border-black/10 bg-white text-zinc-700 hover:border-accent dark:border-white/10 dark:bg-[#0c0c10] dark:text-white/75 dark:hover:border-accent"
                }`}
                href={`/interno/reportes?file=${encodeURIComponent(report.file)}&run=${encodeURIComponent(selectedRun)}${compareRun ? `&compareRun=${encodeURIComponent(compareRun)}` : ""}${query ? `&q=${encodeURIComponent(query)}` : ""}`}
                key={report.file}
              >
                {report.label}
              </Link>
            );
          })}
        </nav>

        <section className="mt-6 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#0c0c10] sm:p-6">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <p className="font-mono text-xs font-semibold text-accent-text">{table.file} · {formatRunLabel(selectedRun)}</p>
              <h2 className="mt-1 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{selectedReport.label}</h2>
              {query ? <p className="mt-2 text-sm font-semibold text-zinc-500 dark:text-white/55">Filtro activo: {query}</p> : null}
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-sm sm:min-w-60">
              <Stat label="Filas" value={table.rows.length} highlight />
              <Stat label="Columnas" value={table.columns.length} />
            </div>
          </div>

          {comparison ? (
            <div className="mt-5 grid gap-3 sm:grid-cols-4">
              <Stat label="Agregadas" value={comparison.added} highlight />
              <Stat label="Eliminadas" value={comparison.removed} />
              <Stat label="Cambiadas" value={comparison.changed} />
              <Stat label="Iguales" value={comparison.same} />
            </div>
          ) : null}

          {table.rows.length > 0 ? (
            <div className="mt-5 max-h-[70vh] overflow-auto rounded-xl border border-black/10 dark:border-white/10">
              <table className="min-w-full border-collapse text-left text-sm">
                <thead className="sticky top-0 z-10 bg-[#09090d] text-white">
                  <tr>
                    {table.columns.map((column) => (
                      <th className="whitespace-nowrap px-3 py-3 text-xs font-bold uppercase tracking-[0.12em]" key={column} scope="col">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((row, index) => (
                    <tr className="border-t border-black/8 odd:bg-black/[0.02] dark:border-white/8 dark:odd:bg-white/[0.02]" key={index}>
                      {table.columns.map((column) => (
                        <td className={getCellClassName(column)} key={column} title={row[column]}>
                          {row[column]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="mt-5 rounded-xl border border-dashed border-black/15 p-8 text-center text-sm text-zinc-500 dark:border-white/15 dark:text-white/55">
              No hay filas para mostrar. Regenera el reporte con <code className="font-mono text-xs">npm run catalog:audit:export</code>.
            </div>
          )}
        </section>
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

async function getOperationsStats() {
  const staleSince = new Date(Date.now() - getCatalogFreshnessHours() * 60 * 60 * 1000);

  try {
    const [enabledStores, offers, products, orphanOffers, stores, coverage] = await Promise.all([
      prisma.store.count({ where: { enabled: true } }),
      prisma.offer.count(),
      prisma.product.count(),
      prisma.offer.count({ where: { productId: null } }),
      prisma.store.findMany({
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          _count: { select: { offers: true } },
          offers: { orderBy: { lastSeenAt: "desc" }, select: { lastSeenAt: true }, take: 1 },
        },
      }),
      prisma.$queryRaw<Array<{ products: bigint; stores: bigint }>>`
        SELECT COUNT(*) AS "products", "stores"
        FROM (
          SELECT "productId", COUNT(DISTINCT "storeId") AS "stores"
          FROM "Offer"
          WHERE "productId" IS NOT NULL
          GROUP BY "productId"
        ) AS "coverage"
        GROUP BY "stores"
        ORDER BY "stores" ASC
      `,
    ]);
    const staleCounts = await prisma.offer.groupBy({
      by: ["storeId"],
      where: { lastSeenAt: { lt: staleSince } },
      _count: true,
    });
    const staleByStore = new Map(staleCounts.map((row) => [row.storeId, row._count]));

    return {
      enabledStores,
      offers,
      products,
      orphanOffers,
      stores: stores.map((store) => ({
        id: store.id,
        name: store.name,
        offers: store._count.offers,
        staleOffers: staleByStore.get(store.id) ?? 0,
        lastSeenAt: store.offers[0]?.lastSeenAt ?? null,
      })),
      coverage: coverage.map((row) => ({ products: Number(row.products), stores: Number(row.stores) })),
    };
  } catch {
    return { enabledStores: 0, offers: 0, products: 0, orphanOffers: 0, stores: [], coverage: [] };
  }
}

async function getOutboundClickStats() {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  try {
    const [total, last30Days, byStoreRaw, byProductRaw] = await Promise.all([
      prisma.outboundClick.count(),
      prisma.outboundClick.count({ where: { createdAt: { gte: since } } }),
      prisma.outboundClick.groupBy({ by: ["storeId"], _count: true, where: { createdAt: { gte: since } } }),
      prisma.outboundClick.groupBy({
        by: ["productId"],
        _count: true,
        where: { createdAt: { gte: since }, productId: { not: null } },
        orderBy: { _count: { productId: "desc" } },
        take: 10,
      }),
    ]);

    const stores = await prisma.store.findMany({ select: { id: true, name: true } });
    const storeNames = new Map(stores.map((store) => [store.id, store.name]));
    const productIds = byProductRaw.map((row) => row.productId).filter((id): id is number => id !== null);
    const products = productIds.length > 0
      ? await prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true } })
      : [];
    const productNames = new Map(products.map((product) => [product.id, product.name]));

    return {
      total,
      last30Days,
      byStore: byStoreRaw
        .map((row) => ({ name: storeNames.get(row.storeId) ?? `Tienda ${row.storeId}`, count: row._count }))
        .sort((a, b) => b.count - a.count),
      topProducts: byProductRaw.map((row) => ({
        id: row.productId!,
        name: productNames.get(row.productId!) ?? `Producto ${row.productId}`,
        count: row._count,
      })),
    };
  } catch {
    return { total: 0, last30Days: 0, byStore: [], topProducts: [] };
  }
}

async function getPushOperationsStats() {
  const configured = getWebPushConfig().configured && isPushEncryptionConfigured();
  try {
    const [subscriptions, alerts, pendingDeliveries, lastRun] = await Promise.all([
      prisma.webPushSubscription.count({ where: { enabled: true } }),
      prisma.webPushPriceAlert.count({ where: { enabled: true } }),
      prisma.webPushDelivery.count({ where: { status: "pending", alert: { enabled: true, subscription: { enabled: true } } } }),
      prisma.webPushRun.findFirst({ orderBy: { startedAt: "desc" }, select: { startedAt: true, status: true, errors: true } }),
    ]);
    return {
      alerts,
      configured,
      lastRunAt: lastRun?.startedAt ?? null,
      lastRunErrors: lastRun?.errors ?? 0,
      lastRunStatus: lastRun?.status ?? null,
      migrationReady: true,
      pendingDeliveries,
      subscriptions,
    };
  } catch {
    return {
      alerts: 0,
      configured,
      lastRunAt: null,
      lastRunErrors: 0,
      lastRunStatus: null,
      migrationReady: false,
      pendingDeliveries: 0,
      subscriptions: 0,
    };
  }
}

async function readReport(file: string, run: string): Promise<ReportTable> {
  const baseDir = run === "legacy" ? CATALOG_AUDIT_DIR : join(CATALOG_AUDIT_RUNS_DIR, run);

  return readReportFromPath(file, join(baseDir, file));
}

async function readReportFromPath(file: string, path: string): Promise<ReportTable> {
  try {
    const content = await readFile(path, "utf8");
    const rows = parseCsv(content.replace(/^\ufeff/, ""));
    const [columns = [], ...values] = rows;

    return {
      columns,
      file,
      rows: values.map((row) => Object.fromEntries(columns.map((column, index) => [column, row[index] ?? ""]))),
    };
  } catch {
    return { columns: [], file, rows: [] };
  }
}

async function getReportRuns() {
  try {
    const entries = await readdir(CATALOG_AUDIT_RUNS_DIR, { withFileTypes: true });

    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort().reverse();
  } catch {
    return [];
  }
}

function filterTable(table: ReportTable, query: string): ReportTable {
  if (!query) return table;
  const normalized = query.toLowerCase();

  return {
    ...table,
    rows: table.rows.filter((row) => Object.values(row).some((value) => value.toLowerCase().includes(normalized))),
  };
}

function compareTables(current: ReportTable, previous: ReportTable) {
  const currentRows = new Map(current.rows.map((row, index) => [getCompareKey(row, index), JSON.stringify(row)]));
  const previousRows = new Map(previous.rows.map((row, index) => [getCompareKey(row, index), JSON.stringify(row)]));
  let added = 0;
  let removed = 0;
  let changed = 0;
  let same = 0;

  for (const [key, value] of currentRows) {
    if (!previousRows.has(key)) {
      added += 1;
    } else if (previousRows.get(key) !== value) {
      changed += 1;
    } else {
      same += 1;
    }
  }

  for (const key of previousRows.keys()) {
    if (!currentRows.has(key)) removed += 1;
  }

  return { added, changed, removed, same };
}

function getCompareKey(row: Record<string, string>, index: number) {
  return row.id || row.metric || row.category || row.name || `${index}`;
}

function getCellClassName(column: string) {
  const base = "px-3 py-2 align-top text-zinc-700 dark:text-white/75";

  if (["name", "titles", "stores"].includes(column)) {
    return `${base} min-w-64 max-w-[420px] whitespace-normal break-words leading-5`;
  }

  return `${base} max-w-[260px] whitespace-nowrap overflow-hidden text-ellipsis`;
}

function formatRunLabel(run: string) {
  if (run === "legacy") return "Legacy";

  const date = parseRunDate(run);

  if (!date) return run;

  return new Intl.DateTimeFormat("es-CL", {
    dateStyle: "short",
    timeStyle: "medium",
    timeZone: "America/Santiago",
  }).format(date);
}

function formatOperationalDate(date: Date) {
  return new Intl.DateTimeFormat("es-CL", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Santiago",
  }).format(date);
}

function parseRunDate(run: string) {
  const match = run.match(/^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/);

  if (!match) return null;

  return new Date(`${match[1]}T${match[2]}:${match[3]}:${match[4]}.${match[5]}Z`);
}

async function regenerateReport(formData: FormData) {
  "use server";

  await requireAdmin();

  const file = String(formData.get("file") ?? REPORT_FILES[0].file);
  const query = String(formData.get("q") ?? "");
  const selectedFile = REPORT_FILES.some((report) => report.file === file) ? file : REPORT_FILES[0].file;
  const result = await exportCatalogAudit({ file: selectedFile });
  const params = new URLSearchParams({ file: selectedFile, run: result.runId });

  if (query) params.set("q", query);

  revalidatePath("/interno/reportes");
  redirect(`/interno/reportes?${params.toString()}`);
}

async function clearReportHistory(formData: FormData) {
  "use server";

  await requireAdmin();

  const file = String(formData.get("file") ?? REPORT_FILES[0].file);
  const query = String(formData.get("q") ?? "");
  const run = String(formData.get("run") ?? "");
  const runs = await getReportRuns();
  const selectedFile = REPORT_FILES.some((report) => report.file === file) ? file : REPORT_FILES[0].file;
  const runToKeep = runs.includes(run) ? run : runs[0] ?? "";

  await Promise.all(runs.filter((entry) => entry !== runToKeep).map((entry) => rm(join(CATALOG_AUDIT_RUNS_DIR, entry), { force: true, recursive: true })));

  const params = new URLSearchParams({ file: selectedFile });

  if (runToKeep) params.set("run", runToKeep);
  if (query) params.set("q", query);

  revalidatePath("/interno/reportes");
  redirect(`/interno/reportes?${params.toString()}`);
}

function parseCsv(content: string) {
  const rows: string[][] = [];
  let cell = "";
  let row: string[] = [];
  let quoted = false;

  for (let index = 0; index < content.length; index += 1) {
    const char = content[index];
    const next = content[index + 1];

    if (char === '"' && quoted && next === '"') {
      cell += '"';
      index += 1;
      continue;
    }

    if (char === '"') {
      quoted = !quoted;
      continue;
    }

    if (char === "," && !quoted) {
      row.push(cell);
      cell = "";
      continue;
    }

    if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(cell);
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = "";
      continue;
    }

    cell += char;
  }

  if (cell || row.length > 0) {
    row.push(cell);
    if (row.some(Boolean)) rows.push(row);
  }

  return rows;
}
