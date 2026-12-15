// Datos de contacto para los CTA de la demo pública de inteligencia de precios.
// Son NEXT_PUBLIC_* -> se inlinean en build; cambiarlos exige reconstruir la imagen.
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "contacto@soloweed.store";

// Número en formato internacional sin "+" ni espacios, ej. "569XXXXXXXX".
// Si no está seteado, la vista pública oculta el botón de WhatsApp.
export const CONTACT_WHATSAPP = process.env.NEXT_PUBLIC_CONTACT_WHATSAPP ?? "";

export function whatsappUrl(message: string): string | null {
  if (!CONTACT_WHATSAPP) return null;

  return `https://wa.me/${CONTACT_WHATSAPP}?text=${encodeURIComponent(message)}`;
}

export function mailtoUrl(subject: string, body?: string): string {
  const parts = [`subject=${encodeURIComponent(subject)}`];

  if (body) parts.push(`body=${encodeURIComponent(body)}`);

  return `mailto:${CONTACT_EMAIL}?${parts.join("&")}`;
}
