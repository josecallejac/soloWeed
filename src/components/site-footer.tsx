import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-black/10 dark:border-white/10 bg-[#ecece7] dark:bg-[#08080b] px-5 py-12 transition-colors duration-300">
      <div className="mx-auto flex max-w-7xl flex-col gap-8 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-md space-y-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-lg bg-accent font-display text-xs font-extrabold text-accent-foreground">
              SW
            </span>
            <span className="font-display text-base font-extrabold tracking-tight text-[#09090b] dark:text-white">
              SoloWeed
            </span>
            <span className="rounded-md border border-black/10 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-600 dark:border-white/10 dark:bg-[#14141a] dark:text-white/60">
              Parafernalia · Chile
            </span>
          </div>
          <p className="text-xs leading-5 text-zinc-600 dark:text-white/55">
            SoloWeed no vende productos. Comparamos precios y disponibilidad referencial de bongs, vaporizadores, papelillos y accesorios en growshops chilenos para mayores de 18 años.
          </p>
        </div>

        <div className="flex flex-col gap-4 sm:items-end">
          <nav aria-label="Enlaces del sitio" className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-zinc-700 dark:text-white/65">
            <Link className="transition-colors hover:text-[#09090b] dark:hover:text-accent-text" href="/oportunidades">Radar</Link>
            <Link className="transition-colors hover:text-[#09090b] dark:hover:text-accent-text" href="/lista">Mi lista</Link>
            <Link className="transition-colors hover:text-[#09090b] dark:hover:text-accent-text" href="/canasta">Canasta</Link>
            <Link className="transition-colors hover:text-[#09090b] dark:hover:text-accent-text" href="/alertas">Alertas</Link>
            <Link className="transition-colors hover:text-[#09090b] dark:hover:text-accent-text" href="/metodologia">Metodología</Link>
          </nav>
          <p className="font-mono text-[11px] text-zinc-500 dark:text-white/35">
            Comparador independiente · Precios referenciales en CLP
          </p>
        </div>
      </div>
    </footer>
  );
}
