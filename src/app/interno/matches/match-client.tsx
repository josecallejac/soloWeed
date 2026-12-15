"use client";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { approveMatch, batchApproveMatches, batchRejectMatches, rejectMatch, resetMatch } from "./actions";

type OfferInfo = {
  brand: string | null;
  brandKey: string | null;
  id: number;
  imageUrl: string | null;
  modelSlug: string | null;
  price: number;
  productBrandKey: string | null;
  productId: number | null;
  storeName: string;
  title: string;
  url: string;
};

type SuggestionRow = {
  candidate: OfferInfo;
  reasons: string[];
  score: number;
  seed: OfferInfo;
};

type Props = {
  page: number;
  pageSize: number;
  selectedStatus: string;
  suggestions: SuggestionRow[];
  totalCount: number;
};

export function MatchSuggestionsClient({ page, pageSize, selectedStatus, suggestions, totalCount }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const isPending = selectedStatus === "pending";
  const allCurrentChecked = suggestions.length > 0 && suggestions.every((s) => checked.has(key(s)));

  function toggle(keyStr: string) {
    setChecked((prev) => {
      const next = new Set(prev);

      if (next.has(keyStr)) {
        next.delete(keyStr);
      } else {
        next.add(keyStr);
      }

      return next;
    });
  }

  function toggleAllCurrent() {
    setChecked((prev) => {
      const next = new Set(prev);

      if (allCurrentChecked) {
        for (const s of suggestions) next.delete(key(s));
      } else {
        for (const s of suggestions) next.add(key(s));
      }

      return next;
    });
  }

  function navigate(newPage: number) {
    const params = new URLSearchParams(searchParams.toString());

    params.set("page", String(newPage));
    router.push(`/interno/matches?${params.toString()}`);
  }

  return (
    <>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="font-mono text-xs font-semibold text-zinc-500 dark:text-white/55">
          Página {page} de {totalPages} · {totalCount} sugerencias en total
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-black/12 bg-white px-3.5 py-2 text-xs font-bold text-zinc-700 dark:border-white/12 dark:bg-[#0c0c10] dark:text-white/75">
            <input checked={allCurrentChecked} className="size-4 accent-accent" onChange={toggleAllCurrent} type="checkbox" />
            Todas ({suggestions.length})
          </label>
          {checked.size > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {isPending ? (
                <>
                  <form action={batchApproveMatches}>
                    <input name="pairs" type="hidden" value={[...checked].join(",")} />
                    <button className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-foreground transition-colors hover:bg-accent-hover" type="submit">
                      Aprobar {checked.size}
                    </button>
                  </form>
                  <form action={batchRejectMatches}>
                    <input name="pairs" type="hidden" value={[...checked].join(",")} />
                    <button className="rounded-xl border border-black/15 bg-[#09090d] px-4 py-2 text-xs font-bold text-white transition-colors hover:border-red-500/50 dark:border-white/15 dark:bg-[#14141a]" type="submit">
                      Rechazar {checked.size}
                    </button>
                  </form>
                </>
              ) : (
                <form action={batchRejectMatches}>
                  <input name="pairs" type="hidden" value={[...checked].join(",")} />
                  <button className="rounded-xl border border-black/15 bg-[#09090d] px-4 py-2 text-xs font-bold text-white transition-colors hover:border-red-500/50 dark:border-white/15 dark:bg-[#14141a]" type="submit">
                    Rechazar {checked.size}
                  </button>
                </form>
              )}
            </div>
          ) : null}
        </div>
      </div>

      {suggestions.length > 0 ? (
        <section className="mt-4 grid gap-4">
          {suggestions.map((suggestion) => {
            const suggestionKey = key(suggestion);
            const isChecked = checked.has(suggestionKey);

            return (
              <article className="grid gap-4 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#0c0c10] lg:grid-cols-[auto_1fr_1fr_220px]" key={suggestionKey}>
                <div className="flex items-start pt-1">
                  <input
                    aria-label={`Seleccionar coincidencia entre ${suggestion.seed.title} y ${suggestion.candidate.title}`}
                    checked={isChecked}
                    className="size-5 accent-accent"
                    onChange={() => toggle(suggestionKey)}
                    type="checkbox"
                  />
                </div>
                <OfferBlockClient label="Producto base" offer={suggestion.seed} />
                <OfferBlockClient label="Candidato" offer={suggestion.candidate} />
                <div className="flex flex-col justify-between gap-4 rounded-xl border border-black/8 bg-[#f6f6f3] p-4 dark:border-white/8 dark:bg-[#14141a]">
                  <div>
                    <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-500 dark:text-white/50">Score</p>
                    <p className="mt-1 font-mono text-3xl font-extrabold tabular-nums">{Math.round(suggestion.score * 100)}%</p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {suggestion.reasons.map((reason) => (
                        <span className="rounded-md border border-black/10 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 dark:border-white/10 dark:bg-[#0c0c10] dark:text-white/70" key={reason}>
                          {reason}
                        </span>
                      ))}
                    </div>
                  </div>
                  {isPending ? (
                    <div className="grid gap-2">
                      <SingleActionButton action="approve" seedId={suggestion.seed.id} candidateId={suggestion.candidate.id} />
                      <SingleActionButton action="reject" seedId={suggestion.seed.id} candidateId={suggestion.candidate.id} />
                    </div>
                  ) : (
                    <SingleActionButton action="reset" seedId={suggestion.seed.id} candidateId={suggestion.candidate.id} />
                  )}
                </div>
              </article>
            );
          })}
        </section>
      ) : (
        <div className="mt-6 rounded-2xl border border-dashed border-black/15 bg-white p-10 text-center dark:border-white/15 dark:bg-[#0c0c10]">
          <h2 className="font-display text-xl font-bold">No hay matches para revisar</h2>
          <p className="mt-2 text-sm text-zinc-500 dark:text-white/55">Cambia filtros o vuelve a correr el reporte después de actualizar datos.</p>
        </div>
      )}

      {totalPages > 1 ? (
        <nav aria-label="Paginación de matches" className="mt-6 flex flex-wrap items-center justify-center gap-2">
          {page > 1 ? (
            <button className="rounded-xl border border-black/12 bg-white px-4 py-2 text-xs font-bold dark:border-white/12 dark:bg-[#0c0c10]" onClick={() => navigate(page - 1)} type="button">
              &larr; Anterior
            </button>
          ) : null}
          {getPageNumbers(page, totalPages).map((pageNum, index) =>
            pageNum === "..." ? (
              <span className="px-2 text-xs text-zinc-400 dark:text-white/35" key={`ellipsis-${index}`}>
                ...
              </span>
            ) : (
              <button
                aria-current={pageNum === page ? "page" : undefined}
                className={`min-w-9 rounded-xl px-3 py-2 font-mono text-xs font-bold ${
                  pageNum === page
                    ? "bg-accent text-accent-foreground"
                    : "border border-black/12 bg-white text-zinc-700 dark:border-white/12 dark:bg-[#0c0c10] dark:text-white/75"
                }`}
                key={pageNum}
                onClick={() => navigate(pageNum)}
                type="button"
              >
                {pageNum}
              </button>
            ),
          )}
          {page < totalPages ? (
            <button className="rounded-xl border border-black/12 bg-white px-4 py-2 text-xs font-bold dark:border-white/12 dark:bg-[#0c0c10]" onClick={() => navigate(page + 1)} type="button">
              Siguiente &rarr;
            </button>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}

function OfferBlockClient({ label, offer }: { label: string; offer: OfferInfo }) {
  const productUrl = offer.productBrandKey && offer.modelSlug
    ? `/productos/${offer.productBrandKey}/${offer.modelSlug}`
    : null;

  return (
    <div className="grid gap-4 sm:grid-cols-[100px_1fr]">
      <div className="min-h-28 overflow-hidden rounded-xl border border-black/8 bg-white">
        {offer.imageUrl ? <img alt={offer.title} className="h-full w-full object-contain p-2" src={offer.imageUrl} /> : null}
      </div>
      <div className="min-w-0">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-500 dark:text-white/45">{label}</p>
        <h2 className="mt-1.5 font-display text-base font-bold leading-snug">{offer.title}</h2>
        <p className="mt-1.5 text-sm text-zinc-600 dark:text-white/65">{offer.storeName} · {offer.brand ?? "Sin marca"} · <span className="font-mono font-bold">{formatNum(offer.price)}</span></p>
        <p className="mt-1 font-mono text-xs text-zinc-500 dark:text-white/45">brandKey: {offer.brandKey ?? "sin marca detectada"}</p>
        <p className="mt-1 font-mono text-xs text-zinc-500 dark:text-white/45">Producto #{offer.productId ?? "sin producto"}</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <a className="inline-flex text-xs font-bold text-accent-text hover:underline underline-offset-4" href={offer.url} rel="noreferrer" target="_blank">
            Ver tienda &rarr;
          </a>
          {productUrl ? (
            <Link className="inline-flex text-xs font-bold text-zinc-700 hover:text-[#09090b] hover:underline underline-offset-4 dark:text-white/75 dark:hover:text-white" href={productUrl}>
              Ver comparador &rarr;
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function SingleActionButton({ action, seedId, candidateId }: { action: string; seedId: number; candidateId: number }) {
  const label = action === "approve" ? "Aprobar" : action === "reject" ? "Rechazar" : "Deshacer decisión";
  const bg = action === "approve"
    ? "bg-accent text-accent-foreground hover:bg-accent-hover"
    : action === "reject"
      ? "border border-black/15 bg-[#09090d] text-white hover:border-red-500/50 dark:border-white/15 dark:bg-[#0c0c10]"
      : "border border-black/15 bg-white text-zinc-800 hover:border-accent dark:border-white/15 dark:bg-[#0c0c10] dark:text-white/85";
  const serverAction = action === "approve" ? approveMatch : action === "reject" ? rejectMatch : resetMatch;

  return (
    <form action={serverAction}>
      <input name="seedOfferId" type="hidden" value={seedId} />
      <input name="candidateOfferId" type="hidden" value={candidateId} />
      <button className={`w-full rounded-xl px-4 py-2.5 text-xs font-bold transition-colors ${bg}`} type="submit">{label}</button>
    </form>
  );
}

function key(s: SuggestionRow) {
  return `${s.seed.id}:${s.candidate.id}`;
}

function formatNum(value: number) {
  return new Intl.NumberFormat("es-CL", { currency: "CLP", maximumFractionDigits: 0, style: "currency" }).format(value);
}

function getPageNumbers(current: number, total: number): Array<number | "..."> {
  const pages: Array<number | "..."> = [];

  if (total <= 7) {
    for (let i = 1; i <= total; i += 1) pages.push(i);
    return pages;
  }

  pages.push(1);
  if (current > 3) pages.push("...");

  for (let i = Math.max(2, current - 1); i <= Math.min(total - 1, current + 1); i += 1) {
    pages.push(i);
  }

  if (current < total - 2) pages.push("...");
  pages.push(total);

  return pages;
}
