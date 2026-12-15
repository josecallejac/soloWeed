import { SITE_NAME } from "./site";

export function buildHomeJsonLd(siteUrl: string) {
  const normalizedSiteUrl = siteUrl.replace(/\/$/, "");

  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: normalizedSiteUrl,
    inLanguage: "es-CL",
    potentialAction: {
      "@type": "SearchAction",
      target: `${normalizedSiteUrl}/?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
    publisher: {
      "@type": "Organization",
      "@id": `${normalizedSiteUrl}/#organization`,
      name: SITE_NAME,
      url: normalizedSiteUrl,
      logo: {
        "@type": "ImageObject",
        url: `${normalizedSiteUrl}/icon-512.svg`,
        width: 512,
        height: 512,
      },
    },
  };
}

export type BreadcrumbItem = {
  name: string;
  url: string;
};

export function buildBreadcrumbsJsonLd(items: BreadcrumbItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}
