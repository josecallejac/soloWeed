import type { Metadata } from "next";
import { getCatalogRobotsAndCanonical, parseStrictPage } from "./catalog-pagination";
import { SITE_NAME, SITE_URL } from "./site";

export const DEFAULT_OG_IMAGE_PATH = "/og-default.png";
export const DEFAULT_OG_IMAGE_ALT = `${SITE_NAME} | Comparador de parafernalia en Chile`;
export const DEFAULT_OG_IMAGE_WIDTH = 1200;
export const DEFAULT_OG_IMAGE_HEIGHT = 630;

export const HOME_DEFAULT_DESCRIPTION =
  "Compara precios de bongs, vaporizadores, papelillos y parafernalia en growshops de Chile. Encuentra ofertas y disponibilidad de tiendas en un solo lugar.";

function getPublicRobots(seoRobots: { index: boolean; follow: boolean }) {
  if (!seoRobots.index) {
    return seoRobots;
  }
  return {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large" as const,
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  };
}

function buildMetaImages(titleText: string) {
  const imageUrl = `${SITE_URL}${DEFAULT_OG_IMAGE_PATH}`;
  const alt = `${titleText} | ${SITE_NAME}`;
  return {
    ogImages: [
      {
        url: imageUrl,
        width: DEFAULT_OG_IMAGE_WIDTH,
        height: DEFAULT_OG_IMAGE_HEIGHT,
        alt,
        type: "image/png" as const,
      },
    ],
    twitterImages: [
      {
        url: imageUrl,
        alt,
      },
    ],
  };
}

export type CatalogMetadataParams = {
  searchParams?: Record<string, string | string[] | undefined>;
};

export function buildInvalidPageMetadata(): Metadata {
  return {
    title: { absolute: `Página no válida | ${SITE_NAME}` },
    robots: { index: false, follow: false },
  };
}

export function buildHomeMetadata(params: CatalogMetadataParams): Metadata {
  const searchParams = params.searchParams ?? {};
  const pageResult = parseStrictPage(searchParams.page);
  if (!pageResult.ok) {
    return buildInvalidPageMetadata();
  }

  const page = pageResult.page;
  const hasOtherFilters = Object.keys(searchParams).some((k) => k !== "page");
  const seo = getCatalogRobotsAndCanonical({
    basePath: "/",
    hasOtherFilters,
    page,
  });

  const pageSuffix = page > 1 ? ` (Página ${page})` : "";
  const titleText = `Compara precios de parafernalia en Chile${pageSuffix}`;
  const metaTitle = `${titleText} | ${SITE_NAME}`;
  const description = HOME_DEFAULT_DESCRIPTION;
  const canonicalUrl = `${SITE_URL}${seo.alternates.canonical}`;
  const images = buildMetaImages(titleText);

  return {
    title: { absolute: metaTitle },
    description,
    robots: getPublicRobots(seo.robots),
    alternates: seo.alternates,
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: "es_CL",
      title: metaTitle,
      description,
      url: canonicalUrl,
      images: images.ogImages,
    },
    twitter: {
      card: "summary_large_image",
      title: metaTitle,
      description,
      images: images.twitterImages,
    },
  };
}

export function buildCategoryMetadata(
  categoryName: string,
  basePath: string,
  params: CatalogMetadataParams,
): Metadata {
  const searchParams = params.searchParams ?? {};
  const pageResult = parseStrictPage(searchParams.page);
  if (!pageResult.ok) {
    return {
      title: { absolute: `Página no encontrada | ${SITE_NAME}` },
      robots: { index: false, follow: false },
    };
  }

  const page = pageResult.page;
  const hasOtherFilters = Object.keys(searchParams).some((k) => k !== "page");
  const seo = getCatalogRobotsAndCanonical({
    basePath,
    hasOtherFilters,
    isLanding: true,
    page,
  });

  const pageSuffix = page > 1 ? ` (Página ${page})` : "";
  const titleText = `${categoryName} | Comparar precios${pageSuffix}`;
  const metaTitle = `${titleText} | ${SITE_NAME}`;
  const description = `Compara precios y disponibilidad de ${categoryName.toLowerCase()} en growshops de Chile.`;
  const canonicalUrl = `${SITE_URL}${seo.alternates.canonical}`;
  const images = buildMetaImages(titleText);

  return {
    title: { absolute: metaTitle },
    description,
    robots: getPublicRobots(seo.robots),
    alternates: seo.alternates,
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: "es_CL",
      title: metaTitle,
      description,
      url: canonicalUrl,
      images: images.ogImages,
    },
    twitter: {
      card: "summary_large_image",
      title: metaTitle,
      description,
      images: images.twitterImages,
    },
  };
}

export function buildBrandMetadata(
  brandName: string,
  basePath: string,
  params: CatalogMetadataParams,
): Metadata {
  const searchParams = params.searchParams ?? {};
  const pageResult = parseStrictPage(searchParams.page);
  if (!pageResult.ok) {
    return {
      title: { absolute: `Página no encontrada | ${SITE_NAME}` },
      robots: { index: false, follow: false },
    };
  }

  const page = pageResult.page;
  const hasOtherFilters = Object.keys(searchParams).some((k) => k !== "page");
  const seo = getCatalogRobotsAndCanonical({
    basePath,
    hasOtherFilters,
    isLanding: true,
    page,
  });

  const pageSuffix = page > 1 ? ` (Página ${page})` : "";
  const titleText = `${brandName} | Comparar precios${pageSuffix}`;
  const metaTitle = `${titleText} | ${SITE_NAME}`;
  const description = `Compara ofertas de ${brandName} en growshops de Chile y revisa dónde encontrar cada producto.`;
  const canonicalUrl = `${SITE_URL}${seo.alternates.canonical}`;
  const images = buildMetaImages(titleText);

  return {
    title: { absolute: metaTitle },
    description,
    robots: getPublicRobots(seo.robots),
    alternates: seo.alternates,
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: "es_CL",
      title: metaTitle,
      description,
      url: canonicalUrl,
      images: images.ogImages,
    },
    twitter: {
      card: "summary_large_image",
      title: metaTitle,
      description,
      images: images.twitterImages,
    },
  };
}
