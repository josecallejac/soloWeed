import { catalogSegmentSlug } from "@/lib/catalog-landing";

type ParaphernaliaIconProps = {
  category: string;
  className?: string;
};

/**
 * Bespoke crisp line-art icons grounded in real paraphernalia hardware:
 * borosilicate bongs, dry-herb vaporizers, rolling papers, 4-part grinders,
 * spoon pipes, smell-proof jars, trays, filter tips, torches and glass joints.
 */
export function ParaphernaliaIcon({ category, className = "size-5" }: ParaphernaliaIconProps) {
  const slug = catalogSegmentSlug(category);

  switch (slug) {
    case "bongs":
      return (
        <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
          <path d="M9.5 3h5" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
          <path d="M10.5 3v7.2L6.6 17.6A2.2 2.2 0 0 0 8.55 21h6.9a2.2 2.2 0 0 0 1.95-3.4l-3.9-7.4V3" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" />
          <path d="M15.2 13.8 19 10.6" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
          <path d="M18.2 9.4 20.5 11.4" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
          <path d="M7.6 17.8h8.8" stroke="currentColor" strokeLinecap="round" strokeWidth="1.4" strokeDasharray="2 2" />
        </svg>
      );

    case "vaporizadores-herbales":
      return (
        <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
          <path d="M10.5 2.5h3v3h-3z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
          <rect height="15.5" rx="2.8" stroke="currentColor" strokeWidth="1.7" width="10" x="7" y="5.5" />
          <rect height="4.2" rx="1" stroke="currentColor" strokeWidth="1.5" width="5.2" x="9.4" y="8.6" />
          <circle cx="12" cy="16.3" r="1.35" stroke="currentColor" strokeWidth="1.5" />
          <path d="M7 9.5H5.5M7 12.5H5.5M18.5 9.5H17M18.5 12.5H17" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" />
        </svg>
      );

    case "papelillos":
      return (
        <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
          <rect height="11" rx="2" stroke="currentColor" strokeWidth="1.7" width="18" x="3" y="9" />
          <path d="M6.5 9V5.8A1.3 1.3 0 0 1 7.8 4.5h8.4a1.3 1.3 0 0 1 1.3 1.3V9" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
          <path d="M9.5 14.5h5" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
          <path d="M6.5 7h11" stroke="currentColor" strokeLinecap="round" strokeWidth="1.4" />
        </svg>
      );

    case "moledores":
      return (
        <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" />
          <circle cx="12" cy="12" r="5" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" />
          <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.5 1.5M16.5 16.5 18 18M18 6l-1.5 1.5M7.5 16.5 6 18" stroke="currentColor" strokeLinecap="round" strokeWidth="1.6" />
        </svg>
      );

    case "pipas":
      return (
        <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
          <path d="M3.5 11.2c3.2 0 5.6.3 7.6 1.5 1.5.9 2.6 2.8 4.9 2.8 2.5 0 4.5-1.7 4.5-4s-2-4-4.5-4c-2.2 0-3.4 1.3-5.1 2-1.9.8-4.2.7-7.4.7Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" />
          <circle cx="16.2" cy="11.5" r="1.6" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      );

    case "contenedores-y-estuches":
      return (
        <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
          <rect height="3.2" rx="1" stroke="currentColor" strokeWidth="1.7" width="12" x="6" y="4" />
          <path d="M7.5 7.2h9l1 2.3v8.7A2.3 2.3 0 0 1 15.2 20.5H8.8a2.3 2.3 0 0 1-2.3-2.3V9.5l1-2.3Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
          <path d="M9.5 12.5h5M9.5 15.8h3.5" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" />
        </svg>
      );

    case "bandejas-y-ceniceros":
      return (
        <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
          <rect height="13" rx="3" stroke="currentColor" strokeWidth="1.7" width="19" x="2.5" y="5.5" />
          <rect height="8" rx="1.6" stroke="currentColor" strokeWidth="1.4" width="14" x="5" y="8" />
          <path d="M9 12h6" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" />
        </svg>
      );

    case "filtros-y-boquillas":
      return (
        <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
          <rect height="15" rx="3.2" stroke="currentColor" strokeWidth="1.7" width="9" x="7.5" y="4.5" />
          <path d="M7.5 9.5h9M7.5 14.5h9" stroke="currentColor" strokeWidth="1.4" />
          <path d="M10.2 12h3.6" stroke="currentColor" strokeLinecap="round" strokeWidth="1.6" />
          <circle cx="12" cy="7" r="0.8" fill="currentColor" />
          <circle cx="12" cy="17" r="0.8" fill="currentColor" />
        </svg>
      );

    case "encendedores-y-sopletes":
      return (
        <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
          <path d="M14.5 3.2c1.4 1.5 2 2.7 1.4 4.1-.4.9-1.3 1.4-2.1 1.4s-1.6-.6-1.8-1.5c-.2-1 .5-2.3 2.5-4Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.6" />
          <path d="M7 11h10v7.5A2.5 2.5 0 0 1 14.5 21h-5A2.5 2.5 0 0 1 7 18.5V11Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
          <path d="M9 11V8.8h5.5V11" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.6" />
          <path d="M7 14.5h10" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );

    case "repuestos-para-bongs-y-vaporizadores":
      return (
        <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
          <path d="M6.5 5h11l-3.2 6.8v7.7a1.5 1.5 0 0 1-1.5 1.5h-1.6a1.5 1.5 0 0 1-1.5-1.5v-7.7L6.5 5Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
          <path d="M5.5 5h13M10 15.5h4" stroke="currentColor" strokeLinecap="round" strokeWidth="1.6" />
        </svg>
      );

    case "accesorios-de-extraccion":
      return (
        <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
          <path d="M5.5 7.5h6v6a3 3 0 0 1-6 0v-6Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
          <path d="M11.5 11.5h3.5a2 2 0 0 1 2 2V19" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" />
          <path d="M15 19h4" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
          <path d="M8.5 3.5c1.1 1.4 1.6 2.2 1.1 3-.3.5-.8.8-1.1.8s-.8-.3-1.1-.8c-.5-.8 0-1.6 1.1-3Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.4" />
        </svg>
      );

    case "conos-y-blunts":
      return (
        <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
          <path d="m17.8 4.4 1.8 1.8-11 13.4-2.8-2.8 12-12.4Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
          <path d="m8.2 14.3 2.7 2.7" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" />
          <path d="m14.8 7.5 2.4 2.4" stroke="currentColor" strokeLinecap="round" strokeWidth="1.4" />
          <path d="M5.8 16.8 4.3 19.7l2.9-1.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" />
        </svg>
      );

    case "vaporizadores-de-extractos":
      return (
        <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
          <path d="M9.5 3.5h5v4.2a2.5 2.5 0 0 1-5 0V3.5Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
          <path d="M8 10.2h8l1.2 8.2A2.2 2.2 0 0 1 15 21H9a2.2 2.2 0 0 1-2.2-2.6L8 10.2Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
          <circle cx="12" cy="15.5" r="1.4" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      );

    default:
      return (
        <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
          <rect height="7" rx="1.5" stroke="currentColor" strokeWidth="1.7" width="7" x="3.5" y="3.5" />
          <rect height="7" rx="1.5" stroke="currentColor" strokeWidth="1.7" width="7" x="13.5" y="3.5" />
          <rect height="7" rx="1.5" stroke="currentColor" strokeWidth="1.7" width="7" x="3.5" y="13.5" />
          <rect height="7" rx="1.5" stroke="currentColor" strokeWidth="1.7" width="7" x="13.5" y="13.5" />
        </svg>
      );
  }
}

export function getShortCategoryLabel(category: string): string {
  switch (catalogSegmentSlug(category)) {
    case "vaporizadores-herbales":
      return "Vaporizadores";
    case "contenedores-y-estuches":
      return "Contenedores";
    case "bandejas-y-ceniceros":
      return "Bandejas";
    case "filtros-y-boquillas":
      return "Filtros y tips";
    case "encendedores-y-sopletes":
      return "Sopletes";
    case "repuestos-para-bongs-y-vaporizadores":
      return "Repuestos";
    case "accesorios-de-extraccion":
      return "Extracción";
    case "vaporizadores-de-extractos":
      return "Vapos de extractos";
    default:
      return category;
  }
}
