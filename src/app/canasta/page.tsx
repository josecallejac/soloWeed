import type { Metadata } from "next";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { BasketWorkspace } from "./basket-workspace";

export const metadata: Metadata = {
  title: "Comparador de canasta",
  description: "Compara cuánto cuesta comprar varios productos en una sola tienda o dividir la compra entre growshops.",
  alternates: { canonical: "/canasta" },
  robots: { index: false, follow: true },
};

export default function BasketPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-[#f6f6f3] text-[#09090b] dark:bg-[#050507] dark:text-[#fafafa]">
      <SiteHeader subtitle="Comparador de canasta" />
      <main id="main-content" className="mx-auto w-full max-w-7xl px-5 py-10 sm:px-8 lg:px-10 lg:py-14">
        <div className="mb-8 max-w-3xl">
          <p className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-accent-text">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
            Decisión de compra
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-[-0.035em] sm:text-5xl">Comparador de canasta</h1>
          <p className="mt-4 text-sm leading-6 text-zinc-600 sm:text-base dark:text-white/60">Agrega productos comparables y revisa si conviene comprar todo en una tienda o repartirlo para conseguir el menor precio publicado.</p>
        </div>
        <BasketWorkspace />
      </main>
      <SiteFooter />
    </div>
  );
}
