import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CatalogLanding } from "@/app/catalog-landing";
import { getCatalogData } from "@/app/catalog-data";
import { brandLandingPath, findBrandBySlug } from "@/lib/catalog-landing";
import { parseStrictPage } from "@/lib/catalog-pagination";
import { buildBrandMetadata } from "@/lib/catalog-seo";

export const dynamic = "force-dynamic";

type BrandPageProps = {
  params: Promise<{ brand: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

const resolveBrand = cache(async (slug: string) => {
  const data = await getCatalogData("", "", { sort: "stores_desc" });
  return { brand: findBrandBySlug(data.brands, slug), data };
});

export async function generateMetadata({ params, searchParams }: BrandPageProps): Promise<Metadata> {
  const { brand } = await resolveBrand((await params).brand);
  if (!brand) {
    return { title: "Marca no encontrada", robots: { index: false, follow: false } };
  }

  const queryParams = (await searchParams) ?? {};
  const basePath = brandLandingPath(brand.brandKey);
  return buildBrandMetadata(brand.brand, basePath, { searchParams: queryParams });
}

export default async function BrandPage({ params, searchParams }: BrandPageProps) {
  const { brand } = await resolveBrand((await params).brand);
  if (!brand) notFound();

  const queryParams = (await searchParams) ?? {};
  const pageResult = parseStrictPage(queryParams.page);
  if (!pageResult.ok) {
    notFound();
  }

  const page = pageResult.page;
  const data = await getCatalogData("", "", { brandFilter: brand.brandKey, sort: "stores_desc", page });
  if (data.dbReady && data.totalPages > 0 && page > data.totalPages) {
    notFound();
  }

  return (
    <CatalogLanding
      canonicalPath={brandLandingPath(brand.brandKey)}
      data={data}
      description={`Compara productos curados de ${brand.brand} y revisa en qué growshop aparece cada precio.`}
      eyebrow="Marca"
      filters={{ query: "", category: "", brand: brand.brandKey, sort: "stores_desc", minPrice: "", maxPrice: "", stores: [] }}
      relatedCategories={data.categories}
      title={brand.brand}
    />
  );
}
