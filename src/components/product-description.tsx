"use client";

import { useLayoutEffect, useRef, useState } from "react";

type ProductDescriptionProps = {
  // Resumen breve generado (1 frase). Si existe, se muestra por defecto.
  short?: string | null;
  // Descripcion completa (copy de la oferta). Se revela con "Ver más".
  full: string;
};

export function ProductDescription({ short, full }: ProductDescriptionProps) {
  const [expanded, setExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const textRef = useRef<HTMLParagraphElement>(null);

  const hasShort = Boolean(short && short.trim());
  const hasFull = full.trim().length > 0;
  const hasMoreText = hasShort && hasFull && short!.trim() !== full.trim();

  // En modo fallback (sin resumen) medimos si el clamp de 3 lineas desborda,
  // para mostrar el boton solo cuando hay texto oculto.
  useLayoutEffect(() => {
    if (hasShort) return;
    const el = textRef.current;
    if (!el) return;
    setIsOverflowing(el.scrollHeight > el.clientHeight + 1);
  }, [hasShort, full]);

  // Con resumen: se ve la frase corta; "Ver más" revela el texto completo.
  // Sin resumen: comportamiento previo, clamp del texto completo a 3 lineas.
  const visibleText = hasShort ? (expanded ? full : (short as string)) : full;
  const clampFallback = !hasShort && !expanded;
  const showButton = hasShort ? hasMoreText : isOverflowing || expanded;

  return (
    <div className="mt-5 max-w-2xl">
      <p
        ref={textRef}
        className={`text-sm leading-relaxed text-zinc-700 sm:text-base dark:text-white/75 ${
          clampFallback ? "line-clamp-3" : ""
        }`}
      >
        {visibleText}
      </p>
      {showButton && (
        <button
          aria-expanded={expanded}
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="mt-2 text-xs font-semibold text-zinc-600 underline decoration-black/25 underline-offset-4 transition-colors hover:text-[#09090b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:text-white/60 dark:decoration-white/25 dark:hover:text-accent-text"
        >
          {expanded ? "Ver menos" : "Ver más"}
        </button>
      )}
    </div>
  );
}
