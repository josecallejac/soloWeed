export default function CatalogLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Cargando catálogo"
      className="min-h-screen bg-[#f6f6f3] px-5 py-10 dark:bg-[#050507] sm:px-8 lg:px-10"
      role="status"
    >
      <span className="sr-only">Cargando comparador de precios…</span>
      <div className="mx-auto w-full max-w-7xl animate-pulse space-y-8">
        <div className="h-14 rounded-2xl bg-black/5 dark:bg-white/5" />
        <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="space-y-4">
            <div className="h-14 w-3/4 rounded-2xl bg-black/8 dark:bg-white/8" />
            <div className="h-12 w-full rounded-2xl bg-black/5 dark:bg-white/5" />
          </div>
          <div className="h-44 rounded-2xl bg-black/5 dark:bg-white/5" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div className="h-72 rounded-2xl bg-black/5 dark:bg-white/5" key={index} />
          ))}
        </div>
      </div>
    </div>
  );
}
