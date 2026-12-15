type SummaryCardProps = {
  label: string;
  value: string;
  variant?: "dark" | "light";
};

export function SummaryCard({ label, value, variant = "dark" }: SummaryCardProps) {
  if (variant === "light") {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-black/8 bg-[#f6f6f3] px-4 py-3 transition-colors dark:border-white/8 dark:bg-[#14141a]">
        <dt className="min-w-0 text-xs font-semibold text-zinc-500 dark:text-white/55">{label}</dt>
        <dd className="shrink-0 whitespace-nowrap text-right font-mono text-xs font-bold tabular-nums text-[#09090b] dark:text-white">{value}</dd>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-black/10 bg-white p-4 transition-colors dark:border-white/10 dark:bg-[#0c0c10]">
      <span className="block text-xs font-semibold text-zinc-500 dark:text-white/55">{label}</span>
      <span className="mt-1.5 block font-display text-xl font-extrabold tracking-tight text-[#09090b] sm:text-2xl dark:text-white">{value}</span>
    </div>
  );
}
