import type { Metadata } from "next";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { PriceAlertsWorkspace } from "./price-alerts-workspace";

export const metadata: Metadata = {
  title: "Alertas de precio",
  description: "Recibe una notificación cuando el catálogo detecte que tu precio objetivo fue alcanzado.",
  alternates: { canonical: "/alertas" },
  robots: { index: false, follow: true },
};

export default function PriceAlertsPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-[#f6f6f3] text-[#09090b] dark:bg-[#050507] dark:text-[#fafafa]">
      <SiteHeader subtitle="Alertas de precio" />
      <main id="main-content" className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8 lg:px-10 lg:py-14">
        <div className="mb-8 max-w-3xl">
          <p className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-accent-text">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
            Seguimiento local + push
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-[-0.035em] sm:text-5xl">Alertas de precio</h1>
          <p className="mt-4 text-sm leading-6 text-zinc-600 sm:text-base dark:text-white/60">Define un precio objetivo desde cualquier ficha. Tus alertas quedan guardadas en este navegador y puedes activar un aviso push cuando el catálogo confirme el cruce.</p>
        </div>
        <PriceAlertsWorkspace />
      </main>
      <SiteFooter />
    </div>
  );
}
