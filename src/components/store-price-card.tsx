import { formatDateTime, formatPrice, formatShortDate } from "@/lib/format";
import { getAvailabilityLabel } from "@/lib/offer-status";
import { shouldOptimizeImage } from "@/lib/image";
import Image from "next/image";
import { OutboundLink } from "./outbound-link";

type PriceHistory = {
  id: number;
  price: number;
  recordedAt: Date;
};

type StorePriceCardOffer = {
  id: number;
  availability: string | null;
  histories: PriceHistory[];
  imageUrl: string | null;
  inStock: boolean;
  lastSeenAt: Date;
  originalPrice: number | null;
  price: number;
  productId: number | null;
  sourceCategory: string | null;
  title: string;
  url: string;
};

type StorePriceCardStore = {
  baseUrl: string;
  id: number;
  name: string;
  platform: string;
};

type StorePriceCardProps = {
  row: {
    offer?: StorePriceCardOffer;
    offers: StorePriceCardOffer[];
    store: StorePriceCardStore;
  };
  minPrice?: number;
  maxPrice?: number;
  productId: number;
  showHistoryAsList?: boolean;
  layout?: "grid" | "table";
};

export function StorePriceCard({
  row,
  minPrice,
  maxPrice,
  productId,
  showHistoryAsList = false,
  layout = "grid",
}: StorePriceCardProps) {
  const { store, offer, offers } = row;

  if (!offer) {
    if (layout === "table") {
      return (
        <tr className="border-b border-black/8 bg-[#f6f6f3]/50 text-zinc-500 transition-colors dark:border-white/8 dark:bg-[#09090d] dark:text-white/40">
          <td className="p-4 text-sm font-bold text-zinc-700 dark:text-white/65">
            {store.name}
            <span className="block font-mono text-[11px] font-normal text-zinc-500 dark:text-white/35">{store.platform}</span>
          </td>
          <td className="p-4 text-xs text-zinc-500 dark:text-white/40">No detectado</td>
          <td className="p-4 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-black/10 bg-[#ecece7] px-2.5 py-1 text-zinc-600 dark:border-white/10 dark:bg-white/5 dark:text-white/50">
              <span className="size-1.5 rounded-full bg-zinc-400" />
              Sin dato
            </span>
          </td>
          <td className="p-4 font-mono text-sm text-zinc-400 dark:text-white/30">—</td>
          <td className="p-4 font-mono text-xs text-zinc-400 dark:text-white/30">—</td>
          <td className="p-4 text-right">
            <a
              className="inline-flex items-center gap-1 rounded-xl border border-black/12 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground dark:border-white/15 dark:bg-[#14141a] dark:text-white/70"
              href={store.baseUrl}
              rel="noreferrer"
              target="_blank"
            >
              Ver growshop ↗
            </a>
          </td>
        </tr>
      );
    }

    return (
      <article className="flex min-h-72 flex-col justify-between rounded-2xl border border-dashed border-black/15 bg-white p-5 transition-colors dark:border-white/12 dark:bg-[#0c0c10]">
        <div>
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-display text-xl font-bold tracking-tight text-zinc-800 dark:text-white/75">{store.name}</p>
              <p className="mt-0.5 font-mono text-[11px] text-zinc-500 dark:text-white/35">{store.platform}</p>
            </div>
            <span className="rounded-lg border border-black/10 bg-[#f6f6f3] px-2.5 py-1 font-mono text-[11px] font-semibold text-zinc-500 dark:border-white/10 dark:bg-[#14141a] dark:text-white/45">
              No detectado
            </span>
          </div>

          <div className="mt-5 rounded-xl border border-black/8 bg-[#f6f6f3] p-4 dark:border-white/8 dark:bg-[#14141a]">
            <p className="text-xs font-semibold text-zinc-500 dark:text-white/45">Precio</p>
            <p className="mt-1 font-mono text-3xl font-bold tracking-tight text-zinc-400 dark:text-white/25">Sin dato</p>
            <p className="mt-2 text-xs leading-5 text-zinc-500 dark:text-white/45">
              Todavía no hay una opción asociada a este producto en este growshop.
            </p>
          </div>
        </div>

        <a
          className="mt-5 inline-flex items-center justify-center rounded-xl border border-black/12 bg-[#f6f6f3] px-4 py-3 text-center text-xs font-semibold text-zinc-700 transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground dark:border-white/15 dark:bg-[#14141a] dark:text-white/70"
          href={store.baseUrl}
          rel="noreferrer"
          target="_blank"
        >
          Ver growshop ↗
        </a>
      </article>
    );
  }

  const hasDiscount = Boolean(offer.originalPrice && offer.originalPrice > offer.price);
  const discount = hasDiscount
    ? Math.round(((offer.originalPrice! - offer.price) / offer.originalPrice!) * 100)
    : 0;
  const isLowest = minPrice !== undefined && offer.price === minPrice && offer.inStock;
  const isSuggestedMatch = offer.productId !== productId;
  const savingsVsMax = maxPrice !== undefined && maxPrice > offer.price ? maxPrice - offer.price : 0;
  const priceRangePercent =
    minPrice !== undefined && maxPrice !== undefined && maxPrice > minPrice
      ? Math.min(100, Math.max(0, Math.round(((offer.price - minPrice) / (maxPrice - minPrice)) * 100)))
      : 0;

  if (layout === "table") {
    return (
      <tr
        className={`border-b transition-colors ${
          isLowest
            ? "border-accent/40 bg-accent/12 dark:bg-accent/[0.06]"
            : "border-black/8 bg-white hover:bg-[#f6f6f3] dark:border-white/8 dark:bg-[#0c0c10] dark:hover:bg-[#14141a]"
        }`}
      >
        <td className="p-4 text-sm font-bold text-[#09090b] dark:text-white">
          <div className="flex items-center gap-2">
            <span>{store.name}</span>
            {isLowest && (
              <span className="rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-bold text-accent-foreground">
                Mejor
              </span>
            )}
          </div>
          <span className="block font-mono text-[11px] font-normal text-zinc-500 dark:text-white/40">{store.platform}</span>
        </td>
        <td className="max-w-xs truncate p-4 text-xs font-medium text-zinc-800 dark:text-white/85">
          {offer.title}
        </td>
        <td className="p-4 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold ${
              offer.inStock
                ? "border border-emerald-500/30 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300"
                : "border border-black/10 bg-[#ecece7] text-zinc-600 dark:border-white/10 dark:bg-white/5 dark:text-white/50"
            }`}
          >
            <span className={`size-1.5 rounded-full ${offer.inStock ? "bg-emerald-500" : "bg-zinc-400"}`} />
            {offer.inStock ? "Con stock" : "Sin stock"}
          </span>
        </td>
        <td className="p-4 font-mono text-base font-bold tabular-nums text-[#09090b] dark:text-accent-text">
          {formatPrice(offer.price)}
          {hasDiscount && (
            <span className="block text-xs font-normal text-zinc-400 line-through dark:text-white/40">
              {formatPrice(offer.originalPrice!)}
            </span>
          )}
        </td>
        <td className="p-4 font-mono text-xs tabular-nums text-zinc-600 dark:text-white/60">
          {savingsVsMax > 0 ? (
            <span className="font-bold text-[#09090b] dark:text-accent-text">
              -{formatPrice(savingsVsMax)} vs mayor
            </span>
          ) : (
            <span className="text-zinc-500 dark:text-white/40">Precio máximo</span>
          )}
        </td>
        <td className="p-4 text-right">
          <OutboundLink
            className={`inline-flex items-center gap-1 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              isLowest
                ? "bg-accent text-accent-foreground hover:bg-accent-hover"
                : "border border-black/15 bg-white text-[#09090b] hover:border-accent hover:bg-accent hover:text-accent-foreground dark:border-white/15 dark:bg-[#14141a] dark:text-white/85 dark:hover:border-accent dark:hover:bg-accent dark:hover:text-accent-foreground"
            }`}
            offerId={offer.id}
            eventData={{ origen: "ficha_tabla", tienda: store.name, producto_id: productId }}
          >
            IR A TIENDA ↗
          </OutboundLink>
        </td>
      </tr>
    );
  }

  return (
    <article
      className={`relative overflow-hidden rounded-2xl border p-5 transition-all duration-400 ease-out ${
        isLowest
          ? "border-accent bg-white shadow-[0_24px_48px_-18px_rgba(9,9,11,0.16)] ring-1 ring-accent dark:bg-[#0c0c10] dark:shadow-[0_24px_48px_-18px_rgba(0,0,0,0.8)]"
          : "border-black/10 bg-white hover:-translate-y-0.5 hover:border-black/25 hover:shadow-[0_24px_48px_-18px_rgba(9,9,11,0.14)] dark:border-white/10 dark:bg-[#0c0c10] dark:hover:border-white/25 dark:hover:shadow-[0_24px_48px_-18px_rgba(0,0,0,0.75)]"
      }`}
    >
      {/* Top Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-display text-xl font-extrabold tracking-tight text-[#09090b] dark:text-white">{store.name}</p>
          <p className="mt-0.5 font-mono text-[11px] text-zinc-500 dark:text-white/40">{store.platform}</p>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${
            offer.inStock
              ? "border border-emerald-500/30 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300"
              : "border border-black/10 bg-[#f6f6f3] text-zinc-600 dark:border-white/10 dark:bg-white/5 dark:text-white/50"
          }`}
        >
          <span className={`size-1.5 rounded-full ${offer.inStock ? "bg-emerald-500" : "bg-zinc-400"}`} />
          {offer.inStock ? "Con stock" : "Sin stock"}
        </span>
      </div>

      {/* Content Row: Image + Main Details */}
      <div className="mt-4 grid gap-4 sm:grid-cols-[112px_1fr]">
        <div className="group relative flex min-h-28 items-center justify-center overflow-hidden rounded-xl border border-black/8 bg-white p-1.5">
          {offer.imageUrl ? (
            <Image
              alt={offer.title}
              className="object-contain p-2 transition-transform duration-500 ease-out group-hover:scale-[1.1]"
              src={offer.imageUrl}
              fill
              sizes="(max-width: 639px) 100vw, 112px"
              unoptimized={!shouldOptimizeImage(offer.imageUrl)}
            />
          ) : (
            <div className="grid size-full min-h-28 place-items-center bg-[#f6f6f3] font-display text-2xl font-extrabold text-zinc-300">
              SW
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-col justify-between">
          <div>
            <div className="flex flex-wrap gap-1.5">
              {isLowest ? (
                <span className="rounded-md bg-accent px-2.5 py-0.5 text-[11px] font-bold text-accent-foreground">
                  Mejor precio
                </span>
              ) : null}
              {isSuggestedMatch ? (
                <span className="rounded-md border border-amber-500/30 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  Match sugerido
                </span>
              ) : null}
              {offers.length > 1 ? (
                <span className="rounded-md border border-black/10 bg-[#f6f6f3] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-zinc-700 dark:border-white/10 dark:bg-[#14141a] dark:text-white/65">
                  {offers.length} opciones
                </span>
              ) : null}
              {discount > 0 ? (
                <span className="rounded-md border border-black/10 bg-[#f6f6f3] px-2 py-0.5 font-mono text-[11px] font-bold text-[#09090b] dark:border-accent/30 dark:bg-[#14141a] dark:text-accent-text">
                  -{discount}%
                </span>
              ) : null}
            </div>

            <h3 className="mt-2.5 font-display text-base font-bold leading-snug tracking-tight text-[#09090b] dark:text-white">
              {offer.title}
            </h3>
          </div>

          <p className="mt-2 font-mono text-[11px] leading-5 text-zinc-500 dark:text-white/45">
            {offer.sourceCategory ? `${offer.sourceCategory} · ` : ""}
            Actualizado {formatDateTime(offer.lastSeenAt)}
            {` · ${getAvailabilityLabel(offer.inStock)}`}
          </p>
        </div>
      </div>

      {/* Pricing Box */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/8 bg-[#f6f6f3] p-4 dark:border-white/8 dark:bg-[#14141a]">
        <div>
          <p className="text-[11px] font-semibold text-zinc-500 dark:text-white/50">
            Precio detectado
          </p>
          <div className="mt-0.5 flex flex-wrap items-end gap-2.5">
            <span className="font-mono text-3xl font-extrabold tracking-tight tabular-nums text-[#09090b] dark:text-accent-text">
              {formatPrice(offer.price)}
            </span>
            {hasDiscount ? (
              <span className="pb-0.5 font-mono text-sm tabular-nums text-zinc-400 line-through dark:text-white/40">
                {formatPrice(offer.originalPrice!)}
              </span>
            ) : null}
          </div>
        </div>

        {savingsVsMax > 0 && isLowest ? (
          <div className="rounded-lg border border-black/10 bg-white px-3 py-1.5 text-right dark:border-accent/30 dark:bg-[#0c0c10]">
            <span className="block text-[10px] font-semibold text-zinc-500 dark:text-white/55">
              Ahorras vs tienda más cara
            </span>
            <span className="font-mono text-sm font-bold tabular-nums text-[#09090b] dark:text-accent-text">
              {formatPrice(savingsVsMax)}
            </span>
          </div>
        ) : null}
      </div>

      {/* Visual Price Delta Bar */}
      {minPrice !== undefined && maxPrice !== undefined && maxPrice > minPrice && offer.inStock && (
        <div className="mt-3.5 rounded-xl border border-black/8 bg-[#f6f6f3] p-3 font-mono dark:border-white/8 dark:bg-[#14141a]">
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-zinc-600 dark:text-white/55">
            <span>Mín: {formatPrice(minPrice)}</span>
            <span className="font-bold text-[#09090b] dark:text-accent-text">{priceRangePercent}% del rango</span>
            <span>Máx: {formatPrice(maxPrice)}</span>
          </div>
          <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-accent transition-all duration-500"
              style={{ width: `${Math.max(5, priceRangePercent)}%` }}
            />
          </div>
        </div>
      )}

      {showHistoryAsList && offer.histories.length > 1 ? (
        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {offer.histories.map((history) => (
            <span
              className="rounded-md border border-black/8 bg-[#f6f6f3] px-2.5 py-1 font-mono text-[11px] font-semibold text-zinc-600 dark:border-white/8 dark:bg-[#14141a] dark:text-white/55"
              key={history.id}
            >
              {formatShortDate(history.recordedAt)}: {formatPrice(history.price)}
            </span>
          ))}
        </div>
      ) : null}

      {/* CTA Button */}
      <OutboundLink
        className={`mt-4 block w-full rounded-xl px-5 py-3 text-center text-xs font-bold uppercase tracking-wider transition-colors ${
          isLowest
            ? "bg-accent text-accent-foreground hover:bg-accent-hover"
            : "border border-black/15 bg-[#f6f6f3] text-[#09090b] hover:border-accent hover:bg-accent hover:text-accent-foreground dark:border-white/15 dark:bg-[#14141a] dark:text-white/85 dark:hover:border-accent dark:hover:bg-accent dark:hover:text-accent-foreground"
        }`}
        offerId={offer.id}
        eventData={{ origen: "ficha", tienda: store.name, producto_id: productId }}
      >
        IR A TIENDA ↗
      </OutboundLink>
    </article>
  );
}

type StoreStatusRowProps = {
  row: {
    offer?: { price: number };
    store: { name: string; platform: string };
  };
};

export function StoreStatusRow({ row }: StoreStatusRowProps) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-black/8 bg-[#f6f6f3] px-3.5 py-2.5 transition-colors hover:border-accent dark:border-white/8 dark:bg-[#14141a] dark:hover:border-accent/70">
      <div className="min-w-0">
        <p className="truncate font-display text-sm font-bold text-[#09090b] dark:text-white">{row.store.name}</p>
        <p className="font-mono text-[11px] text-zinc-500 dark:text-white/40">{row.store.platform}</p>
      </div>
      <span
        className={`shrink-0 rounded-lg px-2.5 py-1 font-mono text-xs font-bold tabular-nums ${
          row.offer
            ? "bg-accent text-accent-foreground"
            : "bg-white text-zinc-500 dark:bg-[#0c0c10] dark:text-white/40"
        }`}
      >
        {row.offer ? formatPrice(row.offer.price) : "Sin dato"}
      </span>
    </div>
  );
}
