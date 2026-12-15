"use client";

import { useState } from "react";
import Image from "next/image";
import { shouldOptimizeImage } from "@/lib/image";

type ImageItem = {
  url: string;
  source: string;
};

type ProductImageGalleryProps = {
  images: ImageItem[];
  productName: string;
};

export function ProductImageGallery({ images, productName }: ProductImageGalleryProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [failedImageUrls, setFailedImageUrls] = useState<Set<string>>(() => new Set());
  const visibleImages = images.filter((image) => !failedImageUrls.has(image.url));

  const markImageFailed = (url: string) => {
    setFailedImageUrls((current) => {
      if (current.has(url)) return current;
      const next = new Set(current);
      next.add(url);
      return next;
    });
  };

  const safeSelectedIndex = Math.min(selectedIndex, Math.max(visibleImages.length - 1, 0));
  const currentImage = visibleImages[safeSelectedIndex] ?? visibleImages[0];

  if (!images || images.length === 0) {
    return (
      <div className="rounded-2xl border border-black/10 bg-white p-4 text-[#09090b] dark:border-white/10 dark:bg-[#0c0c10] dark:text-white transition-colors duration-300">
        <div className="grid min-h-80 place-items-center overflow-hidden rounded-xl border border-black/8 bg-[#f6f6f3] dark:border-white/10 dark:bg-[#14141a]">
          <span className="font-display text-5xl font-extrabold tracking-tight text-zinc-300 dark:text-white/20">
            SW
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-black/10 bg-white p-4 shadow-[0_24px_48px_-22px_rgba(9,9,11,0.14)] sm:p-5 dark:border-white/10 dark:bg-[#0c0c10] dark:shadow-[0_24px_48px_-20px_rgba(0,0,0,0.75)] transition-colors duration-300">
      {/* Primary Image Viewport */}
      <div className="group relative grid min-h-80 place-items-center overflow-hidden rounded-xl border border-black/8 bg-white p-4 sm:min-h-96">
        <div className="relative flex size-full min-h-72 items-center justify-center overflow-hidden rounded-lg bg-white sm:min-h-88">
          {currentImage?.url ? (
            <Image
              alt={productName}
              className="object-contain p-4 transition-transform duration-500 ease-out group-hover:scale-[1.08] sm:p-6"
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 45vw"
              src={currentImage.url}
              unoptimized={!shouldOptimizeImage(currentImage.url)}
              onError={() => markImageFailed(currentImage.url)}
            />
          ) : (
            <div className="grid size-full min-h-80 place-items-center bg-[#f6f6f3] font-display text-5xl font-extrabold text-zinc-300">
              SW
            </div>
          )}
        </div>

        {/* Source Badge */}
        {currentImage?.source ? (
          <div className="absolute bottom-3.5 left-3.5 z-10 rounded-lg border border-black/10 bg-[#09090b]/90 px-2.5 py-1 font-mono text-[11px] font-semibold text-white backdrop-blur-sm">
            {currentImage.source}
          </div>
        ) : null}
      </div>

      {/* Thumbnail Selector Row */}
      {visibleImages.length > 1 && (
        <div className="mt-4 flex items-center gap-2.5 overflow-x-auto pb-1 no-scrollbar">
          {visibleImages.map((img, idx) => {
            const isSelected = idx === safeSelectedIndex;
            return (
              <button
                aria-label={`Ver imagen ${idx + 1} de ${productName} (${img.source})`}
                aria-pressed={isSelected}
                key={`${img.url}-${idx}`}
                type="button"
                onClick={() => setSelectedIndex(idx)}
                className={`relative size-16 shrink-0 overflow-hidden rounded-xl border bg-white transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  isSelected
                    ? "border-accent ring-2 ring-accent/60"
                    : "border-black/10 opacity-70 hover:border-black/30 hover:opacity-100 dark:border-white/15 dark:hover:border-white/40"
                }`}
              >
                <Image
                  alt={`${productName} miniatura ${idx + 1}`}
                  className="object-contain p-1.5"
                  src={img.url}
                  fill
                  sizes="64px"
                  unoptimized={!shouldOptimizeImage(img.url)}
                  onError={() => markImageFailed(img.url)}
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
