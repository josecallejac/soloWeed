import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`animate-pulse ${className ?? ""}`} />
  );
}

export default function Loading() {
  return (
    <div className="min-h-screen overflow-x-clip bg-[#f6f6f3] text-[#09090b] dark:bg-[#050507] dark:text-[#fafafa] transition-colors duration-300">
      <SiteHeader subtitle="Panel interno" />

      <main aria-busy="true" id="main-content" role="status">
        <span className="sr-only">Cargando panel interno…</span>

        <section className="border-b border-black/10 bg-[#ecece7] dark:border-white/10 dark:bg-[#09090d]">
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-5 py-10 sm:px-8 lg:px-10">
            <div className="max-w-2xl space-y-4">
              <SkeletonBlock className="h-6 w-36 rounded-lg bg-black/8 dark:bg-white/10" />
              <SkeletonBlock className="h-12 w-full rounded-xl bg-black/8 dark:bg-white/10" />
              <SkeletonBlock className="h-14 w-full rounded-2xl bg-black/6 dark:bg-white/8" />
            </div>
          </div>
        </section>

        <section className="mx-auto grid w-full max-w-7xl gap-8 px-5 py-10 sm:px-8 lg:grid-cols-[276px_1fr] lg:px-10">
          <aside className="space-y-5">
            <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#0c0c10]">
              <SkeletonBlock className="mb-4 h-5 w-28 rounded bg-black/8 dark:bg-white/10" />
              <div className="space-y-2">
                {[0, 1, 2, 3, 4].map((i) => (
                  <SkeletonBlock key={i} className="h-10 rounded-xl bg-black/5 dark:bg-white/6" />
                ))}
              </div>
            </div>
          </aside>

          <section>
            <div className="mb-5">
              <SkeletonBlock className="mb-2 h-4 w-36 rounded bg-black/8 dark:bg-white/10" />
              <SkeletonBlock className="h-10 w-64 rounded-xl bg-black/8 dark:bg-white/10" />
            </div>

            <div className="grid gap-4 xl:grid-cols-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#0c0c10]">
                  <SkeletonBlock className="mb-4 h-44 rounded-xl bg-black/6 dark:bg-white/6" />
                  <SkeletonBlock className="mb-2 h-5 w-3/4 rounded bg-black/8 dark:bg-white/10" />
                  <SkeletonBlock className="h-10 w-full rounded-xl bg-black/6 dark:bg-white/6" />
                </div>
              ))}
            </div>
          </section>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
