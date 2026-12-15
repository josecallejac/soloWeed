import Link from "next/link";
import { JsonLd } from "@/components/json-ld";
import { buildBreadcrumbsJsonLd } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

export type SeoBreadcrumbEntry = {
  name: string;
  href: string;
  current?: boolean;
};

export type SeoBreadcrumbsProps = {
  items: SeoBreadcrumbEntry[];
  eyebrow?: string;
  className?: string;
};

export function SeoBreadcrumbs({ items, eyebrow, className }: SeoBreadcrumbsProps) {
  if (!items || items.length === 0) {
    return null;
  }

  const cleanBase = SITE_URL.replace(/\/$/, "");
  const jsonLdItems = items.map((item) => {
    const rawHref = item.href || "/";
    if (rawHref.startsWith("http://") || rawHref.startsWith("https://")) {
      return { name: item.name, url: rawHref };
    }
    const cleanPath = rawHref === "/" ? "" : rawHref.startsWith("/") ? rawHref : `/${rawHref}`;
    return {
      name: item.name,
      url: `${cleanBase}${cleanPath}` || cleanBase,
    };
  });

  const jsonLd = buildBreadcrumbsJsonLd(jsonLdItems);

  return (
    <>
      <JsonLd data={jsonLd} />
      <nav
        aria-label="Migas de pan"
        className={
          className ??
          "mb-4 flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-500 dark:text-white/50"
        }
      >
        <ol className="flex flex-wrap items-center gap-2">
          {items.map((item, index) => {
            const isLast = index === items.length - 1 || item.current;
            return (
              <li key={`${item.href}-${item.name}`} className="flex items-center gap-2">
                {index > 0 ? (
                  <span className="text-zinc-400 dark:text-white/30" aria-hidden="true">
                    /
                  </span>
                ) : null}
                {isLast ? (
                  <span
                    aria-current="page"
                    className="font-semibold text-[#09090b] dark:text-white"
                  >
                    {item.name}
                  </span>
                ) : (
                  <Link
                    href={item.href}
                    className="transition-colors hover:text-accent-text dark:hover:text-accent-text"
                  >
                    {item.name}
                  </Link>
                )}
              </li>
            );
          })}
          {eyebrow ? (
            <li className="flex items-center gap-2">
              <span className="rounded-md border border-black/10 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-600 dark:border-white/10 dark:bg-[#14141a] dark:text-white/60">
                {eyebrow}
              </span>
            </li>
          ) : null}
        </ol>
      </nav>
    </>
  );
}
