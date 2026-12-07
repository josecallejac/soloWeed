import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { VISIBLE_STORE_WHERE } from "@/lib/store-visibility";
import { getAssortmentGap, getPriceIntelligence } from "../../interno/inteligencia-precios/data";
import { PricingReport } from "./pricing-report";

export const dynamic = "force-dynamic";

// Link privado que se le comparte a una tienda: no debe indexarse.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

type PublicPricingPageProps = {
  params: Promise<{ token: string }>;
};

async function getStoreByToken(token: string) {
  if (!token) return null;
  return prisma.store.findFirst({ where: { shareToken: token, ...VISIBLE_STORE_WHERE } });
}

export default async function PublicPricingPage({ params }: PublicPricingPageProps) {
  const { token } = await params;

  const store = await getStoreByToken(token);
  if (!store) notFound();

  const [data, gap] = await Promise.all([getPriceIntelligence(store.id), getAssortmentGap(store.id)]);
  return <PricingReport storeName={store.name} data={data} gap={gap} />;
}
