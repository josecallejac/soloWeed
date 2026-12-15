import Link from "next/link";
import Image from "next/image";
import { CoverageBadge } from "./coverage-badge";
import { OutboundLink } from "./outbound-link";
import { ProductCardActions } from "./product-card-actions";
import { ParaphernaliaIcon } from "./paraphernalia-icons";
import { formatDateTime, formatPrice } from "@/lib/format";
import { shouldOptimizeImage } from "@/lib/image";
import { getCatalogFreshnessHours } from "@/lib/health";
import { getCatalogFreshnessLabel, getCatalogFreshnessState } from "@/lib/catalog-freshness";
import { formatCategoryDisplayName } from "@/lib/catalog-landing";

export type OfferCardItem = {
  brand: string | null;
  category: string;
  id: number;
  imageUrl: string | null;
  inStock: boolean;
  lastSeenAt: Date;
  priceLastSeenAt?: Date | null;
  maxPrice: number;
  minPrice: number;
  offerCount: number;
  originalPrice: number | null;
  product:
    | {
        id?: number;
        brandKey: string | null;
        name?: string;
        imageUrl?: string | null;
        modelSlug: string | null;
      }
    | null
    | undefined;
  storeCount: number;
  stores?: Array<{ id?: number; name: string; slug: string }>;
  title: string;
  totalStores: number;
  url: string;
};

type OfferCardProps = {
  offer: OfferCardItem;
  rank: number;
  analyticsOrigin?: "home" | "landing";
};

export function OfferCard({ analyticsOrigin = "home", offer, rank }: OfferCardProps) {
  const hasDiscount = offer.originalPrice && offer.originalPrice > offer.minPrice;
  const discount = hasDiscount
    ? Math.round(((offer.originalPrice! - offer.minPrice) / offer.originalPrice!) * 100)
    : 0;
  const storeSavings = offer.storeCount > 1 && offer.minPrice > 0 ? offer.maxPrice - offer.minPrice : 0;
  const stores = offer.stores ?? [];
  const productHref = offer.product?.brandKey && offer.product.modelSlug
    ? `/productos/${offer.product.brandKey}/${offer.product.modelSlug}`
    : null;
  const rawPriceDate = offer.priceLastSeenAt;
  const priceLastSeenDate = rawPriceDate
    ? (rawPriceDate instanceof Date ? rawPriceDate : new Date(rawPriceDate))
    : null;
  const hasValidPriceDate =
    priceLastSeenDate !== null &&
    !Number.isNaN(priceLastSeenDate.getTime()) &&
    Number.isFinite(priceLastSeenDate.getTime());
  const freshnessState = hasValidPriceDate
    ? getCatalogFreshnessState(priceLastSeenDate, new Date(), getCatalogFreshnessHours())
    : "unknown";
  const freshnessLabel = getCatalogFreshnessLabel(freshnessState);
  const freshnessStyles = freshnessState === "fresh"
    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
    : freshnessState === "due"
      ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
      : "border-black/10 bg-[#f6f6f3] text-zinc-600 dark:border-white/10 dark:bg-white/5 dark:text-white/50";

  return (
    <article className="group relative flex min-w-0 flex-col gap-4 overflow-hidden rounded-2xl border border-black/10 bg-white p-3.5 transition-all duration-500 ease-out hover:-translate-y-0.5 hover:border-accent hover:shadow-[0_30px_60px_-15px_rgba(9,9,11,0.15)] focus-within:border-accent sm:p-4 dark:border-white/10 dark:bg-[#0c0c10] dark:hover:border-accent/75 dark:hover:shadow-[0_30px_60px_-15px_rgba(0,0,0,0.75)]">
      {/* Clean Studio Product Stage */}
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-black/6 bg-white [&_button]:size-10 [&_button]:focus-visible:outline-2 [&_button]:focus-visible:outline-offset-2 [&_button]:focus-visible:outline-accent">
        {offer.imageUrl ? (
          <Image
            alt={offer.title}
            className="object-contain p-7 transition-transform duration-500 ease-out group-hover:scale-[1.12] sm:p-9"
            src={offer.imageUrl}
            fill
            sizes="(max-width: 639px) 100vw, (max-width: 1279px) 70vw, 440px"
            unoptimized={!shouldOptimizeImage(offer.imageUrl)}
          />
        ) : (
          <div className="grid h-full place-items-center bg-[#ecece7] text-zinc-400">
            <ParaphernaliaIcon category={offer.category} className="size-12" />
          </div>
        )}
        <span className="absolute left-3 top-3 rounded-lg border border-black/10 bg-white/95 px-2.5 py-1 font-mono text-[11px] font-bold tabular-nums text-zinc-700 backdrop-blur-sm">
          #{rank}
        </span>
        {offer.product && productHref && offer.product.id !== undefined ? (
          <ProductCardActions
            item={{
              id: offer.product.id,
              title: offer.title,
              href: productHref,
              price: offer.minPrice,
              category: offer.category,
              brand: offer.brand,
              storeCount: offer.storeCount,
              imageUrl: offer.imageUrl ?? offer.product.imageUrl ?? null,
            }}
          />
        ) : null}
      </div>

      <div className="flex min-w-0 flex-1 flex-col px-0.5 pb-0.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-white/55">
          <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
            <ParaphernaliaIcon category={offer.category} className="size-3.5 shrink-0 text-zinc-500 dark:text-white/55" />
            <span className="min-w-0 break-words">
              {offer.brand
                ? `${offer.brand} · ${formatCategoryDisplayName(offer.category)}`
                : formatCategoryDisplayName(offer.category)}
            </span>
          </span>
          {offer.product ? <CoverageBadge storeCount={offer.storeCount} totalStores={offer.totalStores} /> : null}
        </div>

        <h3 className="mb-2 min-h-[3.25rem] font-display text-lg font-bold leading-snug tracking-tight text-[#09090b] sm:text-xl dark:text-white">
          {productHref ? (
            <Link
              className="line-clamp-2 rounded-sm transition-colors hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              href={productHref}
            >
              {offer.title}
            </Link>
          ) : (
            <span className="line-clamp-2">{offer.title}</span>
          )}
        </h3>

        {stores.length > 0 ? (
          <p className="mb-4 text-xs leading-5 text-zinc-500 dark:text-white/50">
            <span className="sr-only">Tiendas: </span>
            {stores.map((store) => store.name).join(" · ")}
          </p>
        ) : null}

        <div className="mt-auto border-t border-black/8 pt-3.5 dark:border-white/8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold text-zinc-500 dark:text-white/50">
                {offer.storeCount > 1 ? "Precio desde" : "Precio"}
              </p>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <span className="font-mono text-2xl font-bold tracking-tight tabular-nums text-[#09090b] sm:text-[1.75rem] dark:text-white">
                  {offer.minPrice > 0 ? formatPrice(offer.minPrice) : "Sin precio"}
                </span>
                {hasDiscount ? (
                  <span className="font-mono text-xs tabular-nums text-zinc-400 line-through dark:text-white/40">
                    {formatPrice(offer.originalPrice!)}
                  </span>
                ) : null}
                {discount > 0 ? (
                  <span className="rounded-md border border-black/10 bg-[#f6f6f3] px-1.5 py-0.5 font-mono text-[11px] font-bold text-zinc-800 dark:border-white/10 dark:bg-[#14141a] dark:text-white/85">
                    -{discount}%
                  </span>
                ) : null}
              </div>
            </div>

            {storeSavings > 0 ? (
              <span className="rounded-lg bg-accent/15 px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-[#09090b] dark:bg-accent/15 dark:text-accent-text">
                Ahorras {formatPrice(storeSavings)}
              </span>
            ) : null}
          </div>

          {offer.maxPrice > offer.minPrice && offer.minPrice > 0 ? (
            <p className="mt-1 font-mono text-xs tabular-nums text-zinc-500 dark:text-white/45">
              hasta {formatPrice(offer.maxPrice)} entre tiendas
            </p>
          ) : null}

          <div className="mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-5">
            <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${freshnessStyles}`}>
              {freshnessLabel}
            </span>
            {hasValidPriceDate ? (
              <time className="font-mono text-[11px] text-zinc-500 dark:text-white/45" dateTime={priceLastSeenDate.toISOString()}>
                {formatDateTime(priceLastSeenDate)}
              </time>
            ) : null}
          </div>
          {!offer.inStock ? (
            <p className="mt-2 text-xs font-semibold text-orange-700 dark:text-orange-300">
              Sin stock detectado
            </p>
          ) : null}

          <div className="mt-4">
            {offer.product?.brandKey && offer.product.modelSlug && offer.storeCount > 1 ? (
              <Link
                className="flex min-h-11 w-full min-w-0 items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-center text-sm font-bold text-accent-foreground transition-colors duration-200 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                href={productHref!}
              >
                Comparar en {offer.storeCount} tiendas <span aria-hidden="true" className="ml-2">↗</span>
              </Link>
            ) : (
              <OutboundLink
                className="flex min-h-11 w-full min-w-0 items-center justify-center rounded-xl border border-black/15 bg-[#f6f6f3] px-4 py-2.5 text-center text-sm font-semibold text-[#09090b] transition-colors duration-200 hover:border-accent hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:border-white/15 dark:bg-[#14141a] dark:text-white/85 dark:hover:border-accent dark:hover:bg-accent dark:hover:text-accent-foreground"
                offerId={offer.id}
                eventData={{
                  origen: analyticsOrigin,
                  categoria: offer.category,
                  ...(offer.brand ? { marca: offer.brand } : {}),
                  ...(offer.product?.id !== undefined ? { producto_id: offer.product.id } : {}),
                }}
              >
                Ir a tienda ↗
              </OutboundLink>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
