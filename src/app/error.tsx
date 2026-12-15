"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("SoloWeed route error boundary:", error.digest ?? error.message);
  }, [error]);

  return (
    <main id="main-content" className="grid min-h-[75vh] place-items-center bg-[#f6f6f3] px-5 py-16 dark:bg-[#050507]">
      <section className="w-full max-w-xl rounded-2xl border border-black/10 bg-white p-8 text-center dark:border-white/10 dark:bg-[#0c0c10] sm:p-10" role="alert">
        <p className="font-mono text-xs font-semibold text-accent-text">Interrupción temporal</p>
        <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-[#09090b] dark:text-white">No pudimos cargar esta vista</h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-zinc-600 dark:text-white/55">Tus datos guardados en este navegador siguen intactos. Puedes reintentar ahora o volver al catálogo.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <button className="rounded-xl bg-accent px-5 py-3 text-xs font-bold text-accent-foreground transition-colors hover:bg-accent-hover" onClick={reset} type="button">Reintentar</button>
          <Link className="rounded-xl border border-black/15 bg-[#f6f6f3] px-5 py-3 text-xs font-semibold text-zinc-800 transition-colors hover:border-accent dark:border-white/15 dark:bg-[#14141a] dark:text-white/80" href="/">Volver al inicio</Link>
        </div>
      </section>
    </main>
  );
}
