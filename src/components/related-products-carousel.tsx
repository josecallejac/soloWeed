"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { formatCategoryDisplayName } from "@/lib/catalog-landing";
import { shouldOptimizeImage } from "@/lib/image";
import { formatPrice } from "@/lib/format";
import { productPath } from "@/lib/site";

export type RelatedProductItem = {
  brandKey: string;
  id: number;
  imageUrl: string | null;
  maxPrice: number;
  minPrice: number;
  modelSlug: string;
  name: string;
  storeCount: number;
};

type RelatedProductsCarouselProps = {
  category: string;
  products: RelatedProductItem[];
};

export function RelatedProductsCarousel({ category, products }: RelatedProductsCarouselProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [activeFilter, setActiveFilter] = useState<"all" | "high_coverage">("all");
  const [scrollProgress, setScrollProgress] = useState(0);

  const handleScroll = () => {
    if (!scrollRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
    const maxScroll = scrollWidth - clientWidth;
    if (maxScroll > 0) {
      setScrollProgress((scrollLeft / maxScroll) * 100);
    }
  };

  const scroll = (direction: "left" | "right") => {
    if (!scrollRef.current) return;
    const scrollAmount = 340;
    scrollRef.current.scrollBy({
      behavior: "smooth",
      left: direction === "left" ? -scrollAmount : scrollAmount,
    });
  };

  const filteredProducts = products.filter((p) => {
    if (activeFilter === "high_coverage") return p.storeCount >= 3;
    return true;
  });

  if (products.length === 0) return null;

  return (
    <section className="mx-auto mt-10 w-full max-w-7xl border-t border-black/10 px-5 pb-16 pt-12 sm:px-8 lg:px-10 dark:border-white/10">
      {/* Header with Title, Filter Tabs & Navigation Arrows */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-accent-text">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
            Misma categoría
          </p>
          <h2 className="mt-1 font-display text-2xl font-extrabold tracking-[-0.03em] text-[#09090b] sm:text-3xl dark:text-white">
            Otras comparaciones en {formatCategoryDisplayName(category)}
          </h2>
        </div>

        {/* Interactive Filter Pills + Carousel Navigation */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div aria-label="Filtrar productos relacionados" className="flex items-center gap-1 rounded-xl border border-black/10 bg-white p-1 text-xs dark:border-white/10 dark:bg-[#0c0c10]" role="group">
            <button
              aria-pressed={activeFilter === "all"}
              className={`rounded-lg px-3 py-1.5 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                activeFilter === "all"
                  ? "bg-[#09090b] text-white dark:bg-white dark:text-[#050507]"
                  : "text-zinc-600 hover:text-[#09090b] dark:text-white/60 dark:hover:text-white"
              }`}
              onClick={() => setActiveFilter("all")}
              type="button"
            >
              Todos ({products.length})
            </button>
            <button
              aria-pressed={activeFilter === "high_coverage"}
              className={`rounded-lg px-3 py-1.5 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                activeFilter === "high_coverage"
                  ? "bg-accent font-bold text-accent-foreground"
                  : "text-zinc-600 hover:text-[#09090b] dark:text-white/60 dark:hover:text-white"
              }`}
              onClick={() => setActiveFilter("high_coverage")}
              type="button"
            >
              +3 tiendas
            </button>
          </div>

          {/* Scroll Nav Buttons */}
          <div className="flex items-center gap-1.5">
            <button
              aria-label="Desplazar a la izquierda"
              className="grid size-10 place-items-center rounded-xl border border-black/10 bg-white text-zinc-700 transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground dark:border-white/10 dark:bg-[#0c0c10] dark:text-white"
              onClick={() => scroll("left")}
              type="button"
            >
              ←
            </button>
            <button
              aria-label="Desplazar a la derecha"
              className="grid size-10 place-items-center rounded-xl border border-black/10 bg-white text-zinc-700 transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground dark:border-white/10 dark:bg-[#0c0c10] dark:text-white"
              onClick={() => scroll("right")}
              type="button"
            >
              →
            </button>
          </div>
        </div>
      </div>

      {/* Live Scroll Progress Bar */}
      <div className="mb-6 h-1 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
        <div
          className="h-full rounded-full bg-accent transition-all duration-300"
          style={{ width: `${Math.min(100, 20 + scrollProgress * 0.8)}%` }}
        />
      </div>

      {/* Carousel Track */}
      {filteredProducts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-black/15 bg-white p-8 text-center text-sm text-zinc-600 dark:border-white/15 dark:bg-[#0c0c10] dark:text-white/55">
          No hay productos relacionados con 3 o más tiendas en esta categoría.
        </div>
      ) : (
      <div
        className="flex snap-x snap-mandatory items-stretch gap-4 overflow-x-auto pb-4 pt-1 no-scrollbar"
        onScroll={handleScroll}
        ref={scrollRef}
      >
        {filteredProducts.map((related) => {
          const savings = related.maxPrice > related.minPrice ? related.maxPrice - related.minPrice : 0;
          return (
            <Link
              className="group flex w-[276px] shrink-0 snap-start flex-col justify-between rounded-2xl border border-black/10 bg-white p-4 transition-all duration-500 ease-out hover:-translate-y-1 hover:border-accent hover:shadow-[0_30px_60px_-15px_rgba(9,9,11,0.15)] sm:w-[308px] dark:border-white/10 dark:bg-[#0c0c10] dark:hover:border-accent/75 dark:hover:shadow-[0_30px_60px_-15px_rgba(0,0,0,0.75)]"
              href={productPath(related.brandKey, related.modelSlug)}
              key={related.id}
            >
              <div>
                {/* Image Stage */}
                <div className="relative mb-4 grid h-44 w-full place-items-center overflow-hidden rounded-xl border border-black/6 bg-white p-3">
                  {related.imageUrl ? (
                    <Image
                      alt={related.name}
                      className="object-contain p-3 transition-transform duration-500 ease-out group-hover:scale-[1.1]"
                      fill
                      sizes="308px"
                      src={related.imageUrl}
                      unoptimized={!shouldOptimizeImage(related.imageUrl)}
                    />
                  ) : (
                    <div className="grid size-full place-items-center bg-[#f6f6f3] font-display text-3xl font-extrabold text-zinc-300">
                      SW
                    </div>
                  )}

                  {/* Floating Coverage Pill */}
                  <div className="absolute left-2.5 top-2.5 z-10 rounded-lg bg-[#09090b]/90 px-2.5 py-1 font-mono text-[10px] font-bold text-white backdrop-blur-sm">
                    {related.storeCount} tiendas
                  </div>

                  {/* Savings Tag */}
                  {savings > 0 ? (
                    <div className="absolute bottom-2.5 right-2.5 z-10 rounded-lg bg-accent px-2 py-0.5 font-mono text-[10px] font-bold text-accent-foreground">
                      -{Math.round((savings / related.maxPrice) * 100)}%
                    </div>
                  ) : null}
                </div>

                {/* Product Title */}
                <h3 className="line-clamp-2 font-display text-base font-bold leading-snug tracking-tight text-[#09090b] transition-colors group-hover:underline underline-offset-4 dark:text-white">
                  {related.name}
                </h3>
              </div>

              {/* Footer Price & Compare Trigger */}
              <div className="mt-4 flex items-center justify-between gap-2 border-t border-black/8 pt-3.5 dark:border-white/8">
                <div>
                  <span className="block text-[11px] font-semibold text-zinc-500 dark:text-white/45">
                    Desde
                  </span>
                  <span className="font-mono text-lg font-bold tracking-tight tabular-nums text-[#09090b] dark:text-white">
                    {related.minPrice > 0 ? formatPrice(related.minPrice) : "Sin precio"}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-bold text-[#09090b] dark:text-accent-text">
                  <span>Comparar</span>
                  <span className="grid size-7 place-items-center rounded-lg bg-accent font-bold text-accent-foreground transition-transform duration-300 group-hover:translate-x-0.5">
                    →
                  </span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
      )}
    </section>
  );
}
