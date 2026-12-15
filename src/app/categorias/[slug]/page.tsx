import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CatalogLanding } from "@/app/catalog-landing";
import { getCatalogData } from "@/app/catalog-data";
import { findCategoryBySlug, categoryLandingPath } from "@/lib/catalog-landing";
import { parseStrictPage } from "@/lib/catalog-pagination";
import { buildCategoryMetadata } from "@/lib/catalog-seo";

export const dynamic = "force-dynamic";

type CategoryPageProps = {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

const resolveCategory = cache(async (slug: string) => {
  const data = await getCatalogData("", "", { sort: "stores_desc" });
  return { category: findCategoryBySlug(data.categories, slug), data };
});

export async function generateMetadata({ params, searchParams }: CategoryPageProps): Promise<Metadata> {
  const { category } = await resolveCategory((await params).slug);
  if (!category) {
    return { title: "Categoría no encontrada", robots: { index: false, follow: false } };
  }

  const queryParams = (await searchParams) ?? {};
  const basePath = categoryLandingPath(category.category);
  return buildCategoryMetadata(category.category, basePath, { searchParams: queryParams });
}

export default async function CategoryPage({ params, searchParams }: CategoryPageProps) {
  const { category } = await resolveCategory((await params).slug);
  if (!category) notFound();

  const queryParams = (await searchParams) ?? {};
  const pageResult = parseStrictPage(queryParams.page);
  if (!pageResult.ok) {
    notFound();
  }

  const page = pageResult.page;
  const data = await getCatalogData("", category.category, { sort: "stores_desc", page });
  if (data.dbReady && data.totalPages > 0 && page > data.totalPages) {
    notFound();
  }

  return (
    <CatalogLanding
      canonicalPath={categoryLandingPath(category.category)}
      data={data}
      description={`Encuentra comparaciones curadas de ${category.category.toLowerCase()} y revisa en qué growshop aparece cada precio.`}
      eyebrow="Categoría"
      filters={{ query: "", category: category.category, brand: "", sort: "stores_desc", minPrice: "", maxPrice: "", stores: [] }}
      relatedBrands={data.brands}
      title={category.category}
    />
  );
}
