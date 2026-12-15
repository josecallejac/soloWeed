import { SiteHeader, BackLink } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`animate-pulse ${className ?? ""}`} />
  );
}

export default function Loading() {
  return (
    <div className="min-h-screen overflow-x-clip bg-[#f6f6f3] text-[#09090b] dark:bg-[#050507] dark:text-[#fafafa] transition-colors duration-300">
      <SiteHeader subtitle="Comparador" trailing={<BackLink />} />

      <main aria-busy="true" id="main-content" role="status">
        <span className="sr-only">Cargando detalle del producto…</span>

        <section className="border-b border-black/10 bg-[#ecece7] dark:border-white/10 dark:bg-[#09090d]">
          <div className="mx-auto w-full max-w-7xl px-5 py-8 sm:px-8 lg:px-10 lg:py-12">
            <div className="grid gap-8 lg:grid-cols-[0.88fr_1.12fr] lg:items-start lg:gap-10">
              <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#0c0c10]">
                <SkeletonBlock className="min-h-80 rounded-xl bg-black/6 dark:bg-white/6" />
              </div>

              <div>
                <div className="flex flex-wrap gap-2">
                  <SkeletonBlock className="h-7 w-24 rounded-lg bg-black/8 dark:bg-white/10" />
                  <SkeletonBlock className="h-7 w-28 rounded-lg bg-black/8 dark:bg-white/10" />
                </div>

                <SkeletonBlock className="mt-5 h-14 w-3/4 rounded-xl bg-black/8 dark:bg-white/10" />

                <SkeletonBlock className="mt-6 h-24 w-full rounded-2xl bg-black/6 dark:bg-white/8" />

                <div className="mt-7 grid gap-3.5 sm:grid-cols-3">
                  <SkeletonBlock className="h-20 w-full rounded-2xl bg-black/6 dark:bg-white/8" />
                  <SkeletonBlock className="h-20 w-full rounded-2xl bg-black/6 dark:bg-white/8" />
                  <SkeletonBlock className="h-20 w-full rounded-2xl bg-black/6 dark:bg-white/8" />
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto grid w-full max-w-7xl gap-8 px-5 py-10 sm:px-8 lg:grid-cols-[312px_1fr] lg:px-10">
          <aside className="space-y-5">
            <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#0c0c10]">
              <SkeletonBlock className="mb-4 h-5 w-44 rounded bg-black/8 dark:bg-white/10" />
              <div className="space-y-2.5">
                {[0, 1, 2, 3].map((i) => (
                  <SkeletonBlock key={i} className="h-14 rounded-xl bg-black/5 dark:bg-white/6" />
                ))}
              </div>
            </div>
          </aside>

          <section>
            <div className="mb-6">
              <SkeletonBlock className="mb-2 h-4 w-40 rounded bg-black/8 dark:bg-white/10" />
              <SkeletonBlock className="h-10 w-72 rounded-xl bg-black/8 dark:bg-white/10" />
            </div>

            <div className="grid gap-4 xl:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <SkeletonBlock key={i} className="min-h-56 rounded-2xl bg-black/6 dark:bg-white/6" />
              ))}
            </div>
          </section>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
