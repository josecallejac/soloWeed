import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { formatCsvCell } from "@/lib/csv";
import { prisma } from "@/lib/prisma";
import { SITE_URL } from "@/lib/site";
import { getPriceIntelligence, positionStatus } from "../data";

export const dynamic = "force-dynamic";

// Separador ";" y BOM UTF-8: es lo que Excel es-CL espera para abrir el
// archivo con columnas y acentos correctos sin pasar por el asistente.
const SEPARATOR = ";";
const BOM = String.fromCharCode(0xfeff);

export async function GET(request: Request) {
  await requireAdmin();

  const storeSlug = new URL(request.url).searchParams.get("store") ?? "";
  const store = await prisma.store.findUnique({ where: { slug: storeSlug } });
  if (!store) {
    return NextResponse.json({ error: "Tienda desconocida" }, { status: 404 });
  }

  const data = await getPriceIntelligence(store.id);
  const lines = [
    ["Producto", "Tu precio", "Mediana competencia", "Mínimo competencia", "Tienda mínimo", "Posición", "Tiendas", "Estado", "Diferencia vs mediana", "Diferencia %", "Clics tienda 30d", "Clics previos 30d", "Ficha"]
      .map(formatCsvCell)
      .join(SEPARATOR),
  ];

  for (const row of data.positions) {
    const gap = row.myPrice - row.marketMedianPrice;
    lines.push(
      [
        row.productName,
        row.myPrice,
        row.marketMedianPrice,
        row.bestOtherPrice,
        row.bestOtherStore,
        row.priceRank,
        row.marketStoreCount,
        positionStatus(row),
        row.suspect ? "" : gap,
        row.suspect ? "" : ((gap / row.marketMedianPrice) * 100).toFixed(1),
        data.clicks.last30Days,
        data.clicks.previous30Days,
        row.productPath ? new URL(row.productPath, SITE_URL).toString() : "",
      ]
        .map(formatCsvCell)
        .join(SEPARATOR)
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  return new NextResponse(BOM + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="inteligencia-precios-${store.slug}-${today}.csv"`,
    },
  });
}
