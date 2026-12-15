import Link from "next/link";
import { categoryLandingPath, formatCategoryDisplayName, isPublicCatalogCategory } from "@/lib/catalog-landing";

export type CatalogSeoOffer = {
  category?: string | null;
  [key: string]: unknown;
};

export type CatalogSeoContentProps = {
  type: "category" | "brand";
  title: string;
  page: number;
  offers?: CatalogSeoOffer[];
};

type CategoryGuide = {
  intro: string;
  note: string;
  criteria: Array<{ title: string; desc: string }>;
};

const CATEGORY_GUIDES: Record<string, CategoryGuide> = {
  Papelillos: {
    intro:
      "Para comparar opciones de papelillos entre growshops, revisa las especificaciones declaradas por cada fabricante respecto a línea, formato y presentación.",
    note:
      "Comprueba en la ficha de cada producto la cantidad de hojas informada por librillo y las opciones de despacho de la tienda.",
    criteria: [
      {
        title: "Línea y tipo de papel",
        desc: "Revisa la composición informada por la marca (arroz, cáñamo o fibras naturales) y su variante de combustión declarada.",
      },
      {
        title: "Formato y tamaño declarado",
        desc: "Verifica si la ficha técnica indica formato regular, mediano, tamaño largo o rollos continuos según el fabricante.",
      },
      {
        title: "Cantidad y boquillas",
        desc: "Comprueba si el precio corresponde a librillo individual, versiones con tips incluidos o presentaciones en caja múltiple.",
      },
    ],
  },
  Moledores: {
    intro:
      "Al comparar moledores, contrasta las especificaciones informadas respecto a material declarado, diámetro y número de piezas.",
    note:
      "Revisa las medidas y accesorios declarados en la descripción de cada tienda para confirmar que corresponden al mismo artículo.",
    criteria: [
      {
        title: "Material declarado",
        desc: "Comprueba el material base informado en la ficha técnica (como aluminio, madera u otros compuestos informados por la marca).",
      },
      {
        title: "Diámetro informado",
        desc: "Verifica las dimensiones de diámetro declaradas en la ficha para comparar modelos que correspondan al mismo tamaño.",
      },
      {
        title: "Piezas y accesorios",
        desc: "Revisa si el modelo declara dos, tres o cuatro partes, así como tamices o raspadores incluidos según la descripción de la tienda.",
      },
    ],
  },
  Bongs: {
    intro:
      "Para evaluar alternativas de bongs entre tiendas, revisa las especificaciones técnicas declaradas de material, altura y accesorios provistos.",
    note:
      "Comprueba las medidas de junta informadas y las piezas provistas en la ficha de cada growshop antes de realizar tu compra.",
    criteria: [
      {
        title: "Material declarado",
        desc: "Revisa si la ficha técnica especifica vidrio borosilicato, silicona u otro material base informado por el fabricante.",
      },
      {
        title: "Altura y formato informado",
        desc: "Comprueba la altura declarada y la tipología de base (tubo recto, base beaker o sistemas con percoladores especificados).",
      },
      {
        title: "Medida de junta y accesorios",
        desc: "Verifica el diámetro de junta informado en la ficha y si el valor incluye difusor y quemador de fábrica según la tienda.",
      },
    ],
  },
  Pipas: {
    intro:
      "Al contrastar ofertas de pipas, compara las características declaradas de formato, material informado y dimensiones del modelo.",
    note:
      "Revisa las especificaciones y la descripción de cada tienda para confirmar el contenido del empaque y los accesorios provistos.",
    criteria: [
      {
        title: "Forma y modelo",
        desc: "Verifica la denominación del modelo y la tipología de diseño declarada en la ficha técnica por la marca.",
      },
      {
        title: "Medidas declaradas",
        desc: "Comprueba la longitud y dimensiones informadas en la ficha para asegurar una comparación entre artículos equivalentes.",
      },
      {
        title: "Contenido del empaque",
        desc: "Revisa si la oferta incluye estuches, rejillas u otros implementos de fábrica declarados por el vendedor.",
      },
    ],
  },
  "Vaporizadores herbales": {
    intro:
      "Para evaluar alternativas de vaporizadores, contrasta el modelo exacto, el sistema de alimentación y las condiciones declaradas por cada tienda.",
    note:
      "Comprueba los accesorios incluidos en la caja y los términos de garantía informados por el comercio antes de decidir.",
    criteria: [
      {
        title: "Modelo y edición exacta",
        desc: "Asegúrate de que la comparación corresponda a la versión y revisión de hardware declarada por la marca.",
      },
      {
        title: "Alimentación declarada",
        desc: "Revisa el sistema de energía informado en la ficha técnica (batería integrada, celdas removibles o cable de conexión).",
      },
      {
        title: "Accesorios y garantía según tienda",
        desc: "Comprueba las piezas incluidas en el empaque original y los términos de garantía informados por cada distribuidor.",
      },
    ],
  },
  "Contenedores y estuches": {
    intro:
      "Al comparar opciones de almacenamiento y estuches, revisa el tipo de cierre, la capacidad informada y las dimensiones declaradas.",
    note:
      "Comprueba el volumen útil y los materiales de sellado especificados en cada ficha técnica.",
    criteria: [
      {
        title: "Capacidad declarada",
        desc: "Verifica el volumen en mililitros o gramos informado por el fabricante en la ficha técnica del producto.",
      },
      {
        title: "Cierre y sellado informado",
        desc: "Comprueba las características de cierre hermético o tipo de protección informadas para el contenedor o estuche.",
      },
      {
        title: "Formato y dimensiones",
        desc: "Revisa si el artículo corresponde a frasco, estuche portátil o contenedor individual según la descripción del growshop.",
      },
    ],
  },
  "Bandejas y ceniceros": {
    intro:
      "Para comparar bandejas y ceniceros entre tiendas, revisa el material informado, las dimensiones declaradas y los complementos de la ficha.",
    note:
      "Comprueba el tamaño exacto informado en la tienda para asegurar que se ajuste a tus requerimientos de espacio.",
    criteria: [
      {
        title: "Dimensiones informadas",
        desc: "Verifica el largo y ancho declarados por la marca para comparar modelos que correspondan a la misma escala.",
      },
      {
        title: "Material declarado",
        desc: "Comprueba si la ficha indica metal, cerámica u otro material base informado por el fabricante.",
      },
      {
        title: "Accesorios complementarios",
        desc: "Revisa si el modelo declara tapas, soportes u otros elementos adicionales incluidos en el precio informado.",
      },
    ],
  },
  "Filtros y boquillas": {
    intro:
      "Al contrastar ofertas de filtros y boquillas, revisa el material informado por la marca, el formato de presentación y las unidades declaradas.",
    note:
      "Comprueba la cantidad de unidades por empaque informada en cada tienda para calcular el valor unitario de la oferta.",
    criteria: [
      {
        title: "Material declarado",
        desc: "Verifica si la ficha técnica especifica cartón, vidrio u otro compuesto informado por la marca.",
      },
      {
        title: "Formato informado",
        desc: "Comprueba si corresponden a boquillas pre-roladas o tips planos para armar según la descripción de la tienda.",
      },
      {
        title: "Cantidad por empaque",
        desc: "Revisa el número exacto de unidades o librillos incluidos en la oferta declarada por el comercio.",
      },
    ],
  },
  "Encendedores y sopletes": {
    intro:
      "Al comparar encendedores y sopletes, revisa el tipo de encendido declarado, el sistema de recarga y los mecanismos informados.",
    note:
      "Comprueba las especificaciones de recarga y las condiciones de entrega informadas por cada comercio.",
    criteria: [
      {
        title: "Tipo de encendido informado",
        desc: "Verifica si la ficha declara llama tradicional, sistema de soplete o modalidades de encendido específicas.",
      },
      {
        title: "Recarga y mecanismo",
        desc: "Comprueba si el artículo declara válvula de recarga o formato no recargable según la ficha de producto.",
      },
      {
        title: "Regulación de intensidad",
        desc: "Revisa si el modelo informado cuenta con control de flujo regulable o seguros declarados por el fabricante.",
      },
    ],
  },
  "Repuestos para bongs y vaporizadores": {
    intro:
      "Para comparar repuestos, la compatibilidad declarada con la marca y modelo original es el criterio principal a contrastar.",
    note:
      "Comprueba las medidas declaradas y la pieza exacta antes de realizar el pedido en el growshop seleccionado.",
    criteria: [
      {
        title: "Compatibilidad declarada",
        desc: "Verifica que la ficha técnica señale compatibilidad expresa con el modelo o dispositivo que posees.",
      },
      {
        title: "Medidas y especificaciones",
        desc: "Comprueba las dimensiones, calibres o especificaciones de acople declaradas por el vendedor.",
      },
      {
        title: "Unidades en empaque",
        desc: "Revisa si el precio corresponde a una pieza individual o a un paquete con múltiples unidades de repuesto.",
      },
    ],
  },
  "Accesorios de extraccion": {
    intro:
      "Al comparar accesorios de extracción, contrasta el material (cuarzo, borosilicato, silicona o titanio), el calibre del acople y el ángulo declarado.",
    note:
      "Confirma que el diámetro (14mm o 18mm), el género del conector (macho/hembra) y el ángulo (45° o 90°) calcen con tu equipo.",
    criteria: [
      {
        title: "Material y resistencia térmica",
        desc: "Verifica si la pieza es de cuarzo, vidrio borosilicato, titanio o silicona de grado alimenticio según la ficha.",
      },
      {
        title: "Calibre y ángulo de acople",
        desc: "Comprueba medidas exactas (10mm, 14mm o 18mm) y ángulo (45° o 90°) antes de comparar precios entre tiendas.",
      },
      {
        title: "Piezas incluidas",
        desc: "Revisa si el precio corresponde solo al banger/herramienta o incluye carb cap, terp pearls o contenedor.",
      },
    ],
  },
  "Conos y blunts": {
    intro:
      "Al comparar conos pre-enrolados y blunts, revisa el formato (1 1/4 o King Size), el material del papel o wrap y la cantidad exacta de unidades por sobre.",
    note:
      "Verifica si la publicación corresponde a un sobre individual o a un display/caja de múltiples unidades antes de comparar.",
    criteria: [
      {
        title: "Cantidad por sobre o pack",
        desc: "Compara siempre sobre el mismo número de conos o wraps incluidos (por ejemplo, 2u, 3u, 6u o tubos múltiples).",
      },
      {
        title: "Tamaño y boquilla",
        desc: "Verifica si el formato es 1 1/4, King Size o Lean y si incluye filtro integrado según la descripción.",
      },
      {
        title: "Composición y sabor",
        desc: "Comprueba si corresponde a cáñamo sin blanquear, celulosa o wraps aromatizados y si coincide exactamente entre tiendas.",
      },
    ],
  },
  "Vaporizadores de extractos": {
    intro:
      "Al comparar vaporizadores de extractos y e-rigs, contrasta el tipo de atomizador, el control de temperatura y los accesorios incluidos en la caja.",
    note:
      "Revisa la versión exacta del modelo y la disponibilidad de repuestos o cámaras compatibles en tiendas chilenas.",
    criteria: [
      {
        title: "Cámara y elemento calefactor",
        desc: "Comprueba si utiliza cámara cerámica, cuarzo o bobina reemplazable y si existen repuestos compatibles.",
      },
      {
        title: "Batería y carga",
        desc: "Verifica la capacidad declarada, el puerto de carga (USB-C) y los perfiles de temperatura disponibles.",
      },
      {
        title: "Contenido del kit",
        desc: "Confirma si la oferta incluye estuche, herramienta dabber, cámaras extra o bubbler de vidrio.",
      },
    ],
  },
};

const DEFAULT_CATEGORY_GUIDE: CategoryGuide = {
  intro:
    "Al comparar artículos en esta categoría, revisa las especificaciones técnicas declaradas, los formatos y las unidades informadas por cada tienda.",
  note:
    "Los precios y la disponibilidad corresponden al último registro capturado en cada tienda chilena.",
  criteria: [
    {
      title: "Identidad del modelo",
      desc: "Verifica que el modelo y la variante declarada correspondan exactamente al mismo artículo.",
    },
    {
      title: "Especificaciones declaradas",
      desc: "Comprueba medidas, materiales o unidades informadas en la ficha técnica antes de comprar.",
    },
    {
      title: "Condiciones de tienda",
      desc: "Revisa las políticas de despacho y entrega informadas por el comercio correspondiente.",
    },
  ],
};

export function CatalogSeoContent({ type, title, page, offers }: CatalogSeoContentProps) {
  // Evitar contenido duplicado en páginas paginadas (página 2 en adelante)
  if (page > 1) {
    return null;
  }

  if (type === "category") {
    const guide = CATEGORY_GUIDES[title] ?? DEFAULT_CATEGORY_GUIDE;

    return (
      <section
        aria-labelledby="guia-compra-heading"
        className="mt-12 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0c0c10] p-6 sm:p-8"
      >
        <div className="max-w-3xl">
          <h2
            id="guia-compra-heading"
            className="text-lg sm:text-xl font-extrabold font-display tracking-tight text-[#09090b] dark:text-white"
          >
            Guía para comparar {formatCategoryDisplayName(title).toLowerCase()} en Chile
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-white/65">
            {guide.intro}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-white/65">
            {guide.note}
          </p>

          <h3 className="mt-6 text-xs font-mono font-bold uppercase tracking-wider text-zinc-700 dark:text-white/75">
            Criterios clave para comparar
          </h3>
          <ul className="mt-3 space-y-2.5 text-sm text-zinc-600 dark:text-white/65">
            {guide.criteria.map((item) => (
              <li key={item.title} className="flex items-start gap-2.5">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                <span>
                  <strong className="font-semibold text-[#09090b] dark:text-white">
                    {item.title}:
                  </strong>{" "}
                  {item.desc}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
  }

  // Brand landing guide
  const presentCategories = Array.from(
    new Set(
      (offers ?? [])
        .map((offer) => offer.category)
        .filter((cat): cat is string => typeof cat === "string" && isPublicCatalogCategory(cat)),
    ),
  ).sort();

  return (
    <section
      aria-labelledby="guia-compra-heading"
      className="mt-12 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0c0c10] p-6 sm:p-8"
    >
      <div className="max-w-3xl">
        <h2
          id="guia-compra-heading"
          className="text-lg sm:text-xl font-extrabold font-display tracking-tight text-[#09090b] dark:text-white"
        >
          Cómo comparar productos {title} entre growshops
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-white/65">
          Para comparar productos de la marca {title}, revisa ofertas que compartan exactamente el
          mismo modelo, variante y cantidad por empaque informada. Los valores y condiciones de
          despacho varían según cada tienda en Chile.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-white/65">
          La disponibilidad informada es referencial según el último registro capturado en cada tienda.
          Te recomendamos confirmar stock y tiempos de entrega en el growshop antes de realizar tu compra.
        </p>

        <h3 className="mt-6 text-xs font-mono font-bold uppercase tracking-wider text-zinc-700 dark:text-white/75">
          Recomendaciones de comparación
        </h3>
        <ul className="mt-3 space-y-2.5 text-sm text-zinc-600 dark:text-white/65">
          <li className="flex items-start gap-2.5">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
            <span>
              <strong className="font-semibold text-[#09090b] dark:text-white">
                Identidad del modelo:
              </strong>{" "}
              Verifica medidas, líneas o ediciones informadas por {title} para asegurar una comparación equivalente.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
            <span>
              <strong className="font-semibold text-[#09090b] dark:text-white">
                Contenido del empaque:
              </strong>{" "}
              Distingue entre compras unitarias y presentaciones múltiples para evaluar el costo unitario informado.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
            <span>
              <strong className="font-semibold text-[#09090b] dark:text-white">
                Disponibilidad y despacho:
              </strong>{" "}
              Revisa las condiciones de entrega informadas por cada comercio antes de decidir.
            </span>
          </li>
        </ul>

        {presentCategories.length > 0 ? (
          <div className="mt-6 border-t border-black/10 dark:border-white/10 pt-5">
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-zinc-700 dark:text-white/75">
              Categorías de los productos mostrados
            </h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {presentCategories.map((cat) => (
                <Link
                  key={cat}
                  href={categoryLandingPath(cat)}
                  className="rounded-xl border border-black/10 dark:border-white/10 bg-[#f6f6f3] dark:bg-[#14141a] px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-white/80 hover:border-accent hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                  {formatCategoryDisplayName(cat)}
                </Link>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
