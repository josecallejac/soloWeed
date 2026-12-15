"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type FiltersPanelProps = {
  activeCount: number;
  children?: React.ReactNode;
};

// En desktop (lg+) los filtros se ven como barra lateral normal; en móvil hay
// un único disparador activo según el scroll (inline en y=0, flotante al bajar)
// que abre un bottom sheet accesible (Escape + gestión de foco).
export function FiltersPanel({ activeCount, children }: FiltersPanelProps) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);

  const openDrawer = useCallback((trigger: HTMLButtonElement) => {
    lastTriggerRef.current = trigger;
    setOpen(true);
  }, []);

  const closeDrawer = useCallback(() => {
    setOpen(false);
    window.requestAnimationFrame(() => {
      lastTriggerRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      setScrolled(y > 120);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeDrawer();
        return;
      }
      if (event.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, closeDrawer]);

  return (
    <>
      {/* Desktop */}
      <div className="hidden space-y-5 lg:block">{children}</div>

      {/* Móvil: disparador inline accesible desde y=0 (reserva altura al cambiar a flotante) */}
      <div className="min-h-11 lg:hidden">
        {!scrolled ? (
          <button
            aria-expanded={open}
            aria-haspopup="dialog"
            className="inline-flex items-center gap-2 rounded-xl border border-black/12 bg-white px-4 py-2.5 text-sm font-bold text-[#09090b] transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:border-white/15 dark:bg-[#0c0c10] dark:text-white dark:hover:border-accent"
            onClick={(event) => openDrawer(event.currentTarget)}
            type="button"
          >
            <svg aria-hidden="true" className="size-4" fill="none" viewBox="0 0 24 24">
              <path d="M4 6h16M7 12h10M10 18h4" stroke="currentColor" strokeLinecap="round" strokeWidth="1.9" />
            </svg>
            Filtros
            {activeCount > 0 ? (
              <span className="grid size-5 place-items-center rounded-full bg-accent font-mono text-[11px] font-bold text-accent-foreground">
                {activeCount}
              </span>
            ) : null}
          </button>
        ) : null}
      </div>

      {/* Móvil: botón flotante único al hacer scroll */}
      {scrolled ? (
        <button
          aria-expanded={open}
          aria-haspopup="dialog"
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full bg-accent px-5 py-3 text-sm font-bold text-accent-foreground shadow-[0_14px_30px_-8px_rgba(0,0,0,0.45)] transition-transform duration-200 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:bottom-5 lg:hidden"
          onClick={(event) => openDrawer(event.currentTarget)}
          type="button"
        >
          Filtros
          {activeCount > 0 ? (
            <span className="grid size-5 place-items-center rounded-full bg-accent-foreground/15 font-mono text-[11px] font-bold text-accent-foreground">
              {activeCount}
            </span>
          ) : null}
        </button>
      ) : null}

      {/* Móvil: bottom sheet */}
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden" ref={dialogRef} role="dialog" aria-modal="true" aria-label="Filtros">
          <button
            aria-label="Cerrar filtros"
            className="absolute inset-0 bg-black/75 backdrop-blur-sm transition-opacity"
            onClick={closeDrawer}
            type="button"
          />
          <div className="absolute inset-x-0 bottom-0 flex max-h-[85vh] flex-col rounded-t-3xl border-t border-black/10 bg-[#f6f6f3] shadow-[0_-20px_50px_rgba(0,0,0,0.45)] dark:border-white/10 dark:bg-[#09090d]">
            <div className="flex items-center justify-between px-5 pb-2 pt-3.5">
              <span className="mx-auto h-1.5 w-12 rounded-full bg-black/15 dark:bg-white/20" aria-hidden="true" />
            </div>
            <div className="flex items-center justify-between px-5 pb-3">
              <h2 className="font-display text-lg font-bold tracking-tight text-[#09090b] dark:text-white">Filtros</h2>
              <button
                aria-label="Cerrar"
                className="grid size-9 place-items-center rounded-xl border border-black/10 bg-white text-zinc-700 transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:border-white/10 dark:bg-[#14141a] dark:text-white/80"
                onClick={closeDrawer}
                ref={closeButtonRef}
                type="button"
              >
                <svg aria-hidden="true" className="size-4" fill="none" viewBox="0 0 16 16">
                  <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
                </svg>
              </button>
            </div>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-5">{children}</div>
            <div className="border-t border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#0c0c10]">
              <button
                className="w-full rounded-xl bg-accent px-6 py-3 text-sm font-bold text-accent-foreground transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                onClick={closeDrawer}
                type="button"
              >
                Ver resultados
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
