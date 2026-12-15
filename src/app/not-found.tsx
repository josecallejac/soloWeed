import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[#f6f6f3] text-[#09090b] dark:bg-[#050507] dark:text-[#fafafa]">
      <SiteHeader subtitle="Comparador" />
      <main id="main-content" className="grid flex-1 place-items-center px-5 py-16">
        <section className="w-full max-w-xl rounded-2xl border border-black/10 bg-white p-8 text-center dark:border-white/10 dark:bg-[#0c0c10] sm:p-10">
          <p className="font-mono text-xs font-semibold text-accent-text">Error 404</p>
          <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-[#09090b] dark:text-white sm:text-4xl">
            No encontramos esta página
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-zinc-600 dark:text-white/60">
            El producto, categoría o enlace que buscas cambió de dirección o ya no está disponible en el catálogo actual.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link
              className="rounded-xl bg-accent px-5 py-3 text-xs font-bold text-accent-foreground transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              href="/"
            >
              Volver al catálogo
            </Link>
            <Link
              className="rounded-xl border border-black/15 bg-[#f6f6f3] px-5 py-3 text-xs font-semibold text-zinc-800 transition-colors hover:border-accent dark:border-white/15 dark:bg-[#14141a] dark:text-white/80"
              href="/oportunidades"
            >
              Ver radar de oportunidades
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
