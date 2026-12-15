export default function InternalLoginLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Cargando ingreso interno"
      className="flex min-h-screen items-center justify-center bg-[#f6f6f3] px-5 py-10 dark:bg-[#050507]"
      role="status"
    >
      <span className="sr-only">Cargando ingreso interno…</span>
      <div className="h-80 w-full max-w-md animate-pulse rounded-2xl border border-black/10 bg-white dark:border-white/10 dark:bg-[#0c0c10]" />
    </div>
  );
}
