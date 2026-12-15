type ProductDataReportProps = {
  href: string;
};

export function ProductDataReport({ href }: ProductDataReportProps) {
  return (
    <details className="group mt-5 rounded-2xl border border-black/10 bg-white text-[#09090b] dark:border-white/10 dark:bg-[#0c0c10] dark:text-white">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition-colors hover:bg-[#f6f6f3] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent dark:hover:bg-[#14141a] [&::-webkit-details-marker]:hidden">
        <svg aria-hidden="true" className="size-4 shrink-0 text-zinc-500 dark:text-white/55" fill="none" viewBox="0 0 24 24">
          <path d="M7 9h10M7 13h6M5 3h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H9l-6 3V5a2 2 0 0 1 2-2Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" />
        </svg>
        <span className="flex-1">Reportar un dato</span>
        <svg aria-hidden="true" className="size-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" fill="none" viewBox="0 0 24 24">
          <path d="m6 9 6 6 6-6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
        </svg>
      </summary>
      <div className="border-t border-black/10 px-4 pb-4 pt-3 dark:border-white/10">
        <p className="text-sm leading-6 text-zinc-600 dark:text-white/65">¿El precio, stock, imagen o producto no coincide? Incluimos esta ficha y las ofertas mostradas para ayudarte a explicar el error.</p>
        <a className="mt-3 inline-flex min-h-11 items-center justify-center rounded-xl border border-black/15 bg-[#f6f6f3] px-4 py-2.5 text-sm font-semibold text-[#09090b] transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent dark:border-white/15 dark:bg-[#14141a] dark:text-white" href={href}>Abrir correo con estos datos</a>
        <p className="mt-2 text-xs leading-5 text-zinc-500 dark:text-white/50">Se abrirá tu aplicación de correo. Revisa el mensaje antes de enviarlo.</p>
      </div>
    </details>
  );
}
