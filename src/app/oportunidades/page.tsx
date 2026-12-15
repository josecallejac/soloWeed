import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { formatDateTime, formatPrice } from "@/lib/format";
import { formatCategoryDisplayName } from "@/lib/catalog-landing";
import { getOpportunityData, type NewComparisonOpportunity, type PriceDropOpportunity, type RestockOpportunity, type SavingsOpportunity } from "@/lib/opportunities";
import { SITE_NAME, SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Radar de oportunidades",
  description: "Bajadas de precio, reposiciones y diferencias entre growshops detectadas por SoloWeed.",
  alternates: { canonical: "/oportunidades" },
  openGraph: {
    siteName: SITE_NAME,
    locale: "es_CL",
    title: `Radar de oportunidades | ${SITE_NAME}`,
    description: "Encuentra movimientos recientes de precio y stock en growshops de Chile.",
    url: `${SITE_URL}/oportunidades`,
    type: "website",
    images: [
      {
        url: "/og-default.png",
        width: 1200,
        height: 630,
        alt: `Radar de oportunidades | ${SITE_NAME}`,
        type: "image/png",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `Radar de oportunidades | ${SITE_NAME}`,
    description: "Encuentra movimientos recientes de precio y stock en growshops de Chile.",
    images: [{ url: "/og-default.png", alt: `Radar de oportunidades | ${SITE_NAME}` }],
  },
};

export default async function OpportunitiesPage() {
  const data = await getOpportunityData();
  const totalSignals = data.priceDrops.length + data.restocks.length + data.savings.length;

  return (
    <div className="min-h-screen overflow-x-clip bg-[#f6f6f3] text-[#09090b] dark:bg-[#050507] dark:text-[#fafafa]">
      <SiteHeader subtitle="Radar de precios" />

      <main id="main-content">
      <section className="border-b border-black/10 bg-[#ecece7] dark:border-white/10 dark:bg-[#09090d]">
        <div className="mx-auto w-full max-w-7xl px-5 py-10 sm:px-8 lg:px-10 lg:py-14">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-accent-text">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
              Señales del catálogo
            </p>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-[-0.035em] sm:text-5xl">Radar de oportunidades</h1>
            <p className="mt-4 max-w-2xl text-sm leading-6 text-zinc-600 sm:text-base dark:text-white/60">
              Reunimos cambios recientes para que puedas decidir rápido: bajadas reales, productos que volvieron a estar disponibles y diferencias de precio entre tiendas.
            </p>
          </div>

          <div className="mt-7 grid gap-3 sm:grid-cols-3">
            <RadarStat label="Bajadas detectadas" value={String(data.priceDrops.length)} highlight />
            <RadarStat label="Reposiciones" value={String(data.restocks.length)} />
            <RadarStat label="Comparaciones con ahorro" value={String(data.savings.length)} />
          </div>

          <div className="mt-5 rounded-2xl border border-black/10 bg-white p-4 text-sm leading-6 text-zinc-600 dark:border-white/10 dark:bg-[#0c0c10] dark:text-white/55">
            {data.dbReady && totalSignals > 0 ? (
              <>Actualizado {formatDateTime(data.generatedAt)} · las señales se calculan sobre cambios de precio y stock registrados en el catálogo.</>
            ) : data.dbReady ? (
              "Todavía no hay movimientos suficientes para mostrar. Vuelve después del próximo refresco del catálogo."
            ) : (
              "El catálogo no está disponible en este momento. El radar volverá a calcularse cuando la base esté conectada."
            )}
          </div>
        </div>
      </section>

      <section className="mx-auto grid w-full max-w-7xl gap-8 px-5 py-10 sm:px-8 lg:grid-cols-2 lg:px-10">
        <OpportunitySection
          eyebrow="Precio"
          title="Bajadas recientes"
          description="Cambios que bajaron al menos 3% o $1.000 y tienen una observación anterior para comparar."
          empty="No hay bajadas recientes con datos comparables."
        >
          {data.priceDrops.map((item) => <PriceDropCard item={item} key={`${item.offerId}-${item.recordedAt.toISOString()}`} />)}
        </OpportunitySection>

        <OpportunitySection
          eyebrow="Stock"
          title="Volvieron a estar disponibles"
          description="Ofertas que registraron una transición desde sin stock a disponibles."
          empty="No hay reposiciones recientes registradas."
        >
          {data.restocks.map((item) => <RestockCard item={item} key={`${item.offerId}-${item.recordedAt.toISOString()}`} />)}
        </OpportunitySection>

        <OpportunitySection
          eyebrow="Comparación"
          title="Dónde puedes ahorrar más"
          description="La diferencia entre la oferta disponible más cara y la más barata de cada producto."
          empty="No hay diferencias de precio suficientes para comparar."
          className="lg:col-span-2"
        >
          {data.savings.length > 0 ? <div className="grid gap-3 md:grid-cols-2">
            {data.savings.map((item) => <SavingsCard item={item} key={item.productId} />)}
          </div> : null}
        </OpportunitySection>

        {data.newComparisons.length > 0 ? (
          <OpportunitySection
            eyebrow="Catálogo"
            title="Comparaciones nuevas"
            description="Productos curados recientemente que ya tienen más de una tienda para contrastar."
            empty=""
            className="lg:col-span-2"
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {data.newComparisons.map((item) => <NewComparisonCard item={item} key={item.productId} />)}
            </div>
          </OpportunitySection>
        ) : null}
      </section>
      </main>

      <SiteFooter />
    </div>
  );
}

function RadarStat({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div
      className="relative overflow-hidden rounded-2xl border border-black/10 bg-white p-4 pl-5 dark:border-white/10 dark:bg-[#0c0c10]"
    >
      {highlight ? <span aria-hidden="true" className="absolute inset-y-3 left-0 w-1 rounded-r-full bg-accent" /> : null}
      <span className={`block font-mono text-3xl font-extrabold tabular-nums ${highlight ? "text-[#09090b] dark:text-accent-text" : "text-[#09090b] dark:text-white"}`}>
        {value}
      </span>
      <span className="mt-1 block text-xs font-semibold text-zinc-500 dark:text-white/55">{label}</span>
    </div>
  );
}

function OpportunitySection({ eyebrow, title, description, empty, children, className = "" }: { eyebrow: string; title: string; description: string; empty: string; children: React.ReactNode; className?: string }) {
  const hasChildren = Array.isArray(children) ? children.length > 0 : Boolean(children);
  return (
    <section className={`rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#0c0c10] sm:p-6 ${className}`}>
      <p className="font-mono text-xs font-semibold text-accent-text">{eyebrow}</p>
      <h2 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-white/55">{description}</p>
      {hasChildren ? <div className="mt-5 space-y-3">{children}</div> : <p className="mt-5 rounded-xl border border-dashed border-black/15 p-5 text-sm text-zinc-500 dark:border-white/15 dark:text-white/45">{empty}</p>}
    </section>
  );
}

function PriceDropCard({ item }: { item: PriceDropOpportunity }) {
  return (
    <Link href={item.productHref} className="block rounded-xl border border-black/8 bg-[#f6f6f3] p-4 transition-colors hover:border-accent dark:border-white/8 dark:bg-[#14141a] dark:hover:border-accent">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-bold">{item.productName}</p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-white/45">{item.storeName} · {formatCategoryDisplayName(item.category)}</p>
        </div>
        <span className="shrink-0 rounded-lg border border-emerald-500/30 bg-emerald-500/12 px-2 py-0.5 font-mono text-xs font-bold text-emerald-800 dark:text-emerald-300">-{item.dropPercent}%</span>
      </div>
      <div className="mt-3.5 flex items-end justify-between gap-3">
        <div>
          <span className="block font-mono text-xs text-zinc-400 line-through dark:text-white/35">{formatPrice(item.previousPrice)}</span>
          <span className="block font-mono text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">{formatPrice(item.currentPrice)}</span>
        </div>
        <span className="text-xs font-semibold text-zinc-600 dark:text-white/55">Ahorras {formatPrice(item.dropAmount)}</span>
      </div>
      <p className="mt-3 font-mono text-[11px] text-zinc-400 dark:text-white/35">Registrado {formatDateTime(item.recordedAt)}</p>
    </Link>
  );
}

function RestockCard({ item }: { item: RestockOpportunity }) {
  return (
    <Link href={item.productHref} className="block rounded-xl border border-black/8 bg-[#f6f6f3] p-4 transition-colors hover:border-accent dark:border-white/8 dark:bg-[#14141a] dark:hover:border-accent">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-bold">{item.productName}</p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-white/45">{item.storeName} · {formatCategoryDisplayName(item.category)}</p>
        </div>
        <span className="shrink-0 rounded-lg bg-accent px-2 py-0.5 text-[11px] font-bold text-accent-foreground">Con stock</span>
      </div>
      <div className="mt-3.5 flex items-end justify-between gap-3">
        <span className="font-mono text-xl font-bold tabular-nums">{formatPrice(item.price)}</span>
        <span className="text-xs font-semibold text-zinc-600 dark:text-white/55">Ver comparación →</span>
      </div>
      <p className="mt-3 font-mono text-[11px] text-zinc-400 dark:text-white/35">Registrado {formatDateTime(item.recordedAt)}</p>
    </Link>
  );
}

function SavingsCard({ item }: { item: SavingsOpportunity }) {
  return (
    <Link href={item.productHref} className="block rounded-xl border border-black/8 bg-[#f6f6f3] p-4 transition-colors hover:border-accent dark:border-white/8 dark:bg-[#14141a] dark:hover:border-accent">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-bold">{item.productName}</p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-white/45">{item.storeCount} tiendas · {formatCategoryDisplayName(item.category)}</p>
        </div>
        <span className="shrink-0 rounded-lg bg-accent px-2 py-0.5 font-mono text-xs font-bold text-accent-foreground">-{item.savingsPercent}%</span>
      </div>
      <div className="mt-3.5 flex items-end justify-between gap-3">
        <div>
          <span className="block text-[11px] font-semibold text-zinc-500 dark:text-white/45">Desde</span>
          <span className="block font-mono text-xl font-bold tabular-nums">{formatPrice(item.minPrice)}</span>
        </div>
        <span className="text-right text-xs font-semibold text-zinc-600 dark:text-white/55">
          Hasta {formatPrice(item.maxPrice)}<br />Ahorras {formatPrice(item.savings)}
        </span>
      </div>
      <div className="mt-3.5 flex flex-wrap gap-1.5">
        {item.stores.map((store) => (
          <span className="rounded-md border border-black/8 bg-white px-2 py-0.5 font-mono text-[11px] text-zinc-700 dark:border-white/10 dark:bg-[#0c0c10] dark:text-white/60" key={store.slug}>
            {store.name}: {formatPrice(store.price)}
          </span>
        ))}
      </div>
    </Link>
  );
}

function NewComparisonCard({ item }: { item: NewComparisonOpportunity }) {
  return (
    <Link href={item.productHref} className="rounded-xl border border-black/8 bg-[#f6f6f3] p-4 transition-colors hover:border-accent dark:border-white/8 dark:bg-[#14141a] dark:hover:border-accent">
      <p className="line-clamp-2 font-display text-sm font-bold">{item.productName}</p>
      <p className="mt-2 text-xs text-zinc-500 dark:text-white/45">{item.storeCount} tiendas · {formatCategoryDisplayName(item.category)}</p>
      <p className="mt-3.5 font-mono text-[11px] text-zinc-400 dark:text-white/35">Actualizado {formatDateTime(item.updatedAt)}</p>
    </Link>
  );
}
