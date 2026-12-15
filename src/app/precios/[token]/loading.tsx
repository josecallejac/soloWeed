export default function PricingReportLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Cargando informe competitivo"
      className="min-h-screen bg-[#f4f1e8] px-5 py-8 text-[#17150f] sm:px-8 lg:px-10"
      role="status"
    >
      <span className="sr-only">Cargando diagnóstico competitivo…</span>
      <div className="mx-auto w-full max-w-7xl animate-pulse space-y-6">
        <div className="h-14 rounded-full bg-black/8" />
        <div className="h-64 rounded-[2rem] bg-[#17150f]/90" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <div className="h-28 rounded-[1.5rem] bg-black/8" key={index} />
          ))}
        </div>
      </div>
    </div>
  );
}
