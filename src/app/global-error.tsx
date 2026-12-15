"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("SoloWeed global error boundary:", error.digest ?? error.message);
  }, [error]);

  return (
    <html lang="es-CL" className="dark">
      <body className="grid min-h-screen place-items-center bg-[#050507] px-5 py-16 font-sans text-[#fafafa] antialiased">
        <main className="w-full max-w-xl rounded-2xl border border-white/10 bg-[#0c0c10] p-8 text-center sm:p-10" role="alert">
          <p className="font-mono text-xs font-semibold text-[#86B874]">Error inesperado</p>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-white">
            Ocurrió un problema al cargar SoloWeed
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-white/60">
            Tus listas y alertas guardadas en este navegador siguen intactas. Intenta recargar esta vista.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <button
              className="rounded-xl bg-[#74A662] px-5 py-3 text-xs font-bold text-[#050507] transition-colors hover:bg-[#86B874]"
              onClick={reset}
              type="button"
            >
              Reintentar
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              className="rounded-xl border border-white/15 bg-[#14141a] px-5 py-3 text-xs font-semibold text-white/80 transition-colors hover:border-[#74A662]"
              href="/"
            >
              Ir al inicio
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
