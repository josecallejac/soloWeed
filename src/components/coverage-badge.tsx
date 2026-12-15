type CoverageBadgeProps = {
  storeCount: number;
  totalStores: number;
};

export function CoverageBadge({ storeCount, totalStores }: CoverageBadgeProps) {
  const pct = totalStores > 0 ? storeCount / totalStores : 0;
  const color =
    pct >= 1
      ? "bg-emerald-500/15 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 border border-emerald-500/30"
      : pct >= 0.75
        ? "bg-amber-500/15 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 border border-amber-500/30"
        : "bg-[#f6f6f3] text-zinc-700 dark:bg-[#14141a] dark:text-white/65 border border-black/10 dark:border-white/10";
  const dotColor =
    pct >= 1
      ? "bg-emerald-500"
      : pct >= 0.75
        ? "bg-amber-500"
        : "bg-zinc-400 dark:bg-white/40";

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums transition-colors ${color}`}>
      <span aria-hidden="true" className={`size-1.5 rounded-full ${dotColor}`} />
      {storeCount}/{totalStores}
    </span>
  );
}
