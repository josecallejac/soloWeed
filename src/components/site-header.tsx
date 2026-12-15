import Link from "next/link";
import { ThemeToggle } from "./theme-toggle";

type SiteHeaderProps = {
  subtitle: string;
  trailing?: React.ReactNode;
};

export function SiteHeader({ subtitle, trailing }: SiteHeaderProps) {
  return (
    <header className="sticky top-0 z-50 w-full border-b border-black/10 dark:border-white/10 bg-[#f6f6f3]/90 dark:bg-[#050507]/80 backdrop-blur-md transition-colors duration-300">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link className="group flex items-center gap-3 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent" href="/">
          <span className="relative grid size-9 place-items-center rounded-xl bg-accent font-display text-sm font-extrabold tracking-tight text-accent-foreground transition-transform duration-300 ease-out group-hover:scale-105">
            SW
          </span>
          <span className="leading-none">
            <span className="flex items-center gap-1.5 text-lg font-extrabold tracking-tight text-[#09090b] dark:text-white font-display">
              SoloWeed
              <span aria-hidden="true" className="inline-block size-1.5 rounded-full bg-accent" />
            </span>
            <span className="mt-0.5 block text-[11px] font-medium tracking-wide text-zinc-600 dark:text-white/55">
              {subtitle}
            </span>
          </span>
        </Link>

        <div className="flex items-center gap-1.5 sm:gap-2.5">
          <nav aria-label="Navegación principal" className="mr-1 hidden items-center gap-1 sm:flex">
            <Link
              className="rounded-lg px-3 py-2 text-xs font-semibold text-zinc-700 transition-colors hover:bg-black/5 hover:text-[#09090b] dark:text-white/70 dark:hover:bg-white/5 dark:hover:text-accent-text"
              href="/oportunidades"
            >
              Radar
            </Link>
            <Link
              className="rounded-lg px-3 py-2 text-xs font-semibold text-zinc-700 transition-colors hover:bg-black/5 hover:text-[#09090b] dark:text-white/70 dark:hover:bg-white/5 dark:hover:text-accent-text"
              href="/lista"
            >
              Mi lista
            </Link>
            <Link
              className="rounded-lg px-3 py-2 text-xs font-semibold text-zinc-700 transition-colors hover:bg-black/5 hover:text-[#09090b] dark:text-white/70 dark:hover:bg-white/5 dark:hover:text-accent-text"
              href="/canasta"
            >
              Canasta
            </Link>
            <Link
              className="rounded-lg px-3 py-2 text-xs font-semibold text-zinc-700 transition-colors hover:bg-black/5 hover:text-[#09090b] dark:text-white/70 dark:hover:bg-white/5 dark:hover:text-accent-text"
              href="/alertas"
            >
              Alertas
            </Link>
          </nav>

          {trailing ?? (
            <span
              className="rounded-lg border border-black/10 bg-[#ecece7] px-2.5 py-1 font-mono text-[11px] font-bold tracking-wider text-zinc-700 dark:border-white/15 dark:bg-[#14141a] dark:text-white/75"
              title="Sitio informativo para mayores de 18 años"
            >
              +18
            </span>
          )}
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

export function BackLink() {
  return (
    <Link
      className="inline-flex items-center gap-1.5 rounded-xl border border-black/15 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground dark:border-white/15 dark:bg-[#14141a] dark:text-white/85 dark:hover:border-accent dark:hover:bg-accent dark:hover:text-accent-foreground"
      href="/"
    >
      <span aria-hidden="true">←</span>
      Volver
    </Link>
  );
}
