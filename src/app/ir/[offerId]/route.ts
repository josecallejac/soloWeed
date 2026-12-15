import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { SITE_URL } from "@/lib/site";
import {
  OUTBOUND_SECURITY_HEADERS,
  OUTBOUND_FALLBACK_PATH,
  parseSafeOfferId,
  validateOutboundUrl,
} from "@/lib/outbound-redirect";

function makeFallbackRedirect() {
  return NextResponse.redirect(new URL(OUTBOUND_FALLBACK_PATH, SITE_URL), {
    status: 302,
    headers: OUTBOUND_SECURITY_HEADERS,
  });
}

// Redirect saliente con tracking: registra el clic en OutboundClick y manda
// al usuario a la URL real de la oferta en la tienda.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ offerId: string }> }
) {
  const { offerId } = await params;
  const id = parseSafeOfferId(offerId);
  if (id === null) {
    return makeFallbackRedirect();
  }

  let offer: { url: string; storeId: number; productId: number | null } | null = null;
  try {
    offer = await prisma.offer.findUnique({
      where: { id },
      select: { url: true, storeId: true, productId: true },
    });
  } catch {
    console.error("No se pudo consultar la oferta para redirect saliente");
    return makeFallbackRedirect();
  }
  if (!offer) {
    return makeFallbackRedirect();
  }

  const destination = validateOutboundUrl(offer.url);
  if (!destination) {
    return makeFallbackRedirect();
  }

  // El registro no debe bloquear ni romper el redirect.
  try {
    await prisma.outboundClick.create({
      data: { offerId: id, storeId: offer.storeId, productId: offer.productId },
    });
  } catch {
    // Registro genérico tolerante a fallos sin exponer URLs ni credenciales
    console.error("No se pudo registrar el clic saliente");
  }

  return NextResponse.redirect(destination, {
    status: 302,
    headers: OUTBOUND_SECURITY_HEADERS,
  });
}
