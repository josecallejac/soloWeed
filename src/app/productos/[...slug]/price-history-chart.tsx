"use client";

import { useTheme } from "next-themes";
import { useEffect, useMemo, useState } from "react";
import { formatPrice } from "@/lib/format";
import {
  buildPriceHistoryChartData,
  type HistoryWindowDays,
  type StoreHistoryInput,
} from "@/lib/price-history";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

export type { StoreHistoryInput } from "@/lib/price-history";

type PriceHistoryChartProps = {
  onlyOnFullCoverage?: boolean;
  stores: StoreHistoryInput[];
  totalStores: number;
  freshnessHours?: number;
};

const DARK_COLORS = ["#74A662", "#10B981", "#06B6D4", "#F43F5E", "#F59E0B", "#A855F7"];
const LIGHT_COLORS = ["#3D6A33", "#059669", "#0284C7", "#E11D48", "#D97706", "#7C3AED"];

type TooltipPayloadEntry = {
  color?: string;
  name?: string;
  value?: number | null;
};

type CustomTooltipProps = {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: number;
  hiddenStores?: Record<string, boolean>;
};

function fmtDate(t: number) {
  return new Date(t).toLocaleDateString("es-CL", { day: "numeric", month: "short" });
}

const CustomTooltip = ({ active, payload, label, hiddenStores }: CustomTooltipProps) => {
  if (active && payload && payload.length && typeof label === "number") {
    const visiblePayload = payload.filter(
      (entry): entry is TooltipPayloadEntry & { name: string; value: number } =>
        typeof entry.name === "string" && !hiddenStores?.[entry.name] && typeof entry.value === "number",
    );
    if (visiblePayload.length === 0) return null;

    return (
      <div className="rounded-xl border border-black/12 bg-white p-3.5 font-mono shadow-xl dark:border-white/15 dark:bg-[#0c0c10]">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-white/55">
          {fmtDate(label)}
        </p>
        <div className="space-y-1.5">
          {visiblePayload.map((entry, index) => (
            <div className="flex items-center justify-between gap-6 text-xs font-semibold" key={`${entry.name}-${index}`}>
              <div className="flex items-center gap-2">
                <span className="size-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
                <span className="text-zinc-800 dark:text-zinc-200">{entry.name}</span>
              </div>
              <span className="font-bold tabular-nums text-[#09090b] dark:text-accent-text">{formatPrice(entry.value)}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }
  return null;
};

export function PriceHistoryChart({ onlyOnFullCoverage, stores, totalStores, freshnessHours }: PriceHistoryChartProps) {
  const { resolvedTheme, systemTheme, theme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [now] = useState(() => Date.now());
  const [windowDays, setWindowDays] = useState<HistoryWindowDays>(90);
  const [hiddenStores, setHiddenStores] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const timer = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(timer);
  }, []);

  const currentTheme = resolvedTheme ?? (theme === "system" ? systemTheme : theme);
  const isDark = currentTheme ? currentTheme === "dark" : true;
  const palette = isDark ? DARK_COLORS : LIGHT_COLORS;

  const toggleStore = (storeName: string) => {
    setHiddenStores((prev) => ({
      ...prev,
      [storeName]: !prev[storeName],
    }));
  };

  const { chartData, hasSufficientData, activeStores } = useMemo(() => {
    return buildPriceHistoryChartData({
      stores,
      windowDays,
      now,
      freshnessHours,
      onlyOnFullCoverage,
      totalStores,
    });
  }, [stores, windowDays, now, freshnessHours, onlyOnFullCoverage, totalStores]);

  const windowStart = now - windowDays * 24 * 60 * 60 * 1000;

  if (onlyOnFullCoverage && totalStores < 2) return null;
  if (!mounted) {
    return (
      <div
        role="region"
        aria-label="Historial de precios"
        aria-busy="true"
        className="rounded-2xl border border-black/10 bg-white p-5 sm:p-7 dark:border-white/10 dark:bg-[#0c0c10]"
      >
        <div className="mb-6 h-12 w-56 animate-pulse rounded-xl bg-black/5 dark:bg-white/5" />
        <div className="h-[320px] w-full animate-pulse rounded-xl bg-black/5 dark:bg-white/5" />
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label="Historial de precios"
      className="rounded-2xl border border-black/10 bg-white p-5 transition-colors sm:p-7 dark:border-white/10 dark:bg-[#0c0c10]"
    >
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="font-mono text-xs font-semibold text-accent-text">
            Tendencia en el tiempo
          </p>
          <h3 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[#09090b] dark:text-white">
            Evolución de precios
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Time Window Buttons (30d / 90d) */}
          <div
            className="inline-flex items-center gap-1 rounded-xl border border-black/10 bg-[#f6f6f3] p-1 dark:border-white/10 dark:bg-[#14141a]"
            role="group"
            aria-label="Ventana de tiempo para el historial de precios"
          >
            <button
              type="button"
              onClick={() => setWindowDays(30)}
              aria-pressed={windowDays === 30}
              className={`rounded-lg px-3 py-1.5 font-mono text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                windowDays === 30
                  ? "bg-accent text-accent-foreground"
                  : "text-zinc-600 hover:text-[#09090b] dark:text-white/60 dark:hover:text-white"
              }`}
            >
              30 días
            </button>
            <button
              type="button"
              onClick={() => setWindowDays(90)}
              aria-pressed={windowDays === 90}
              className={`rounded-lg px-3 py-1.5 font-mono text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                windowDays === 90
                  ? "bg-accent text-accent-foreground"
                  : "text-zinc-600 hover:text-[#09090b] dark:text-white/60 dark:hover:text-white"
              }`}
            >
              90 días
            </button>
          </div>

          <div className="inline-flex items-center gap-2 rounded-lg border border-black/10 bg-[#f6f6f3] px-3 py-1.5 font-mono text-xs font-semibold text-zinc-600 dark:border-white/10 dark:bg-[#14141a] dark:text-white/65">
            <span className="size-2 rounded-full bg-accent" />
            Seguimiento diario
          </div>
        </div>
      </div>

      {hasSufficientData ? (
        <>
          <div className="h-[320px] w-full">
            <ResponsiveContainer height="100%" width="100%">
              <LineChart data={chartData} margin={{ bottom: 0, left: 10, right: 28, top: 10 }}>
                <CartesianGrid stroke={isDark ? "rgba(255,255,255,0.08)" : "rgba(9,9,11,0.08)"} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  axisLine={false}
                  dataKey="time"
                  domain={[windowStart, now]}
                  minTickGap={30}
                  scale="time"
                  stroke={isDark ? "rgba(255,255,255,0.3)" : "rgba(9,9,11,0.3)"}
                  tick={{ fill: isDark ? "rgba(255,255,255,0.5)" : "rgba(9,9,11,0.55)", fontFamily: "monospace", fontSize: 11 }}
                  tickFormatter={fmtDate}
                  tickLine={false}
                  type="number"
                />
                <YAxis
                  axisLine={false}
                  domain={["auto", "auto"]}
                  stroke={isDark ? "rgba(255,255,255,0.3)" : "rgba(9,9,11,0.3)"}
                  tick={{ fill: isDark ? "rgba(255,255,255,0.5)" : "rgba(9,9,11,0.55)", fontFamily: "monospace", fontSize: 11 }}
                  tickFormatter={formatPrice}
                  tickLine={false}
                  width={85}
                />
                <Tooltip content={<CustomTooltip hiddenStores={hiddenStores} />} />
                {activeStores.map((line, i) => {
                  const isHidden = !!hiddenStores[line.storeName];
                  return (
                    <Line
                      activeDot={{ fill: isDark ? "#86B874" : "#4A7C3F", r: 6, strokeWidth: 0 }}
                      connectNulls={false}
                      dataKey={line.storeName}
                      dot={{ fill: isDark ? "#0c0c10" : "#ffffff", r: 4, strokeWidth: 2 }}
                      hide={isHidden}
                      isAnimationActive={false}
                      key={line.storeName}
                      stroke={palette[i % palette.length]}
                      strokeWidth={2.5}
                      type="stepAfter"
                    />
                  );
                })}
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Interactive Legend & Store Visibility Toggles */}
          <div className="mt-6 flex flex-col justify-between gap-3 border-t border-black/8 pt-5 sm:flex-row sm:items-center dark:border-white/8">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-zinc-600 dark:text-white/50">
                Tiendas en gráfico:
              </span>
              <span className="hidden text-xs text-zinc-400 sm:inline dark:text-white/35">
                (pulsa para ocultar o mostrar)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
              {activeStores.map((store, i) => {
                const isHidden = !!hiddenStores[store.storeName];
                const color = palette[i % palette.length];

                return (
                  <button
                    className={`flex cursor-pointer select-none items-center gap-2 rounded-xl border px-3 py-1.5 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      isHidden
                        ? "border-black/8 bg-[#f6f6f3] text-zinc-400 line-through dark:border-white/8 dark:bg-[#14141a] dark:text-white/30"
                        : "border-black/12 bg-white text-[#09090b] hover:border-accent dark:border-white/15 dark:bg-[#14141a] dark:text-white dark:hover:border-accent"
                    }`}
                    key={store.storeName}
                    onClick={() => toggleStore(store.storeName)}
                    type="button"
                    aria-pressed={!isHidden}
                  >
                    <span
                      className={`size-2.5 rounded-full ${isHidden ? "opacity-30" : ""}`}
                      style={{ backgroundColor: color }}
                    />
                    <span>{store.storeName}</span>
                    <span className="text-[11px] text-zinc-500 dark:text-white/50">
                      {isHidden ? "Off" : formatPrice(store.currentPrice)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-black/15 bg-[#f6f6f3] px-4 py-12 text-center dark:border-white/12 dark:bg-[#14141a]">
          <p className="text-sm font-semibold text-zinc-700 dark:text-white/75">
            Datos insuficientes para mostrar la evolución de precios en esta ventana.
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-white/45">
            SoloWeed registra precios al detectar cambios en los growshops monitoreados.
          </p>
        </div>
      )}
    </div>
  );
}
