type EmptyStateProps = {
  variant?: "catalog" | "product";
  dbReady?: boolean;
};

export function EmptyState({ variant, dbReady }: EmptyStateProps) {
  if (variant === "catalog") {
    return (
      <div className="rounded-2xl border border-dashed border-black/15 bg-white p-12 text-center text-[#09090b] transition-colors dark:border-white/15 dark:bg-[#0c0c10] dark:text-white">
        <h3 className="font-display text-2xl font-extrabold tracking-tight">Aún no hay ofertas para mostrar</h3>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-zinc-600 dark:text-white/55">
          {dbReady
            ? "No encontramos productos para estos filtros. Prueba quitando algún filtro o vuelve más tarde para revisar nuevas comparaciones."
            : "Estamos preparando el catálogo. Vuelve pronto para revisar las primeras ofertas disponibles."}
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-dashed border-black/15 bg-white p-12 text-center text-[#09090b] transition-colors dark:border-white/15 dark:bg-[#0c0c10] dark:text-white">
      <h3 className="font-display text-2xl font-extrabold tracking-tight">Aún no hay ofertas asociadas</h3>
      <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-zinc-600 dark:text-white/55">
        Este producto curado todavía no tiene ofertas vigentes asociadas. Vuelve más tarde para revisar disponibilidad.
      </p>
    </div>
  );
}
