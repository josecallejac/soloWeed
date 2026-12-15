import type { Metadata } from "next";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { FavoriteList } from "./favorite-list";

export const metadata: Metadata = {
  title: "Mi lista",
  description: "Tus productos guardados en SoloWeed, almacenados localmente en este navegador.",
  alternates: { canonical: "/lista" },
  robots: { index: false, follow: true },
};

export default function FavoriteListPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-[#f6f6f3] text-[#09090b] dark:bg-[#050507] dark:text-[#fafafa]">
      <SiteHeader subtitle="Mi lista" />
      <main id="main-content" className="mx-auto w-full max-w-7xl px-5 py-10 sm:px-8 lg:px-10 lg:py-14">
        <div className="mb-8 max-w-2xl">
          <p className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-accent-text">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
            Sin cuenta
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-[-0.035em] sm:text-5xl">Mi lista</h1>
          <p className="mt-4 text-sm leading-6 text-zinc-600 sm:text-base dark:text-white/60">Guarda comparaciones para revisarlas después. La lista vive en este navegador y SoloWeed no almacena tus preferencias.</p>
        </div>
        <FavoriteList />
      </main>
      <SiteFooter />
    </div>
  );
}
