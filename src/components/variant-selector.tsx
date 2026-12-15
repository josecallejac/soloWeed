"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";

type VariantSelectorProps = {
  variants: string[];
  selectedVariant: string;
};

export function VariantSelector({ variants, selectedVariant }: VariantSelectorProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const selectVariant = useCallback(
    (newVariant: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (newVariant) {
        params.set("v", newVariant);
      } else {
        params.delete("v");
      }

      router.push(`?${params.toString()}`, { scroll: false });
    },
    [router, searchParams],
  );

  const onChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      selectVariant(e.target.value);
    },
    [selectVariant],
  );

  if (variants.length <= 1) return null;

  return (
    <div className="mt-6">
      {variants.length <= 4 ? (
        <>
          <p className="mb-2.5 text-xs font-semibold text-zinc-600 dark:text-white/60" id="variant-selector-label">
            Filtra por variante
          </p>
          <div aria-labelledby="variant-selector-label" className="flex flex-wrap gap-2" role="group">
            <button
              aria-pressed={selectedVariant === ""}
              type="button"
              onClick={() => selectVariant("")}
              className={`rounded-xl border px-4 py-2 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                selectedVariant === ""
                  ? "border-accent bg-accent text-accent-foreground"
                  : "border-black/10 bg-white text-zinc-800 hover:border-accent dark:border-white/15 dark:bg-[#14141a] dark:text-white/80 dark:hover:border-accent"
              }`}
            >
              Todas
            </button>
            {variants.map((v) => {
              const isSelected = v === selectedVariant;
              return (
                <button
                  aria-pressed={isSelected}
                  key={v}
                  type="button"
                  onClick={() => selectVariant(v)}
                  className={`rounded-xl border px-4 py-2 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    isSelected
                      ? "border-accent bg-accent text-accent-foreground"
                      : "border-black/10 bg-white text-zinc-800 hover:border-accent dark:border-white/15 dark:bg-[#14141a] dark:text-white/80 dark:hover:border-accent"
                  }`}
                >
                  {v}
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <label htmlFor="variant-selector" className="mb-2.5 block text-xs font-semibold text-zinc-600 dark:text-white/60">
            Filtra por variante
          </label>
          <div className="relative max-w-sm">
            <select
              id="variant-selector"
              value={selectedVariant}
              onChange={onChange}
              className="w-full cursor-pointer appearance-none rounded-xl border border-black/15 bg-white px-4 py-3 pr-10 text-sm font-semibold text-[#09090b] outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/40 dark:border-white/15 dark:bg-[#14141a] dark:text-white"
            >
              <option value="" className="bg-white text-[#09090b] dark:bg-[#14141a] dark:text-white">
                Todas las variantes
              </option>
              {variants.map((variant) => (
                <option key={variant} value={variant} className="bg-white text-[#09090b] dark:bg-[#14141a] dark:text-white">
                  {variant}
                </option>
              ))}
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-4 text-zinc-700 dark:text-white">
              <svg aria-hidden="true" className="size-4 fill-current" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20">
                <path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z" />
              </svg>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
