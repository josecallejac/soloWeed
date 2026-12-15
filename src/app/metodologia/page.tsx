import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { mailtoUrl } from "@/lib/contact";
import { SITE_NAME, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Metodología y confianza",
  description: "Cómo recopila, compara y actualiza SoloWeed los precios y la disponibilidad del catálogo.",
  alternates: { canonical: "/metodologia" },
  openGraph: {
    siteName: SITE_NAME,
    locale: "es_CL",
    type: "website",
    title: `Metodología y confianza | ${SITE_NAME}`,
    description: "Cómo recopila, compara y actualiza SoloWeed los precios y la disponibilidad del catálogo.",
    url: `${SITE_URL}/metodologia`,
    images: [
      {
        url: "/og-default.png",
        width: 1200,
        height: 630,
        alt: `Metodología y confianza | ${SITE_NAME}`,
        type: "image/png",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `Metodología y confianza | ${SITE_NAME}`,
    description: "Cómo recopila, compara y actualiza SoloWeed los precios y la disponibilidad del catálogo.",
    images: [{ url: "/og-default.png", alt: `Metodología y confianza | ${SITE_NAME}` }],
  },
};

export default function MethodologyPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-[#f6f6f3] text-[#09090b] dark:bg-[#050507] dark:text-[#fafafa]">
      <SiteHeader subtitle="Metodología" />
      <main id="main-content" className="mx-auto w-full max-w-4xl px-5 py-10 sm:px-8 lg:py-14">
        <p className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-accent-text">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
          Transparencia
        </p>
        <h1 className="mt-2 font-display text-3xl font-extrabold tracking-[-0.035em] sm:text-5xl">Cómo funciona SoloWeed</h1>
        <p className="mt-4 max-w-2xl text-sm leading-6 text-zinc-600 sm:text-base dark:text-white/60">
          Somos un comparador independiente. No vendemos productos, no procesamos pagos y cada compra termina en la tienda externa que mantiene la oferta.
        </p>

        <div className="mt-9 space-y-4">
          <MethodologyCard title="De dónde salen los datos" text="Revisamos las páginas públicas de growshops participantes y guardamos el precio, stock, tienda y fecha de observación. La disponibilidad puede cambiar entre una revisión y otra." />
          <MethodologyCard title="Cómo agrupamos productos" text="Las comparaciones públicas usan productos curados con identidad de marca, modelo y variante. Las asociaciones protegidas de varias tiendas no se reevalúan automáticamente; priorizamos precisión sobre cantidad." />
          <MethodologyCard title="Qué significa “verificado”" text="Cada tarjeta muestra cuándo vimos por última vez esa oferta. Una señal fresca indica que la observación está dentro de la ventana operativa del catálogo; no es una garantía de inventario en tiempo real." />
          <MethodologyCard title="Cómo interpretar el ahorro" text="El ahorro compara precios publicados en las tiendas y no incluye despacho, promociones personalizadas, medios de pago ni costos de envío. Confirma siempre las condiciones en la tienda original." />
          <MethodologyCard
            title="Cómo corregir un dato"
            text="Si ves un precio, stock, imagen o agrupación incorrecta, envíanos el enlace y una breve explicación. Revisamos las correcciones antes de actualizar el catálogo."
            action={
              <a
                className="mt-4 inline-flex rounded-xl border border-black/15 bg-[#f6f6f3] px-4 py-2 text-xs font-semibold text-[#09090b] transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground dark:border-white/15 dark:bg-[#14141a] dark:text-white/80 dark:hover:border-accent dark:hover:bg-accent dark:hover:text-accent-foreground"
                href={mailtoUrl("Corrección de catálogo SoloWeed")}
              >
                Reportar un dato
              </a>
            }
          />
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link className="rounded-xl bg-accent px-5 py-3 text-xs font-bold text-accent-foreground transition-colors hover:bg-accent-hover" href="/">Ver catálogo</Link>
          <Link className="rounded-xl border border-black/15 bg-white px-5 py-3 text-xs font-semibold text-zinc-800 transition-colors hover:border-accent dark:border-white/15 dark:bg-[#0c0c10] dark:text-white/80" href="/oportunidades">Ir al radar</Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

function MethodologyCard({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <article className="rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#0c0c10]">
      <h2 className="font-display text-xl font-bold tracking-tight">{title}</h2>
      <p className="mt-2.5 text-sm leading-6 text-zinc-600 dark:text-white/60">{text}</p>
      {action}
    </article>
  );
}
