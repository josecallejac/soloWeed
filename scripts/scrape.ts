import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { load } from "cheerio";
import { decodeHtmlEntities } from "../src/lib/format";
import { BRAND_ALIASES, KNOWN_BRAND_PHRASES } from "../src/lib/matching-constants";
import { Prisma } from "@prisma/client";
import { prisma } from "../src/lib/prisma";

export type StoreConfig = {
  slug: string;
  name: string;
  baseUrl: string;
  platform: string;
  sitemapUrls: string[];
  categoryUrls: string[];
  seedUrls?: string[];
};

export type ScrapedOffer = {
  url: string;
  sourceId?: string;
  sku?: string;
  ean?: string;
  title: string;
  normalizedTitle: string;
  brand?: string;
  brandKey?: string;
  category: string;
  sourceCategory?: string;
  description?: string;
  imageUrl?: string;
  price: number;
  originalPrice?: number;
  currency: string;
  inStock: boolean;
  availability?: string;
};

export type ScrapeMode = "discover" | "weekly";

export type ScrapeRunOptions = {
  mode?: ScrapeMode;
  storeSlugs?: string[];
};

// El límite representa fichas/páginas visitadas, no ofertas. En Jumpseller una
// sola ficha puede producir muchas variantes y antes consumía todo el cupo.
const MAX_PAGES_PER_STORE = Number(process.env.SCRAPE_LIMIT_PER_STORE ?? 35);
const MAX_CANDIDATES_PER_STORE = MAX_PAGES_PER_STORE * 12;
const MAX_DISCOVERY_PAGES_PER_STORE = Math.max(20, MAX_PAGES_PER_STORE * 2);
const REQUEST_DELAY_MS = Number(process.env.SCRAPE_DELAY_MS ?? 350);
const REQUEST_TIMEOUT_MS = Number(process.env.SCRAPE_TIMEOUT_MS ?? 20_000);
const REFRESH_LIMIT = Number(process.env.REFRESH_LIMIT ?? 0);
const configuredStoreConcurrency = Number(process.env.SCRAPE_STORE_CONCURRENCY ?? 3);
export const STORE_CONCURRENCY = Number.isFinite(configuredStoreConcurrency)
  ? Math.max(1, Math.min(6, Math.floor(configuredStoreConcurrency)))
  : 3;
const configuredSaveBatchSize = Number(process.env.SCRAPE_SAVE_BATCH_SIZE ?? 100);
export const SAVE_BATCH_SIZE = Number.isFinite(configuredSaveBatchSize)
  ? Math.max(1, Math.min(500, Math.floor(configuredSaveBatchSize)))
  : 100;
const STORE_FILTER = new Set(
  (process.env.SCRAPE_STORES ?? "")
    .split(",")
    .map((store) => store.trim())
    .filter(Boolean),
);

const CATEGORY_FILTER = new Set(
  (process.env.SCRAPE_CATEGORIES ?? "")
    .split(",")
    .map((cat) => cat.trim())
    .filter(Boolean),
);

export const STORES: StoreConfig[] = [
  {
    slug: "astrogrowshop",
    name: "Astro Growshop",
    baseUrl: "https://astrogrowshop.cl",
    platform: "Jumpseller",
    sitemapUrls: ["https://astrogrowshop.cl/sitemap_1.xml"],
    categoryUrls: [
      "https://astrogrowshop.cl/parafernalia",
      "https://astrogrowshop.cl/bongs",
      "https://astrogrowshop.cl/pipas",
      "https://astrogrowshop.cl/moledores",
      "https://astrogrowshop.cl/moledores?page=2",
      "https://astrogrowshop.cl/moledores/plasticos",
      "https://astrogrowshop.cl/moledores/aluminio",
      "https://astrogrowshop.cl/moledores/ceramicos-1",
      "https://astrogrowshop.cl/enrolado",
      "https://astrogrowshop.cl/enrolado/papelillos",
      "https://astrogrowshop.cl/accesorios-extraccion",
      "https://astrogrowshop.cl/contenedores",
      "https://astrogrowshop.cl/repuestos-bongs",
      "https://astrogrowshop.cl/encendedores",
      "https://astrogrowshop.cl/limpieza",
      "https://astrogrowshop.cl/vaporizadores",
      "https://astrogrowshop.cl/herbales",
      "https://astrogrowshop.cl/accesorios-vaporizadores",
      "https://astrogrowshop.cl/kits-parafernalia",
      "https://astrogrowshop.cl/bolsos-y-estuches",
    ],
    seedUrls: [
      "https://astrogrowshop.cl/moledor-plastico-3-partes-bulldog",
      "https://astrogrowshop.cl/moledor-plastico-reforzado-xl-storz-bickel",
      "https://astrogrowshop.cl/grinder-ecologico-galaxy",
      "https://astrogrowshop.cl/ceramics-grinder-galaxy",
      "https://astrogrowshop.cl/ceramics-pocket-grinder-galaxy",
      "https://astrogrowshop.cl/moledor-quartz-grinder-galaxy",
      "https://astrogrowshop.cl/moledor-6cm-slx",
      "https://astrogrowshop.cl/heavy-gear-cabo",
      "https://astrogrowshop.cl/pipa-silicona-pocket-travel-top-smoke",
      "https://astrogrowshop.cl/hitter-signature-calvo-glass",
    ],
  },
  {
    slug: "fumetas",
    name: "Fumetas",
    baseUrl: "https://fumetas.cl",
    platform: "Jumpseller",
    sitemapUrls: ["https://fumetas.cl/sitemap_1.xml"],
    categoryUrls: [
      "https://fumetas.cl/smokeshop/papeleria/papelillos",
      "https://fumetas.cl/smokeshop/papeleria/boquillas",
      "https://fumetas.cl/marcas/ocb",
      "https://fumetas.cl/bongs",
      "https://fumetas.cl/pipas",
      "https://fumetas.cl/moledores",
      "https://fumetas.cl/moledores?page=2",
      "https://fumetas.cl/smokeshop",
      "https://fumetas.cl/smokeshop/papeleria",
      "https://fumetas.cl/blunts",
      "https://fumetas.cl/smokeshop/bongs-y-pipas/quemadores",
      "https://fumetas.cl/limpia-bong/pipa",
      "https://fumetas.cl/contenedores",
      "https://fumetas.cl/atrapacenizas",
      "https://fumetas.cl/vaporizacion",
      "https://fumetas.cl/vaporizadores",
      "https://fumetas.cl/vaporizacion/accesorios",
      "https://fumetas.cl/marcas/storz-bickel",
      "https://fumetas.cl/marcas/bonglab",
      "https://fumetas.cl/marcas/pax",
      "https://fumetas.cl/marcas/dynavap",
    ],
    seedUrls: [
      "https://fumetas.cl/moledor-plastico-bulldog-3-partes",
      "https://fumetas.cl/moledor-galaxy-aluminio-63mm",
      "https://fumetas.cl/moledor-galaxy-ceramico-60mm",
      "https://fumetas.cl/moledor-slx-60mm",
      "https://fumetas.cl/pmg-pipa-karma-9cm",
      "https://fumetas.cl/pmg-pipa-kazili-12cm",
      "https://fumetas.cl/pmg-pipa-kuban-11cm",
      "https://fumetas.cl/pmg-konjurer",
      "https://fumetas.cl/bonglab-american-hitter",
    ],
  },
  {
    slug: "piranha",
    name: "Piranha",
    baseUrl: "https://piranha.cl",
    platform: "PrestaShop",
    sitemapUrls: ["https://piranha.cl/1_index_sitemap.xml"],
    categoryUrls: [
      "https://piranha.cl/325-papelillos?resultsPerPage=9999999",
      "https://piranha.cl/1296-ocb",
      "https://piranha.cl/1298-raw",
      "https://piranha.cl/1295-gizeh",
      "https://piranha.cl/1360-blazy-susan?resultsPerPage=9999999",
      "https://piranha.cl/326-boquillas-y-pre-enrolados?resultsPerPage=9999999",
      "https://piranha.cl/330-blunts",
      "https://piranha.cl/338-moledores?resultsPerPage=9999999",
      "https://piranha.cl/1260-galaxy?resultsPerPage=9999999",
      "https://piranha.cl/589-grav?resultsPerPage=9999999",
      "https://piranha.cl/613-calvo?resultsPerPage=9999999",
      "https://piranha.cl/1323-slx?resultsPerPage=9999999",
      "https://piranha.cl/1309-the-bulldog-amsterdam?resultsPerPage=9999999",
      "https://piranha.cl/329-contenedores-transporte?resultsPerPage=9999999",
      "https://piranha.cl/881-bongs?resultsPerPage=9999999",
      "https://piranha.cl/324-pipas?resultsPerPage=9999999",
      "https://piranha.cl/606-piecemaker?resultsPerPage=9999999",
      "https://piranha.cl/brand/133-formula-secreta",
      "https://piranha.cl/brand/194-thievery-industrial-solution",
      "https://piranha.cl/brand/118-clean-me-detox",
      "https://piranha.cl/brand/93-can-detox",
      // Piranha renumero sus paginas /brand/: los IDs antiguos de
      // storz-bickel/bonglab/pax/calvo redirigen a otras marcas o a 404.
      // Sus productos se cubren via sitemap y categorias numeradas.
      "https://piranha.cl/205-parafernalia",
      "https://piranha.cl/1293-tabaqueria",
      "https://piranha.cl/327-encendedores?resultsPerPage=9999999",
      "https://piranha.cl/328-bandejas-ceniceros?resultsPerPage=9999999",
      "https://piranha.cl/206-vaporx?resultsPerPage=9999999",
      "https://piranha.cl/306-vaporizadores-hierbas-secas?resultsPerPage=9999999",
      "https://piranha.cl/1375-accesorios-vaporizadores?resultsPerPage=9999999",
    ],
    seedUrls: [
      "https://piranha.cl/inicio/223/moledor-plastico-bulldog.html",
      "https://piranha.cl/inicio/7835/moledor-plastico-xl-storz-bickel-9cm-3-partes.html",
      "https://piranha.cl/inicio/6108/moledor-lightning-aluminio-6cm-4-partes-color-a-eleccion.html",
      "https://piranha.cl/inicio/7313/moledor-ceramico-galaxy-pocket-grinder-55cm-4-partes-color-a-eleccion.html",
      "https://piranha.cl/inicio/777/pipa-kazili-piecemaker-color-aleatorio.html",
      "https://piranha.cl/inicio/778/pipa-konjurer-piecemaker-color-a-eleccion.html",
      "https://piranha.cl/inicio/1913/pipa-karma-piecemaker-color-aleatorio.html",
      "https://piranha.cl/inicio/7456/cabo-heavy-gear-20mm-clearblack.html",
    ],
  },
  {
    slug: "growbarato",
    name: "GrowBarato Chile",
    baseUrl: "https://www.growbaratochile.cl",
    platform: "PrestaShop",
    sitemapUrls: ["https://www.growbaratochile.cl/1_index_sitemap.xml"],
    categoryUrls: [
      "https://www.growbaratochile.cl/ocb/",
      "https://www.growbaratochile.cl/papelillos/",
      "https://www.growbaratochile.cl/papel-de-celulosa/",
      "https://www.growbaratochile.cl/raw/",
      "https://www.growbaratochile.cl/articulos-para-el-fumador/",
      "https://www.growbaratochile.cl/moledores/",
      "https://www.growbaratochile.cl/pipas-bongs-y-cachimbas/",
      "https://www.growbaratochile.cl/pipas/",
      "https://www.growbaratochile.cl/pipas-de-agua/",
      "https://www.growbaratochile.cl/bongs-de-pyrex/",
      "https://www.growbaratochile.cl/bongs-de-silicona/",
      "https://www.growbaratochile.cl/quemadores-para-bong/",
      "https://www.growbaratochile.cl/cabo/",
      "https://www.growbaratochile.cl/parafernalia/",
      "https://www.growbaratochile.cl/bho-extracciones/",
      "https://www.growbaratochile.cl/vaporizadores/",
      "https://www.growbaratochile.cl/vaporizadores-volcano/",
      "https://www.growbaratochile.cl/vaporizadores-da-vinci/",
      "https://www.growbaratochile.cl/encendedores/",
      "https://www.growbaratochile.cl/encendedores-clipper/",
      "https://www.growbaratochile.cl/encendedores-ronson/",
      "https://www.growbaratochile.cl/ceniceros/",
      "https://www.growbaratochile.cl/bandejas/",
      "https://www.growbaratochile.cl/blunts/",
      "https://www.growbaratochile.cl/filtros-de-carbon/",
      "https://www.growbaratochile.cl/ocultacion/",
      "https://www.growbaratochile.cl/despues-de-la-cosecha/",
      "https://www.growbaratochile.cl/bonglab/",
      "https://www.growbaratochile.cl/ozeta/",
      "https://www.growbaratochile.cl/blazy-susan/",
      "https://www.growbaratochile.cl/galaxy/",
    ],
    seedUrls: [
      "https://www.growbaratochile.cl/moledores/moledor-metalico-lion-rolling-circus.html",
      "https://www.growbaratochile.cl/pipas/pipa-piece-maker-karma-pequena.html",
      "https://www.growbaratochile.cl/pipas/pipa-piece-maker-kalizi.html",
      "https://www.growbaratochile.cl/pipas/pipa-de-silicona-alargada.html",
      "https://www.growbaratochile.cl/pipas/pipa-silicona-llavero.html",
      "https://www.growbaratochile.cl/cabo/cabo-heavy-hitter-pyrex.html",
    ],
  },
  {
    slug: "kushbreak",
    name: "Kushbreak",
    baseUrl: "https://www.kushbreak.cl",
    platform: "Jumpseller",
    sitemapUrls: ["https://www.kushbreak.cl/sitemap.xml"],
    categoryUrls: [
      "https://www.kushbreak.cl/naturalglass-bong-vidrio-borosilicato/bongs",
      "https://www.kushbreak.cl/pipas-mano-vidrio-metal-fumar",
      "https://www.kushbreak.cl/moledores-grinders-cannabis-aluminio",
      "https://www.kushbreak.cl/papeleria-papelillos-enrolar",
      "https://www.kushbreak.cl/papeleria-papelillos-enrolar/papelillos",
      "https://www.kushbreak.cl/papeleria-papelillos-enrolar/conos",
      "https://www.kushbreak.cl/papeleria-papelillos-enrolar/papelillos/filtros-y-boquillas",
      "https://www.kushbreak.cl/fuego-mecha-hempwick-encendedor",
      "https://www.kushbreak.cl/contenedores-bolsos-hermeticos-olor-cannabis",
      "https://www.kushbreak.cl/bandejas-enrolar",
      "https://www.kushbreak.cl/vaporizadores-cannabis-hierbas-extractos",
      "https://www.kushbreak.cl/vaporizadores-cannabis-hierbas-extractos/vaporizadores-de-concentrados",
      "https://www.kushbreak.cl/vaporizadores-cannabis-hierbas-extractos/vaporizadores-de-aceites",
      "https://www.kushbreak.cl/vaporizadores-cannabis-hierbas-extractos/vaporizadores-de-hierbas",
      "https://www.kushbreak.cl/extracciones",
      // Categorias y paginas de marca que el diagnostico de cobertura
      // (diagnose-store-coverage.ts, 2026-07-21) encontro en su sitemap sin
      // configurar. Desde una categoria el filtro ve URL + texto del enlace,
      // que es mas senal que la URL sola.
      "https://www.kushbreak.cl/bongs-vidrio-borosilicato",
      "https://www.kushbreak.cl/grav-labs-pipas",
      "https://www.kushbreak.cl/pesa-gramera-digital-gramos-cannabis",
      "https://www.kushbreak.cl/contenedores-hermeticos-vacio-cannabis/boveda-inc",
      "https://www.kushbreak.cl/contenedores-hermeticos-vacio-cannabis/cvault",
      "https://www.kushbreak.cl/moledores-grinders-cannabis-aluminio/calicrusher",
      "https://www.kushbreak.cl/moledores-grinders-cannabis-aluminio/santacruz-shredder",
      "https://www.kushbreak.cl/moledores-grinders-cannabis-aluminio/kannastor",
      "https://www.kushbreak.cl/papeleria-papelillos-enrolar/kingpalm",
      "https://www.kushbreak.cl/papeleria-papelillos-enrolar/khemo-papers",
      "https://www.kushbreak.cl/papeleria/lion-rolling-circus",
      "https://www.kushbreak.cl/papeleria/empire-rolling-papers",
      "https://www.kushbreak.cl/raw-papers-papelillos-tabaqueria",
      "https://www.kushbreak.cl/ocb-papelillos-tabaqueria",
      "https://www.kushbreak.cl/elements-papelillos-tabaqueria",
      "https://www.kushbreak.cl/shine-papers-papelillos-oro",
      "https://www.kushbreak.cl/futurola",
      "https://www.kushbreak.cl/otros-papelillos",
      "https://www.kushbreak.cl/ozeta",
    ],
  },
  {
    slug: "friendlygrow",
    name: "Friendly Grow",
    baseUrl: "https://www.friendlygrow.cl",
    platform: "Jumpseller",
    sitemapUrls: ["https://www.friendlygrow.cl/sitemap_1.xml"],
    categoryUrls: [
      "https://www.friendlygrow.cl/parafernalia",
      "https://www.friendlygrow.cl/moledores",
      "https://www.friendlygrow.cl/parafernalia/equipamiento",
      "https://www.friendlygrow.cl/accesorios/nectar-collector",
      "https://www.friendlygrow.cl/parafernalia/silicona",
      "https://www.friendlygrow.cl/parafernalia/contenedores",
      "https://www.friendlygrow.cl/pipas-silicona",
      "https://www.friendlygrow.cl/bongs-silicona",
      "https://www.friendlygrow.cl/parafernalia/pyrex",
      "https://www.friendlygrow.cl/parafernalia/pyrex/pipas-pyrex",
      "https://www.friendlygrow.cl/bongs-pyrex",
      "https://www.friendlygrow.cl/parafernalia/pyrex/percoladores-pyrex",
      "https://www.friendlygrow.cl/parafernalia/pyrex/quemadores-pyrex",
      "https://www.friendlygrow.cl/papeleria",
      "https://www.friendlygrow.cl/contenedores",
      "https://www.friendlygrow.cl/vaporizadores-1",
      "https://www.friendlygrow.cl/vaporizadores-de-extracciones",
      "https://www.friendlygrow.cl/vaporizadores-herbales",
      "https://www.friendlygrow.cl/accesorios-vaporizadores-1",
      "https://www.friendlygrow.cl/baterias",
      "https://www.friendlygrow.cl/baterias/baterias-hilo-510",
      "https://www.friendlygrow.cl/baterias-incognito/discretas",
      "https://www.friendlygrow.cl/cigarros-electronicos",
      "https://www.friendlygrow.cl/vaporizadores-desechables",
      "https://www.friendlygrow.cl/cigarros-electronicos/vaporizadores-recargables",
      "https://www.friendlygrow.cl/cigarros-electronicos/liquidos",
    ],
  },
];

const SEEDED_CANDIDATE_URLS = new Set(STORES.flatMap((store) => store.seedUrls ?? []));

const DISALLOWED_PATH_PARTS = [
  "/admin",
  "/cart",
  "/carrito",
  "/checkout",
  "/customer",
  "/mi-cuenta",
  "/autenticacion",
  "/search",
  "/buscar",
  "/api",
  "/content/",
  "/blog",
  "/contact",
  "/formulario-de-contacto",
  "/brands",
  "/marca/",
  "/marcas/",
  "/wishlist",
  "/wishlists",
];

const CANDIDATE_KEYWORDS = [
  "bong",
  "bubbler",
  "beaker",
  "rig",
  "pipa",
  "hitter",
  "chillum",
  "moledor",
  "grinder",
  "papelillo",
  "papelillos",
  "rolling",
  "raw",
  "ocb",
  "gizeh",
  "elements",
  "boquilla",
  "boquillas",
  "tip",
  "tips",
  "filtro",
  "filtros",
  "cono",
  "conos",
  "blunt",
  "wrap",
  "encendedor",
  "clipper",
  "soplete",
  "torch",
  "butano",
  "zippo",
  "bandeja",
  "tray",
  "cenicero",
  "contenedor",
  "container",
  "estuche",
  "anti-olor",
  "antiolor",
  "stash",
  "jar",
  "ocultacion",
  "limpia",
  "limpieza",
  "cleaner",
  "escobilla",
  "quemador",
  "bowl",
  "difusor",
  "atrapa",
  "banger",
  "dabber",
  "vaporizador",
  "vaporizer",
  "storz",
  "bickel",
  "dynavap",
  "davinci",
  "pax",
  "arizer",
  "xvape",
  "fenix",
  "herbva",
  "veazy",
  "volcano",
  "mighty",
  "crafty",
  "bonglab",
  "galaxy",
  "ozeta",
  // Tipos de producto que faltaban y dejaban fuera parafernalia entera
  // (diagnostico de cobertura del 2026-07-21: 530 URLs del sitemap de Kushbreak
  // nunca se visitaban porque su slug no contenia ninguna palabra de esta lista
  // ni una marca conocida). Son categorias que el catalogo YA tiene.
  "pesa",
  "gramera",
  "balanza",
  "humedad",
  "malla",
  "micron",
  "rosin",
  "prensa",
  "kief",
  "alcohol",
  "isopropilico",
  "lupa",
  "mecha",
  "hempwick",
  "cannagar",
  "screen",
  "terp",
  "nectar",
  "bateria",
  // "pipa" ya estaba; las tiendas que titulan en ingles usan "pipe".
  "pipe",
];

// Fuente unica en src/lib/matching-constants.ts; "pmg" se agrega aqui porque
// solo aparece en URLs/titulos scrapeados y se resuelve a piecemaker via alias.
const CANDIDATE_BRAND_PHRASES = [...KNOWN_BRAND_PHRASES, "pmg"];

const CANDIDATE_SIGNATURE_STOP_WORDS = new Set([
  "a",
  "aleatoria",
  "aleatorio",
  "aprox",
  "aproximado",
  "bandeja",
  "bandejas",
  "blunt",
  "blunts",
  "bong",
  "bongs",
  "bolso",
  "boquilla",
  "boquillas",
  "butano",
  "cenicero",
  "ceniceros",
  "cm",
  "color",
  "colores",
  "con",
  "cono",
  "conos",
  "container",
  "contenedor",
  "contenedores",
  "de",
  "del",
  "diseno",
  "el",
  "eleccion",
  "encendedor",
  "encendedores",
  "estuche",
  "filtro",
  "filtros",
  "g",
  "gr",
  "grinder",
  "king",
  "la",
  "las",
  "limpia",
  "limpieza",
  "los",
  "ml",
  "mm",
  "moledor",
  "moledores",
  "papel",
  "papelillo",
  "papelillos",
  "para",
  "paper",
  "parte",
  "partes",
  "pipa",
  "pipas",
  "pieza",
  "piezas",
  "piso",
  "pisos",
  "rolling",
  "size",
  "slim",
  "soplete",
  "the",
  "tip",
  "tips",
  "torch",
  "tray",
  "1u",
  "1un",
  "1und",
  "u",
  "ud",
  "un",
  "und",
  "unidad",
  "vaporizador",
  "vaporizadores",
  "vaporizer",
  "variado",
  "variados",
  "variedad",
  "variedades",
  "wrap",
  "x",
  "y",
]);

const CANDIDATE_BULK_OR_KIT_TERMS = [
  "a-eleccion",
  "color-a-eleccion",
  "color-aleatorio",
  "diseno-aleatorio",
  "display",
  "flavour",
  "kit",
  "metros",
  "pack",
  "roll",
  "rollo",
  "sabor",
  "50-ud",
  "50u",
];

const CANDIDATE_LOW_VALUE_VAPE_TERMS = [
  "cartridge",
  "cartucho",
  "desechable",
  "e-liquid",
  "eliquid",
  "liquid",
  "nexbar",
  "nicotina",
  "puff",
];

const EXCLUDED_PRODUCT_TERMS = [
  "semilla",
  "seed",
  // Bancos de semillas y formato de venta de geneticas (Auto X1/X3): los
  // titulos de semillas no siempre dicen "semilla" (ej. "Original Ak Auto
  // -Fast Buds (X3/X1)").
  "fast buds",
  "dutch passion",
  "auto x1",
  "auto x3",
  "fertiliz",
  "sustrato",
  "maceta",
  "carpa",
  "indoor",
  "panel led",
  "amplolleta",
  "ampolleta",
  "balastro",
  "reflector",
  "plaga",
  "espora",
  "lubricante",
  "condon",
  "masturbador",
  "vibrador",
  "dildo",
  "gomita",
  "snack",
  "bebida",
  // Fertilizantes y aditivos de cultivo que no dicen "fertilizante" en el
  // titulo (se colarian ahora que el descubrimiento es mas amplio).
  "advanced nutrients",
  "ata organics",
  // Test de drogas y afines: no son parafernalia. "screeny weeny" entraba por
  // la keyword "screen" (de los screen kit de moledor).
  //
  // r53 (27 jul 2026): "detox" salio de esta lista por decision del usuario. Era
  // demasiado ancho: dejaba fuera el Kleaner (spray limpiador de saliva que
  // venden 4 de las 6 tiendas y que ya estaba curado en P10764), y encima lo
  // hacia de forma inconsistente -- la oferta de GrowBarato pasaba solo porque su
  // titulo dice "Limpiador de Toxinas" sin la palabra "detox". Los productos que
  // esta regla si queria dejar fuera se nombran ahora de forma directa: eran los
  // CleanU, que ademas se estaban colando igual porque ninguno dice "orina".
  "orina",
  "screeny weeny",
  "screenurin",
  "urine",
  "protesis",
  // Secado/curado de cosecha (cultivo) y servicios, no productos.
  "secador",
  "servicio prensa",
];

/**
 * Terminos de comestible que NO excluyen si el producto es parafernalia con ese
 * SABOR. Misma clase de bug que "tabaco" (r42): "chocolate" estaba en la lista
 * general y dejaba fuera el "HempWrap Chocolate Lion Rolling Circus", que es un
 * blunt wrap, no un comestible.
 */
const FLAVOUR_TERMS = ["chocolate"];
const PARAPHERNALIA_FLAVOUR_CONTEXT = [
  "wrap",
  "blunt",
  "papelillo",
  "papel",
  "cono",
  "hemp",
  "cigarrillo",
  "filtro",
  "boquilla",
];

/**
 * Terminos de cultivo que NO excluyen cuando nombran el DISENO estampado en una
 * pieza de parafernalia. Misma clase de bug que "tabaco" (r42) y "chocolate":
 * "hongos" estaba en la lista general y dejaba fuera el "Soulblime Contenedor
 * tapa deslizable - Disenos - Hongos", que es una cajita metalica. La prueba de
 * que era inconsistente: su variante hermana "Fungi" si pasaba el filtro.
 *
 * El cultivo real de hongos (kits, esporas, micelio) no trae ninguna de estas
 * palabras de contexto, y "espora" sigue excluyendo por su cuenta.
 */
const DESIGN_TERMS = ["hongos"];
const PARAPHERNALIA_DESIGN_CONTEXT = [
  "diseno",
  "disenos",
  "contenedor",
  "caja",
  "cajita",
  "bandeja",
  "estuche",
  "moledor",
  "grinder",
  "papelillo",
  "papel",
  "cono",
  "filtro",
  "boquilla",
  "pipa",
  "bong",
  "cenicero",
  "mouse pad",
  "mousepad",
];

/**
 * Terminos que solo excluyen si aparecen en el TITULO, no en la URL ni en la
 * categoria de origen.
 *
 * "tabaco": Kushbreak etiqueta sus papelillos/filtros con "tabaco" en el slug
 * (papelillos-ocb-bamboo-1-1/4-tabaco), asi que mirarlo en la URL descartaba
 * parafernalia legitima. De las 15 URLs suyas con "tabaco", 14 son papelillos,
 * filtros, blunt wraps o ceniceros; el unico tabaco real ("Tabaco Stingray
 * Golden Virginia") lo declara en el titulo.
 */
const EXCLUDED_TITLE_TERMS = ["tabaco"];

/**
 * ROPA FUERA DEL CATALOGO (decision del usuario, 29 jul 2026): SoloWeed compara
 * parafernalia, y una polera no lo es. Solo salen las PRENDAS — lo que se viste.
 * Se QUEDAN dentro, porque cumplen funcion de parafernalia: las bolsas y mochilas
 * antiolor (Ozeta, Dime Bags), los llaveros que son pipas, las bandejas y los
 * llaveros-bandeja.
 *
 * Se mide con limite de palabra sobre el TITULO, no sobre titulo+url+categoria: una
 * tienda puede tener una categoria llamada "ropa" con accesorios legitimos dentro.
 *
 * SIETE FALSOS POSITIVOS MEDIDOS antes de fijar esta lista, que por eso NO estan aca.
 * Cuatro salieron del barrido de verificacion final (29 jul), buscando ropa por vias
 * independientes de esta lista — categoria de la tienda, tallas en el titulo y
 * vocabulario textil nuevo — que dio CERO prendas dentro de alcance:
 *   "sujetador" -> en parafernalia es SOPORTE: "Bonglab Sujetador difusor 14mm" (10
 *                  ofertas, una curada en P10530) y "Disco Volador RAW con Sujetador".
 *   "uniforme"  -> aparece en descripciones como "distribucion de calor uniforme"
 *                  (banger Calvo of1410, curado en P10105).
 *   "correa"    -> "Correa para bolsos" de Piranha es accesorio de contenedor.
 *   "bata"      -> como prefijo se come "Batazo", que es un PIN de HighTrip
 *                  (/pin-batazo.html), hermano de Bongazo y Pipazo ya curados.
 * Y los tres originales:
 *   "cap"    -> el peor: 80 ofertas, 21 de ellas CURADAS. En parafernalia "cap" es
 *               TAPA, no gorra: carb cap, Puffco Ball Cap (P10449), Joystick Cap
 *               (P10652), Bubbler Cap (P10643), Cap Strip de Calvo. Para la gorra real
 *               se usa "snapback", que da 1 sola oferta y es ropa.
 *   "short"  -> los "Conos Pre Roll SHORTYS" de Blazy Susan (curados en P5712) y el
 *               blunt wrap "Strawberry SHORTcake" (P10654, vinculado en r59).
 *   "guante" -> "Guantes Para Limpieza X3 - Thievery" es accesorio de limpieza.
 * Terminos con ocurrencias reales al fijarla: polera 112, gorro 21, poleron 19,
 * jockey 16, hoodie 15, calcetines 7, hat 7, traje 4 (RAW Spacesuit), shirt 2,
 * gorra 1, snapback 1.
 *
 * Los cinco productos que al principio quedaban MIXTOS (una oferta dentro y el resto
 * fuera) eran ropa nombrada en INGLES — "Dad Hats", "Pompom Hat", "White Shirt",
 * "Baseball Cap Flat Brim Snapback". Sin "hat", "shirt" y "snapback" esas ofertas se
 * quedaban en alcance y el matching las habria vuelto a curar.
 */
const APPAREL_TERMS = [
  "polera", "poleron", "hoodie", "sudadera", "camiseta", "camisa", "tshirt", "t-shirt",
  "jockey", "gorro", "gorra", "beanie", "sombrero", "visera", "snapback",
  "calcetin", "calcetines", "socks",
  "traje", "chaqueta", "pantalon", "jeans", "vestido", "falda", "pijama", "bikini",
  "zapatilla",
  // Preventivos: hoy dan CERO ocurrencias en las 6 tiendas, pero el usuario pidio que
  // nada de ropa entre, y una prenda nueva no deberia colarse en el proximo scrape.
  // Se comprobo uno por uno que ninguno matchea parafernalia existente.
  "sweater", "jersey", "crewneck", "cardigan", "bomber", "parka", "abrigo", "chaleco",
  "windbreaker", "jogger", "legging", "bandana", "bufanda", "buzo", "overol",
  "apparel", "clothing", "streetwear", "hoody",
];

// Estos exigen PALABRA COMPLETA (admitiendo el plural): como prefijo se comerian
// "hatchet" o cualquier compuesto, y el margen no vale el riesgo.
const APPAREL_WHOLE_WORDS = ["hat", "shirt"];

const APPAREL_RE = new RegExp(
  `\\b(${APPAREL_TERMS.join("|")})|\\b(${APPAREL_WHOLE_WORDS.join("|")})s?\\b`,
  "i",
);

function isApparel(titleOnly: string) {
  return APPAREL_RE.test(titleOnly);
}

const VAPE_EXCLUDED_TERMS = [
  "desechable",
  "puff",
  "nicotina",
  "nexbar",
  "oxbar",
  "p8000",
  "p25000",
  "p28000",
  "svopp",
  "fume pro",
  "wiwi",
  "e-liquid",
  "eliquid",
  "liquid",
  "cartridge",
  "cartucho",
  "wax",
  "resina",
  "extracto",
];

const VAPE_ACCESSORY_TERMS = [
  "almohadilla",
  "almohadillas",
  "bateria",
  "bolsa",
  "bolsas",
  "boquilla",
  "boquillas",
  "chamber",
  "capsula",
  "capsulas",
  "cargador",
  "case",
  "cepillo",
  "charging",
  "cierre",
  "cierres",
  "contenedor",
  "dynakit",
  "enigma box",
  "estuche",
  "filtro",
  "filtros",
  "coil",
  "juego de mallas",
  "malla",
  "mallas",
  "mantenimiento",
  "monodosis",
  "mouthpiece",
  "piezas desgaste",
  "piezas de desgaste",
  "juego de piezas",
  "juego de accesorios",
  "kit de accesorios",
  "porta capsulas",
  "repuesto",
  "resistencia",
  "saber tip",
  "side kit",
  "set tubos",
  "starter set",
  "tubos",
  "unidad de enfriamiento",
  "valvula",
];

const VAPORIZER_REPLACEMENT_CATEGORY = "Repuestos para bongs y vaporizadores";

type FetchContext = {
  cache: Map<string, Promise<string>>;
  requests: number;
  cacheHits: number;
  requestErrors: number;
  requestMs: number;
};

type PageWork = {
  pageUrl: string;
  discover: boolean;
  refreshOfferIds: number[];
  refreshOfferUrls: Set<string>;
};

type StoreRunResult = {
  ok: boolean;
  store: string;
  candidates?: number;
  processedPages?: number;
  saved?: number;
  skipped?: number;
  failed?: number;
  gone?: number;
  reclassified?: number;
  saveBatches?: number;
  requests?: number;
  cacheHits?: number;
  requestMs?: number;
  requestErrors?: number;
  elapsedMs?: number;
};

function createFetchContext(): FetchContext {
  return { cache: new Map(), requests: 0, cacheHits: 0, requestErrors: 0, requestMs: 0 };
}

async function fetchUncachedText(context: FetchContext, url: string) {
  const startedAt = Date.now();
  context.requests += 1;
  try {
    return await fetchText(url);
  } catch (error) {
    context.requestErrors += 1;
    throw error;
  } finally {
    context.requestMs += Date.now() - startedAt;
  }
}

export function evaluateStoreRunOk(stats: {
  processedPages: number;
  saved: number;
  gone: number;
  failed: number;
}) {
  if (stats.processedPages <= 0) return true;
  if (stats.saved === 0 && stats.gone === 0 && stats.failed > 0) return false;
  if (stats.processedPages >= 10 && stats.failed / stats.processedPages >= 0.8) return false;
  return true;
}

export function mergeRefreshedOffers(
  variantOffers: ScrapedOffer[],
  baseOffers: ScrapedOffer[] | null | undefined,
  refreshOfferUrls: Set<string>,
): ScrapedOffer[] {
  const byUrl = new Map<string, ScrapedOffer>();
  for (const offer of variantOffers) {
    if (refreshOfferUrls.has(offer.url)) byUrl.set(offer.url, offer);
  }
  for (const offer of baseOffers ?? []) {
    if (refreshOfferUrls.has(offer.url) && !byUrl.has(offer.url)) {
      byUrl.set(offer.url, offer);
    }
  }
  return [...byUrl.values()];
}

async function fetchCachedText(context: FetchContext, url: string) {
  const key = normalizeUrl(url, url) ?? url;
  const cached = context.cache.get(key);

  if (cached) {
    context.cacheHits += 1;
    return cached;
  }

  const startedAt = Date.now();
  context.requests += 1;
  const request = fetchText(url)
    .catch((error) => {
      context.requestErrors += 1;
      context.cache.delete(key);
      throw error;
    })
    .finally(() => {
      context.requestMs += Date.now() - startedAt;
    });
  context.cache.set(key, request);
  return request;
}

export async function runScrape(options: ScrapeRunOptions = {}) {
  const runStartedAt = new Date();
  const mode = options.mode ?? "discover";
  const requestedStores = options.storeSlugs?.length
    ? new Set(options.storeSlugs.map((value) => value.trim().toLowerCase()).filter(Boolean))
    : new Set([...STORE_FILTER].map((value) => value.toLowerCase()));
  const storesToScrape = requestedStores.size
    ? STORES.filter((store) => requestedStores.has(store.slug.toLowerCase()) || requestedStores.has(store.name.toLowerCase()))
    : STORES;

  if (CATEGORY_FILTER.size > 0) {
    console.log(`SoloWeed scraper: filtering categories: ${[...CATEGORY_FILTER].join(", ")}.`);
  } else {
    console.log(`SoloWeed scraper: up to ${MAX_PAGES_PER_STORE} product pages per store.`);
  }
  console.log(`SoloWeed scraper: mode=${mode}, store concurrency=${STORE_CONCURRENCY}.`);

  const results = await mapWithConcurrency(storesToScrape, STORE_CONCURRENCY, async (storeConfig) => {
    try {
      return await processStore(storeConfig, mode);
    } catch (error) {
      console.error(`${storeConfig.name}: fatal scraper error - ${getErrorMessage(error)}`);
      return { ok: false, store: storeConfig.name } satisfies StoreRunResult;
    }
  });

  const deletedProducts = await cleanupOrphanProducts();

  if (deletedProducts > 0) {
    console.log(`Cleaned ${deletedProducts} orphaned products.`);
  }

  const offerCount = await prisma.offer.count();
  const productCount = await prisma.product.count();
  console.log(`Done. ${productCount} grouped products and ${offerCount} offers in DB.`);

  writeRunSummary({
    startedAt: runStartedAt.toISOString(),
    finishedAt: new Date().toISOString(),
    mode,
    stores: results,
    totals: { products: productCount, offers: offerCount },
  });

  const failedStores = results.filter((result) => !result.ok).map((result) => result.store);
  if (failedStores.length > 0) {
    throw new Error(`Scraper failed for stores: ${failedStores.join(", ")}`);
  }
}

async function processStore(storeConfig: StoreConfig, mode: ScrapeMode): Promise<StoreRunResult> {
  const startedAt = Date.now();
  const store = await prisma.store.upsert({
    where: { slug: storeConfig.slug },
    update: {
      name: storeConfig.name,
      baseUrl: storeConfig.baseUrl,
      platform: storeConfig.platform,
      enabled: true,
    },
    create: {
      slug: storeConfig.slug,
      name: storeConfig.name,
      baseUrl: storeConfig.baseUrl,
      platform: storeConfig.platform,
    },
  });

  await cleanupStaleOffers(store.id, storeConfig);

  const fetchContext = createFetchContext();
  const candidates = await prioritizeComparableCandidates(
    await collectCandidateUrls(storeConfig, fetchContext),
    store.id,
  );
  // Liberar el HTML de descubrimiento (sitemaps y listados con resultsPerPage=9999999)
  // antes de recorrer fichas de producto para evitar retener cientos de MB en heap.
  fetchContext.cache.clear();
  console.log(`${storeConfig.name}: ${candidates.length} candidate URLs.`);

  const works = mode === "weekly"
    ? await buildWeeklyPageWorks(store.id, candidates)
    : candidates.slice(0, MAX_PAGES_PER_STORE).map((url) => ({
        pageUrl: basePageUrl(url),
        discover: true,
        refreshOfferIds: [],
        refreshOfferUrls: new Set<string>(),
      }));

  let saved = 0;
  let skipped = 0;
  let failed = 0;
  let processedPages = 0;
  let gone = 0;
  let saveBatches = 0;
  const pendingOffers: ScrapedOffer[] = [];

  const flushPendingOffers = async () => {
    if (pendingOffers.length === 0) {
      return;
    }

    const batch = pendingOffers.splice(0, pendingOffers.length);
    await saveOffers(store.id, batch);
    saveBatches += 1;
    saved += batch.length;
  };

  for (const work of works) {
    processedPages += 1;
    await delay(REQUEST_DELAY_MS);

    try {
      const html = await fetchUncachedText(fetchContext, work.pageUrl);
      const offers = extractOffer(html, work.pageUrl);

      if (!offers || offers.length === 0) {
        if (work.refreshOfferIds.length > 0 && hasSoftRedirect(html, work.pageUrl)) {
          gone += await markOffersOutOfStock(work.refreshOfferIds);
          console.warn(`${storeConfig.name}: soft-redirect, marked ${work.refreshOfferIds.length} linked offers out of stock: ${work.pageUrl}`);
        } else {
          skipped += 1;
        }
        continue;
      }

      let selectedOffers = work.discover
        ? offers
        : offers.filter((offer) => work.refreshOfferUrls.has(offer.url));

      if (!work.discover && work.refreshOfferUrls.has(work.pageUrl) && !offers.some((offer) => offer.url === work.pageUrl)) {
        const baseOnly = extractOffer(html, work.pageUrl, { includeVariants: false });
        selectedOffers = mergeRefreshedOffers(selectedOffers, baseOnly, work.refreshOfferUrls);
      }

      if (CATEGORY_FILTER.size > 0) {
        selectedOffers = selectedOffers.filter((offer) => CATEGORY_FILTER.has(offer.category));
      }

      if (selectedOffers.length > 0) {
        pendingOffers.push(...selectedOffers);
      } else {
        skipped += 1;
      }
    } catch (error) {
      const message = getErrorMessage(error);
      if (work.refreshOfferIds.length > 0 && /HTTP (404|410)/.test(message)) {
        gone += await markOffersOutOfStock(work.refreshOfferIds);
      }
      failed += 1;
      console.warn(`${storeConfig.name}: failed ${work.pageUrl} - ${message}`);
    }

    if (pendingOffers.length >= SAVE_BATCH_SIZE) {
      await flushPendingOffers();
    }
  }

  await flushPendingOffers();

  const repaired = await reclassifyExistingOffers(store.id);

  if (repaired > 0) {
    console.log(`${storeConfig.name}: reclassified ${repaired} existing offers.`);
  }

  console.log(`${storeConfig.name}: processed ${processedPages} product pages.`);
  console.log(`${storeConfig.name}: saved ${saved}, skipped ${skipped}, failed ${failed}.`);
  console.log(`${storeConfig.name}: save_batches=${saveBatches}, save_batch_size=${SAVE_BATCH_SIZE}.`);
  console.log(
    `${storeConfig.name}: requests=${fetchContext.requests}, cache_hits=${fetchContext.cacheHits}, ` +
      `request_errors=${fetchContext.requestErrors}, request_ms=${fetchContext.requestMs}, ` +
      `gone=${gone}, elapsed_ms=${Date.now() - startedAt}.`,
  );

  const storeOk = evaluateStoreRunOk({ processedPages, saved, gone, failed });

  return {
    ok: storeOk,
    store: storeConfig.name,
    candidates: candidates.length,
    processedPages,
    saved,
    skipped,
    failed,
    gone,
    reclassified: repaired,
    saveBatches,
    requests: fetchContext.requests,
    cacheHits: fetchContext.cacheHits,
    requestErrors: fetchContext.requestErrors,
    requestMs: fetchContext.requestMs,
    elapsedMs: Date.now() - startedAt,
  };
}

async function buildWeeklyPageWorks(storeId: number, candidates: string[]) {
  const works = new Map<string, PageWork>();

  for (const candidate of candidates.slice(0, MAX_PAGES_PER_STORE)) {
    const pageUrl = basePageUrl(candidate);
    const current = works.get(pageUrl);
    if (current) {
      current.discover = true;
    } else {
      works.set(pageUrl, {
        pageUrl,
        discover: true,
        refreshOfferIds: [],
        refreshOfferUrls: new Set<string>(),
      });
    }
  }

  const staleHours = Number(process.env.REFRESH_STALE_HOURS ?? 0);
  const linkedOffers = await prisma.offer.findMany({
    where: {
      storeId,
      productId: { not: null },
      ...(staleHours > 0
        ? { lastSeenAt: { lt: new Date(Date.now() - staleHours * 3600_000) } }
        : {}),
    },
    select: { id: true, url: true },
    orderBy: { url: "asc" },
  });

  let refreshPages = 0;
  for (const offer of linkedOffers) {
    const pageUrl = basePageUrl(offer.url);
    const current = works.get(pageUrl);
    if (!current && REFRESH_LIMIT > 0 && refreshPages >= REFRESH_LIMIT) {
      continue;
    }
    const pageWork = current ?? {
      pageUrl,
      discover: false,
      refreshOfferIds: [],
      refreshOfferUrls: new Set<string>(),
    };
    pageWork.refreshOfferIds.push(offer.id);
    pageWork.refreshOfferUrls.add(offer.url);
    if (!current) {
      refreshPages += 1;
    }
    works.set(pageUrl, pageWork);
  }

  return [...works.values()];
}

async function collectCandidateUrls(store: StoreConfig, fetchContext?: FetchContext) {
  const buckets: string[][] = [];
  const discoveryUrls = new Set<string>();
  const fetchPage = fetchContext
    ? (url: string) => fetchCachedText(fetchContext, url)
    : fetchText;
  const configuredCategoryUrls = new Set(
    store.categoryUrls.map((url) => normalizeUrl(url, store.baseUrl) ?? url),
  );
  const seedCandidates = sortCandidateUrls(
    (store.seedUrls ?? []).filter((url) => isAllowedUrl(url, store.baseUrl) && isLikelyProductUrl(url) && isPotentialCandidate(url)),
  );

  if (seedCandidates.length > 0) {
    buckets.push(seedCandidates);
  }

  for (const categoryUrl of store.categoryUrls) {
    try {
      await delay(REQUEST_DELAY_MS);
      const html = await fetchPage(categoryUrl);
      const links = extractLinks(html, categoryUrl, store.baseUrl);
      const discoveryLinks = extractDiscoveryLinks(html, categoryUrl, store.baseUrl);

      if (links.length > 0) {
        buckets.push(links);
      }

      for (const link of discoveryLinks) {
        if (!configuredCategoryUrls.has(link)) {
          discoveryUrls.add(link);
        }
      }
    } catch (error) {
      console.warn(`${store.name}: category failed ${categoryUrl} - ${getErrorMessage(error)}`);
    }
  }

  for (const discoveryUrl of Array.from(discoveryUrls).slice(0, MAX_DISCOVERY_PAGES_PER_STORE)) {
    try {
      await delay(REQUEST_DELAY_MS);
      const html = await fetchPage(discoveryUrl);
      const links = extractLinks(html, discoveryUrl, store.baseUrl);

      if (links.length > 0) {
        buckets.push(links);
      }
    } catch (error) {
      console.warn(`${store.name}: discovery failed ${discoveryUrl} - ${getErrorMessage(error)}`);
    }
  }

  for (const sitemapUrl of store.sitemapUrls) {
    try {
      const urls = await fetchSitemapUrls(sitemapUrl, 0, fetchPage);
      const sitemapCandidates = sortCandidateUrls(
        urls.filter((url) => isAllowedUrl(url, store.baseUrl) && isLikelyProductUrl(url) && isPotentialCandidate(url)),
      );

      if (sitemapCandidates.length > 0) {
        buckets.push(sitemapCandidates);
      }
    } catch (error) {
      console.warn(`${store.name}: sitemap failed ${sitemapUrl} - ${getErrorMessage(error)}`);
    }
  }

  const candidates = interleaveCandidateBuckets(buckets, MAX_CANDIDATES_PER_STORE);
  const seeded = new Set(seedCandidates);

  return [...seedCandidates, ...candidates.filter((candidate) => !seeded.has(candidate))];
}

async function cleanupStaleOffers(storeId: number, store: StoreConfig) {
  if (store.platform !== "PrestaShop") {
    return;
  }

  const linkedOffers = await prisma.offer.findMany({
    where: { storeId, productId: { not: null } },
    select: {
      id: true,
      product: { select: { offers: { select: { storeId: true } } } },
    },
  });
  const protectedOfferIds = linkedOffers
    .filter((offer) => new Set(offer.product?.offers.map((linked) => linked.storeId) ?? []).size >= 4)
    .map((offer) => offer.id);

  await prisma.offer.deleteMany({
    where: {
      storeId,
      ...(protectedOfferIds.length > 0 ? { id: { notIn: protectedOfferIds } } : {}),
      NOT: {
        url: {
          endsWith: ".html",
        },
      },
    },
  });
}

async function prioritizeComparableCandidates(candidates: string[], storeId: number) {
  const [knownOffers, currentOffers] = await Promise.all([
    prisma.offer.findMany({
    where: {
      NOT: {
        storeId,
      },
    },
    select: {
      url: true,
    },
    }),
    prisma.offer.findMany({
      where: { storeId },
      select: { url: true },
    }),
  ]);
  const knownFamilies = new Set(knownOffers.map((offer) => getCandidateFamilyKey(offer.url)));
  const knownCurrentPages = new Set(currentOffers.map((offer) => basePageUrl(offer.url)));

  let filtered = candidates;

  if (CATEGORY_FILTER.size > 0) {
    const categoryKeywords = new Set([...CATEGORY_FILTER].map((cat) => normalizeForSearch(cat).replace(/[^a-z0-9]/g, "")));
    filtered = candidates.filter((url) => {
      const category = getCandidateCategoryKey(normalizeForSearch(new URL(url).pathname));
      return category && categoryKeywords.has(category);
    });
  }

  if (knownFamilies.size === 0) {
    return filtered;
  }

  return [...filtered].sort((first, second) => {
    const seedPriority = Number(SEEDED_CANDIDATE_URLS.has(second)) - Number(SEEDED_CANDIDATE_URLS.has(first));

    if (seedPriority !== 0) {
      return seedPriority;
    }

    const unseenPriority = Number(!knownCurrentPages.has(basePageUrl(second))) - Number(!knownCurrentPages.has(basePageUrl(first)));

    if (unseenPriority !== 0) {
      return unseenPriority;
    }

    const categoryPriority = getCandidateCategoryPriority(second) - getCandidateCategoryPriority(first);

    if (categoryPriority !== 0) {
      return categoryPriority;
    }

    const familyPriority = Number(knownFamilies.has(getCandidateFamilyKey(second))) - Number(knownFamilies.has(getCandidateFamilyKey(first)));

    if (familyPriority !== 0) {
      return familyPriority;
    }

    const priority = getCandidatePriority(second) - getCandidatePriority(first);

    if (priority !== 0) {
      return priority;
    }

    return first.localeCompare(second);
  });
}

function getCandidateCategoryPriority(value: string) {
  try {
    const category = getCandidateCategoryKey(normalizeForSearch(new URL(value).pathname));
    return category === "moledores" ? 1 : 0;
  } catch {
    return 0;
  }
}

async function reclassifyExistingOffers(storeId: number) {
  const offers = await prisma.offer.findMany({
    where: { storeId },
    include: { product: { select: { category: true } } },
  });
  const repairs: Array<{
    id: number;
    category: string;
    brand: string | null;
    brandKey: string | null;
    normalizedTitle: string;
  }> = [];

  for (const offer of offers) {
    const category = classifyProduct(offer.title, offer.url, offer.sourceCategory ?? undefined);
    const brand = offer.brand ?? resolveKnownBrand(`${offer.title} ${offer.url} ${offer.sourceCategory ?? ""}`, offer.description);
    const brandKey = resolveBrandKey(
      `${brand ?? ""} ${offer.title} ${offer.url} ${offer.sourceCategory ?? ""}`,
      offer.description,
    );

    const currentBrand = offer.brand ?? null;
    const currentBrandKey = (offer as { brandKey?: string | null }).brandKey ?? null;

    if (!category) {
      continue;
    }

    const categoryToSave = offer.product?.category ?? category;

    const targetBrand = brand ?? currentBrand;
    const targetBrandKey = brandKey ?? currentBrandKey;

    if (categoryToSave === offer.category && targetBrand === currentBrand && targetBrandKey === currentBrandKey) {
      continue;
    }

    repairs.push({
      id: offer.id,
      category: categoryToSave,
      brand: targetBrand,
      brandKey: targetBrandKey,
      normalizedTitle: normalizeForSearch(offer.title),
    });
  }

  for (let offset = 0; offset < repairs.length; offset += SAVE_BATCH_SIZE) {
    const chunk = repairs.slice(offset, offset + SAVE_BATCH_SIZE);
    await prisma.$transaction(
      chunk.map((repair) => prisma.offer.update({
        where: { id: repair.id },
        data: {
          category: repair.category,
          brand: repair.brand,
          brandKey: repair.brandKey,
          normalizedTitle: repair.normalizedTitle,
        },
      })),
    );
  }

  return repairs.length;
}

async function cleanupOrphanProducts() {
  const result = await prisma.product.deleteMany({
    where: {
      offers: {
        none: {},
      },
    },
  });

  return result.count;
}

export async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  task: (item: T, index: number) => Promise<R>,
) {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.max(1, Math.min(items.length || 1, Math.floor(concurrency) || 1));

  async function worker() {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;

      if (index >= items.length) {
        return;
      }

      results[index] = await task(items[index], index);
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

function writeRunSummary(summary: Record<string, unknown>) {
  const runDir = process.env.SCRAPE_RUN_DIR?.trim() || path.join(process.cwd(), "reports", "scrape-runs");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const target = path.join(runDir, `scrape-${stamp}.json`);
  const temporary = `${target}.tmp`;

  try {
    mkdirSync(runDir, { recursive: true });
    writeFileSync(temporary, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
    renameSync(temporary, target);
    console.log(`Run summary: ${target}`);
  } catch (error) {
    console.warn(`Run summary unavailable: ${getErrorMessage(error)}`);
  }
}

function interleaveBuckets(buckets: string[][], maxItems: number) {
  const candidates: string[] = [];
  const seen = new Set<string>();
  let index = 0;

  while (candidates.length < maxItems) {
    let added = false;

    for (const bucket of buckets) {
      const candidate = bucket[index];

      if (!candidate || seen.has(candidate)) {
        continue;
      }

      seen.add(candidate);
      candidates.push(candidate);
      added = true;

      if (candidates.length >= maxItems) {
        break;
      }
    }

    if (!added) {
      break;
    }

    index += 1;
  }

  return candidates;
}

function interleaveCandidateBuckets(buckets: string[][], maxItems: number) {
  const grouped = new Map<string, { category: string; urls: string[] }>();

  for (const bucket of buckets) {
    for (const candidate of bucket) {
      const key = getCandidateFamilyKey(candidate);
      const category = key.split(":")[0] ?? "otros";
      const group = grouped.get(key);

      if (group) {
        group.urls.push(candidate);
      } else {
        grouped.set(key, { category, urls: [candidate] });
      }
    }
  }

  const categoryBuckets = new Map<string, string[][]>();

  for (const group of grouped.values()) {
    const familyBuckets = categoryBuckets.get(group.category) ?? [];
    familyBuckets.push(sortCandidateUrls(group.urls));
    categoryBuckets.set(group.category, familyBuckets);
  }

  const bucketsByCategory = Array.from(categoryBuckets.values())
    .map((familyBuckets) => interleaveBuckets(sortBucketsByPriority(familyBuckets), maxItems))
    .sort((first, second) => {
      const priority = getCandidatePriority(second[0]) - getCandidatePriority(first[0]);

      if (priority !== 0) {
        return priority;
      }

      return first[0].localeCompare(second[0]);
    });

  return interleaveBuckets(bucketsByCategory, maxItems);
}

function sortBucketsByPriority(buckets: string[][]) {
  return buckets.sort((first, second) => {
    const priority = getCandidatePriority(second[0]) - getCandidatePriority(first[0]);

    if (priority !== 0) {
      return priority;
    }

    return first[0].localeCompare(second[0]);
  });
}

export async function fetchSitemapUrls(
  sitemapUrl: string,
  depth = 0,
  fetchPage: (url: string) => Promise<string> = fetchText,
): Promise<string[]> {
  if (depth > 2) {
    return [];
  }

  const xml = await fetchPage(sitemapUrl);
  const locs = Array.from(xml.matchAll(/<loc>(.*?)<\/loc>/gi)).map((match) => decodeXml(match[1]));
  const childSitemaps = locs.filter((loc) => loc.endsWith(".xml"));

  if (childSitemaps.length === 0) {
    return locs;
  }

  const urls: string[] = [];

  for (const child of childSitemaps) {
    await delay(REQUEST_DELAY_MS);
    urls.push(...(await fetchSitemapUrls(child, depth + 1, fetchPage)));
  }

  return urls;
}

function extractLinks(html: string, pageUrl: string, baseUrl: string) {
  const $ = load(html);
  const links = new Set<string>();

  $("a[href]").each((_, element) => {
    const href = $(element).attr("href");
    const text = $(element).text();
    const absolute = normalizeUrl(href, pageUrl);

    if (!absolute || !isAllowedUrl(absolute, baseUrl)) {
      return;
    }

    if (isLikelyProductUrl(absolute) && isPotentialCandidate(`${absolute} ${text}`)) {
      links.add(absolute);
    }
  });

  return sortCandidateUrls(Array.from(links));
}

function extractDiscoveryLinks(html: string, pageUrl: string, baseUrl: string) {
  const $ = load(html);
  const links = new Set<string>();

  $("a[href]").each((_, element) => {
    const href = $(element).attr("href");
    const text = $(element).text();
    const absolute = normalizeUrl(href, pageUrl);

    if (!absolute || absolute === pageUrl || !isAllowedUrl(absolute, baseUrl)) {
      return;
    }

    if (isDiscoveryUrl(absolute, baseUrl) && isPotentialCandidate(`${absolute} ${text}`)) {
      links.add(absolute);
    }
  });

  return sortCandidateUrls(Array.from(links));
}

function sortCandidateUrls(urls: string[]) {
  return Array.from(new Set(urls)).sort((first, second) => {
    const priority = getCandidatePriority(second) - getCandidatePriority(first);

    if (priority !== 0) {
      return priority;
    }

    return first.localeCompare(second);
  });
}

function getCandidateFamilyKey(value: string) {
  try {
    const url = new URL(value);
    const path = normalizeForSearch(url.pathname);
    const lastSegment = path.split("/").filter(Boolean).at(-1) ?? path;
    const brand = getCandidateBrandKey(path);
    const signature = getCandidateSignature(lastSegment, brand);

    return `${getCandidateCategoryKey(path)}:${brand}:${signature}`;
  } catch {
    return value;
  }
}

function getCandidateCategoryKey(text: string) {
  if (hasAny(text, ["papelillo", "papelillos", "paper", "rolling"])) {
    return "papelillos";
  }

  if (hasAny(text, ["boquilla", "boquillas", "filtro", "filtros", "tip", "tips"])) {
    return "boquillas";
  }

  if (hasAny(text, ["cono", "conos", "blunt", "wrap"])) {
    return "conos";
  }

  if (hasAny(text, ["bong", "bubbler", "beaker", "rig"]) || hasKnownBongModel(text)) {
    return "bongs";
  }

  if (hasAny(text, ["pipa", "pipas", "pipe", "hitter", "chillum"])) {
    return "pipas";
  }

  if (hasAny(text, ["moledor", "moledores", "grinder"])) {
    return "moledores";
  }

  if (hasAny(text, ["encendedor", "encendedores", "clipper", "soplete", "torch", "butano", "zippo"])) {
    return "encendedores";
  }

  if (hasAny(text, ["bandeja", "bandejas", "tray", "cenicero", "ceniceros"])) {
    return "bandejas";
  }

  if (hasAny(text, ["contenedor", "contenedores", "container", "estuche", "bolso", "anti-olor", "antiolor", "stash", "jar", "ocultacion", "chestbag", "shoulderbag", "crossbag", "lonchera", "muslera", "tubo case", "porta joint", "cajita metalica", "porta papeles"])) {
    return "contenedores";
  }

  if (hasAny(text, ["limpia", "limpieza", "cleaner", "escobilla"])) {
    return "limpieza";
  }

  if (hasAny(text, ["vaporizador", "vaporizadores", "vaporizer", "storz", "bickel", "dynavap", "davinci", "pax", "arizer", "xvape", "fenix", "herbva", "volcano", "mighty", "crafty"])) {
    return "vaporizadores";
  }

  return "otros";
}

function getCandidateBrandKey(text: string) {
  const tokens = tokenizeCandidatePath(text);

  for (const brand of CANDIDATE_BRAND_PHRASES) {
    const parts = tokenizeCandidatePath(brand);

    if (parts.length > 0 && parts.every((part) => tokens.includes(part))) {
      return parts.join("-");
    }
  }

  return "generico";
}

function inferKnownBrand(value: string) {
  const tokens = tokenizeCandidatePath(value);

  for (const brand of CANDIDATE_BRAND_PHRASES) {
    const parts = tokenizeCandidatePath(brand);

    if (parts.length > 0 && parts.every((part) => tokens.includes(part))) {
      return brand.toUpperCase();
    }
  }

  return undefined;
}

// Misma precedencia que resolveBrandKey: la descripcion solo si no hay nada.
// `brand` alimenta el string del que sale el brandKey, asi que si aqui se colara
// una marca ajena leida de la descripcion, reintroduciria el mismo problema.
function resolveKnownBrand(primary: string, description?: string | null) {
  return inferKnownBrand(primary) ?? (description ? inferKnownBrand(description) : undefined);
}

function getBrandKey(value: string) {
  const normalized = normalizeForSearch(value);
  const tokens = tokenizeCandidatePath(normalized);

  if (tokens.includes("gizeh")) {
    return "gizeh";
  }

  for (const [alias, key] of BRAND_ALIASES) {
    const parts = tokenizeCandidatePath(alias);

    if (parts.length > 0 && parts.every((part) => tokens.includes(part))) {
      return key;
    }
  }

  for (const brand of CANDIDATE_BRAND_PHRASES) {
    const parts = tokenizeCandidatePath(brand);

    if (parts.length > 0 && parts.every((part) => tokens.includes(part))) {
      return slugify(brand);
    }
  }

  const fallbackAliases = [
    "gb the green brand",
    "green brand",
  ];
  for (const alias of fallbackAliases) {
    const parts = tokenizeCandidatePath(alias);
    if (parts.length > 0 && parts.every((part) => tokens.includes(part))) {
      return "gb-the-green-brand";
    }
  }

  return undefined;
}

// La descripcion NO es una senal primaria de marca: menciona marcas ajenas.
// Medido el 30 jul 2026: 118 moledores Galaxy de Astro ("Pack Moledor Aluminio
// ... - Galaxy") quedaban con brandKey=clipper porque su descripcion menciona el
// encendedor Clipper que viene en el pack; y casos como "The Boss ... -Dime Bags"
// quedaban en calvo por lo mismo. Como `backfill-brand-keys.ts` SI la trata como
// fallback y no como senal primaria, las dos derivaciones se pisaban en cada
// ciclo scrape->backfill: 166 ofertas oscilando. Esta funcion iguala la
// precedencia de las dos: primero las senales fiables (marca declarada, titulo,
// URL, categoria de origen) y solo si no hay nada, la descripcion.
function resolveBrandKey(primary: string, description?: string | null) {
  return getBrandKey(primary) ?? (description ? getBrandKey(description) : undefined);
}

function getCandidateSignature(lastSegment: string, brand: string) {
  const ignored = new Set(CANDIDATE_SIGNATURE_STOP_WORDS);
  const cleanSegment = lastSegment.replace(/\.html$/, "");

  for (const part of brand.split("-")) {
    ignored.add(part);
  }

  const parts = cleanSegment.split(/[-\s]+/).filter(Boolean);
  const tokens: string[] = [];

  for (let index = 0; index < parts.length; index += 1) {
    const token = parts[index];
    const nextToken = parts[index + 1];

    if (/^\d+$/.test(token) && nextToken && ["parte", "partes", "piso", "pisos", "pieza", "piezas", "pcs", "pieces"].includes(nextToken)) {
      tokens.push(`${token}-partes`);
      index += 1;
      continue;
    }

    if (!/^\d+$/.test(token) && !ignored.has(token)) {
      tokens.push(token);
    }
  }

  return tokens.slice(0, 2).join("-") || cleanSegment;
}

function tokenizeCandidatePath(value: string) {
  return normalizeForSearch(value).split(/[-/\s]+/).filter(Boolean);
}

function getCandidatePriority(value: string) {
  try {
    const url = new URL(value);
    const path = normalizeForSearch(url.pathname);
    const lastSegment = path.split("/").filter(Boolean).at(-1) ?? "";
    const tokens = lastSegment.split(/[-\s]+/).filter(Boolean);
    let score = Math.min(tokens.length, 8);
    const category = getCandidateCategoryKey(path);

    if (category === "moledores") {
      score += 18;
    }

    if (/\d/.test(lastSegment)) {
      score += 6;
    }

    if (CANDIDATE_KEYWORDS.some((keyword) => lastSegment.includes(keyword))) {
      score += 4;
    }

    if (/[a-z]+-+[a-z]+/.test(lastSegment)) {
      score += 3;
    }

    if (getCandidateBrandKey(path) !== "generico") {
      score += 3;
    }

    if (/(^|[-\s])(?:1u|1un|1und|ud|unidad)($|[-\s])/.test(lastSegment)) {
      score += 3;
    }

    if (/(^|[-\s])1[-\s]?14($|[-\s])|king-size|7cm/.test(lastSegment)) {
      score += 2;
    }

    if (/\d+[-\s]+partes/.test(lastSegment)) {
      score += 4;
    }

    if (hasAny(lastSegment, ["acrilico", "aluminio", "ceramico", "metalico", "plastic", "plastico", "pyrex", "silicona", "vidrio"])) {
      score += 2;
    }

    if (CANDIDATE_BULK_OR_KIT_TERMS.some((term) => lastSegment.includes(term))) {
      score -= 5;
    }

    if (CANDIDATE_LOW_VALUE_VAPE_TERMS.some((term) => lastSegment.includes(term))) {
      score -= 8;
    }

    if (isLikelyCategoryPath(path)) {
      score -= 10;
    }

    if (url.searchParams.has("page") || url.searchParams.has("order")) {
      score -= 4;
    }

    return score;
  } catch {
    return 0;
  }
}

function isLikelyCategoryPath(path: string) {
  const segments = path.split("/").filter(Boolean);
  const lastSegment = segments.at(-1) ?? "";

  if (lastSegment.endsWith(".html")) {
    return false;
  }

  if (segments.length > 1) {
    return true;
  }

  return [
    "bongs",
    "pipas",
    "moledores",
    "papelillos",
    "boquillas",
    "blunts",
    "contenedores",
    "encendedores",
    "vaporizadores",
  ].includes(lastSegment);
}

type JumpsellerVariant = {
  name: string;
  price?: number;
  originalPrice?: number;
  sku?: string;
  ean?: string;
  imageUrl?: string;
  inStock?: boolean;
};

// Jumpseller embebe <script class="product-json"> con las variantes completas
// (precio, descuento, sku, barcode, stock, imagen). Los botones de opciones solo
// traen el nombre, así que quedan como fallback si el JSON no está o no parsea.
function extractJumpsellerVariants($: ReturnType<typeof load>): JumpsellerVariant[] {
  const raw = $("script.product-json").first().text().trim();
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const variants: JumpsellerVariant[] = [];
        for (const entry of parsed) {
          const record = getRecord(entry);
          if (!record) continue;
          const values = Array.isArray(record["values"]) ? record["values"] : [];
          const name = values
            .map((item) => cleanOptional(asText(getRecord(getRecord(item)?.["value"])?.["name"])))
            .filter(Boolean)
            .join(" ");
          if (!name) continue;
          const variantRecord = getRecord(record["variant"]);
          const listPrice = parsePrice(asText(record["price"]) ?? asText(variantRecord?.["price"]));
          const discount = parsePrice(asText(record["discount"])) ?? 0;
          const status = cleanOptional(asText(record["status"]) ?? asText(variantRecord?.["status"]));
          const stock = Number(variantRecord?.["stock"] ?? 0);
          const stockUnlimited = variantRecord?.["stock_unlimited"] === true;
          const sku = cleanOptional(asText(variantRecord?.["sku"]));
          const barcode = cleanOptional(asText(variantRecord?.["barcode"]));
          variants.push({
            name,
            price: listPrice !== undefined && discount > 0 ? listPrice - discount : listPrice,
            originalPrice: listPrice !== undefined && discount > 0 ? listPrice : undefined,
            sku,
            ean: barcode && isValidGtin(barcode) ? barcode : undefined,
            imageUrl: cleanOptional(asText(record["image"])),
            inStock: status ? status === "available" && (stockUnlimited || stock > 0) : undefined,
          });
        }
        if (variants.length > 0) return variants;
      }
    } catch {}
  }

  const fallback: JumpsellerVariant[] = [];
  $(".product-options__selector--button").each((_, label) => {
    const text = $(label).text().trim();
    if (text) fallback.push({ name: text });
  });
  return fallback;
}

export function extractOffer(
  html: string,
  sourceUrl: string,
  options?: { includeVariants?: boolean },
): ScrapedOffer[] | null {
  const $ = load(html);
  const product = extractJsonLdProduct($);
  const productBrand = getRecord(product?.["brand"]);
  const offer = getJsonLdOffer(product?.["offers"]);
  const canonicalUrl = normalizeUrl($("link[rel='canonical']").attr("href"), sourceUrl) ?? sourceUrl;
  const pageType = cleanOptional(meta($, "property", "og:type"));
  const hasProductMeta = pageType === "product" || Boolean(meta($, "property", "product:price:amount"));
  const title = cleanText(
    asText(product?.["name"]) ??
      meta($, "property", "og:title") ??
      $("h1").first().text() ??
      $("title").text(),
  );
  const price =
    parsePrice(offer?.price) ??
    parsePrice(offer?.lowPrice) ??
    parsePrice(meta($, "property", "product:price:amount")) ??
    parsePrice(meta($, "property", "product:pretax_price:amount")) ??
    extractDatalayerPrice(html);
  const originalPrice =
    parsePrice(meta($, "property", "product:original_price:amount")) ??
    parsePrice(offer?.highPrice) ??
    undefined;
  const sourceCategory = cleanOptional(extractBreadcrumbCategory($, product));
  const availability = cleanOptional(
    asText(offer?.availability) ?? meta($, "property", "product:availability"),
  );
  let imageUrl = normalizeUrl(getJsonLdImage(product?.["image"]) ?? meta($, "property", "og:image"), sourceUrl);
  if (imageUrl && imageUrl.includes("media.piranha.cl")) {
    imageUrl = imageUrl.replace("media.piranha.cl", "piranha.cl");
  }
  // newpiranha.cl es NXDOMAIN (el dominio ya no existe); piranha.cl sirve el
  // mismo path, asi que se normaliza para no persistir imagenes rotas.
  if (imageUrl && imageUrl.includes("newpiranha.cl")) {
    imageUrl = imageUrl.replace("newpiranha.cl", "piranha.cl");
  }
  const description = cleanOptional(
    asText(product?.["description"]) ?? meta($, "name", "description") ?? meta($, "property", "og:description"),
  );
  const sourceId = cleanOptional(
    asText(product?.["sku"]) ?? asText(product?.["productID"]) ?? meta($, "property", "og:id"),
  );
  const { sku, ean } = extractIdentifiers(html, product);
  const brand =
    cleanOptional(asText(productBrand?.["name"]) ?? asText(product?.["brand"]) ?? meta($, "property", "og:brand")) ??
    resolveKnownBrand(`${title} ${canonicalUrl} ${sourceCategory ?? ""}`, description);
  const brandKey = resolveBrandKey(`${brand ?? ""} ${title} ${canonicalUrl} ${sourceCategory ?? ""}`, description);

  if (!title || !price || price <= 0) {
    return null;
  }

  if (!isLikelyProductUrl(canonicalUrl) || (!hasProductMeta && !canonicalUrl.endsWith(".html"))) {
    return null;
  }

  const category = classifyProduct(title, canonicalUrl, sourceCategory);

  if (!category) {
    return null;
  }

  const baseOffer = {
    url: canonicalUrl,
    sourceId,
    sku,
    ean,
    title,
    normalizedTitle: normalizeForSearch(title),
    brand,
    brandKey,
    category,
    sourceCategory,
    description,
    imageUrl: imageUrl ?? undefined,
    price,
    originalPrice,
    currency: asText(offer?.priceCurrency) ?? meta($, "property", "product:price:currency") ?? "CLP",
    inStock: isInStock(availability),
    availability,
  };

  const variants = options?.includeVariants === false ? [] : extractJumpsellerVariants($);
  if (variants.length > 0) {
    return variants.map((variant) => {
      const variantTitle = `${title} - ${variant.name}`;
      const variantCategory = classifyProduct(variantTitle, canonicalUrl, sourceCategory) ?? category;
      return {
        ...baseOffer,
        url: `${canonicalUrl}?variant=${encodeURIComponent(variant.name)}`,
        title: variantTitle,
        normalizedTitle: normalizeForSearch(variantTitle),
        category: variantCategory,
        price: variant.price ?? baseOffer.price,
        originalPrice: variant.originalPrice ?? baseOffer.originalPrice,
        sku: variant.sku ?? baseOffer.sku,
        ean: variant.ean ?? baseOffer.ean,
        imageUrl: variant.imageUrl ?? baseOffer.imageUrl,
        inStock: variant.inStock ?? baseOffer.inStock,
      };
    });
  }

  return [baseOffer];
}

// Identificadores por plataforma: Jumpseller (Astro, Fumetas) expone sku/barcode
// en el JSON de variantes; PrestaShop (Piranha) expone reference/ean13 en el
// dataLayer. Los EAN se validan con digito verificador GTIN porque Piranha usa
// correlativos internos que parecen codigos de barra pero no lo son.
function isValidGtin(value: string) {
  // Solo GTIN-8/12/13 (retail): el largo 14 es nivel empaque y los correlativos
  // de 14 digitos de Piranha pasan el digito verificador por azar ~10% de las veces.
  if (!/^\d{8}$|^\d{12,13}$/.test(value)) {
    return false;
  }
  const digits = value.split("").map(Number);
  const check = digits.pop()!;
  let sum = 0;
  digits.reverse().forEach((digit, index) => {
    sum += digit * (index % 2 === 0 ? 3 : 1);
  });
  return (10 - (sum % 10)) % 10 === check;
}

function extractIdentifiers(html: string, product: Record<string, unknown> | null) {
  const skuCandidates = [
    cleanOptional(asText(product?.["sku"])),
    ...[...html.matchAll(/"(?:sku|reference)":\s*"([^"]+)"/g)].map((match) => match[1].trim()),
  ];
  const sku = skuCandidates.find((value) => value && value !== "SKU");

  const eanCandidates = [
    cleanOptional(asText(product?.["gtin13"])),
    cleanOptional(asText(product?.["gtin12"])),
    cleanOptional(asText(product?.["gtin"])),
    cleanOptional(asText(product?.["productID"])),
    ...[...html.matchAll(/"(?:barcode|ean13)":\s*"([^"]+)"/g)].map((match) => match[1].trim()),
    // Algunas references de Piranha son EAN reales; isValidGtin descarta las internas.
    ...skuCandidates,
  ];
  const ean = eanCandidates.find((value) => value && isValidGtin(value));

  return { sku: sku || undefined, ean: ean || undefined };
}

export type ScrapePersistenceClient = {
  $transaction: <T>(
    action: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: {
      isolationLevel?: Prisma.TransactionIsolationLevel;
      maxWait?: number;
      timeout?: number;
    },
  ) => Promise<T>;
};

export function isSerializationConflict(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
    return true;
  }
  if (typeof error === "object" && error !== null && (error as { code?: string }).code === "P2034") {
    return true;
  }
  return false;
}

export async function runSerializableTransaction<T>(
  db: ScrapePersistenceClient,
  callback: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await db.$transaction(callback, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10000,
        timeout: 60000,
      });
    } catch (error) {
      if (!isSerializationConflict(error) || attempt === 2) {
        throw error;
      }
      await delay(50 * (attempt + 1));
    }
  }

  throw new Error("No se pudo completar la transaccion serializable tras 3 intentos");
}

export async function saveOffers(
  storeId: number,
  offers: ScrapedOffer[],
  db: ScrapePersistenceClient = prisma,
): Promise<void> {
  const uniqueOffers = [...new Map(offers.map((offer) => [offer.url, offer])).values()];
  if (uniqueOffers.length === 0) {
    return;
  }

  await runSerializableTransaction(db, async (tx) => {
    const existing = await tx.offer.findMany({
      where: { url: { in: uniqueOffers.map((offer) => offer.url) } },
      include: {
        product: { select: { category: true } },
        histories: {
          orderBy: { recordedAt: "desc" },
          take: 1,
        },
      },
    });
    const existingByUrl = new Map(existing.map((offer) => [offer.url, offer]));
    const observedAt = new Date();

    const savedOffers: Array<{ id: number; url: string }> = [];
    for (const offer of uniqueOffers) {
      const current = existingByUrl.get(offer.url);
      const categoryToSave = current?.product?.category ?? offer.category;
      const originalPrice = offer.originalPrice ?? null;

      const saved = await tx.offer.upsert({
        where: { url: offer.url },
        update: {
          storeId,
          sourceId: offer.sourceId,
          sku: offer.sku,
          ean: offer.ean,
          title: offer.title,
          normalizedTitle: offer.normalizedTitle,
          brand: offer.brand ?? current?.brand ?? null,
          brandKey: offer.brandKey ?? current?.brandKey ?? null,
          category: categoryToSave,
          sourceCategory: offer.sourceCategory,
          description: offer.description,
          imageUrl: offer.imageUrl,
          price: offer.price,
          originalPrice,
          currency: offer.currency,
          inStock: offer.inStock,
          availability: offer.availability,
          lastSeenAt: observedAt,
        },
        create: {
          storeId,
          productId: null,
          url: offer.url,
          sourceId: offer.sourceId,
          sku: offer.sku,
          ean: offer.ean,
          title: offer.title,
          normalizedTitle: offer.normalizedTitle,
          brand: offer.brand ?? current?.brand ?? null,
          brandKey: offer.brandKey ?? current?.brandKey ?? null,
          category: categoryToSave,
          sourceCategory: offer.sourceCategory,
          description: offer.description,
          imageUrl: offer.imageUrl,
          price: offer.price,
          originalPrice,
          currency: offer.currency,
          inStock: offer.inStock,
          availability: offer.availability,
          lastSeenAt: observedAt,
        },
      });
      savedOffers.push(saved);
    }

    const savedByUrl = new Map(savedOffers.map((offer) => [offer.url, offer]));
    const historyRows = uniqueOffers.flatMap((offer) => {
      const current = existingByUrl.get(offer.url);
      const latest = current?.histories[0];
      const originalPrice = offer.originalPrice ?? null;
      const changed =
        !latest ||
        latest.price !== offer.price ||
        (latest.originalPrice ?? null) !== originalPrice ||
        latest.inStock !== offer.inStock;

      if (!changed) {
        return [];
      }

      const savedOffer = savedByUrl.get(offer.url);
      return savedOffer
        ? [
            {
              offerId: savedOffer.id,
              price: offer.price,
              originalPrice,
              inStock: offer.inStock,
            },
          ]
        : [];
    });

    if (historyRows.length > 0) {
      await tx.priceHistory.createMany({ data: historyRows });
    }
  });
}

export async function saveOffer(
  storeId: number,
  offer: ScrapedOffer,
  db: ScrapePersistenceClient = prisma,
): Promise<void> {
  await saveOffers(storeId, [offer], db);
}

export async function markOffersOutOfStock(
  offerIds: number[],
  db: ScrapePersistenceClient = prisma,
): Promise<number> {
  const uniqueIds = [...new Set(offerIds)];
  if (uniqueIds.length === 0) {
    return 0;
  }

  return runSerializableTransaction(db, async (tx) => {
    const offers = await tx.offer.findMany({
      where: { id: { in: uniqueIds } },
      include: {
        histories: {
          orderBy: { recordedAt: "desc" },
          take: 1,
        },
      },
    });
    const active = offers.filter((offer) => offer.inStock);
    const observedAt = new Date();
    await tx.offer.updateMany({
      where: { id: { in: uniqueIds } },
      data: { inStock: false, lastSeenAt: observedAt },
    });

    if (active.length === 0) return 0;

    const historyRows = active
      .filter((offer) => !offer.histories[0] || offer.histories[0].inStock)
      .map((offer) => ({
        offerId: offer.id,
        price: offer.price,
        originalPrice: offer.originalPrice,
        inStock: false,
      }));
    if (historyRows.length > 0) {
      await tx.priceHistory.createMany({ data: historyRows });
    }

    return active.length;
  });
}

function extractJsonLdProduct($: ReturnType<typeof load>): Record<string, unknown> | null {
  let product: Record<string, unknown> | null = null;

  $("script[type='application/ld+json']").each((_, element) => {
    if (product) {
      return;
    }

    const raw = $(element).text().trim();

    if (!raw) {
      return;
    }

    try {
      product = findJsonLdProduct(JSON.parse(raw));
    } catch {
      // Some stores inject malformed tracking JSON. Metatags cover those pages.
    }
  });

  return product;
}

function findJsonLdProduct(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findJsonLdProduct(item);

      if (found) {
        return found;
      }
    }

    return null;
  }

  if (!value || typeof value !== "object") {
    return null;
  }

  const record = value as Record<string, unknown>;
  const type = record["@type"];
  const types = Array.isArray(type) ? type : [type];

  if (types.some((entry) => String(entry).toLowerCase() === "product")) {
    return record;
  }

  for (const child of Object.values(record)) {
    const found = findJsonLdProduct(child);

    if (found) {
      return found;
    }
  }

  return null;
}

function getJsonLdOffer(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) {
    return getJsonLdOffer(value[0]);
  }

  if (!value || typeof value !== "object") {
    return null;
  }

  return value as Record<string, unknown>;
}

function getJsonLdImage(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    return getJsonLdImage(value[0]);
  }

  if (typeof value === "string") {
    return value;
  }

  if (value && typeof value === "object") {
    return asText((value as Record<string, unknown>).url);
  }

  return undefined;
}

function extractBreadcrumbCategory($: ReturnType<typeof load>, product: Record<string, unknown> | null) {
  const category = product?.category;
  const jsonCategory = Array.isArray(category) ? asText(category[category.length - 1]) : asText(category);

  if (jsonCategory && !/^\d+$/.test(jsonCategory.trim())) {
    return jsonCategory;
  }

  const breadcrumbs = $(".theme-breadcrumbs a")
    .map((_, element) => cleanText($(element).text()))
    .get()
    .filter((value) => value && !/^(?:inicio|home)$/i.test(value));

  return breadcrumbs.at(-1) ?? jsonCategory;
}

export function classifyProduct(title: string, url: string, sourceCategory?: string) {
  const text = normalizeForSearch(`${title} ${url} ${sourceCategory ?? ""}`);
  const titleOnly = normalizeForSearch(title);

  if (EXCLUDED_PRODUCT_TERMS.some((term) => text.includes(term))) {
    return null;
  }

  if (EXCLUDED_TITLE_TERMS.some((term) => titleOnly.includes(term))) {
    return null;
  }

  // Vapeo de nicotina fuera del catalogo: desechables de sabores y pod kits
  // recargables de e-liquido (ver isOutOfScopeVape).
  if (isOutOfScopeVape(titleOnly, text)) {
    return null;
  }

  // Merch textil fuera del catalogo: solo prendas (ver APPAREL_TERMS).
  if (isApparel(titleOnly)) {
    return null;
  }

  // Comestible vs parafernalia con ese sabor (ver FLAVOUR_TERMS).
  if (
    FLAVOUR_TERMS.some((term) => text.includes(term)) &&
    !PARAPHERNALIA_FLAVOUR_CONTEXT.some((term) => text.includes(term))
  ) {
    return null;
  }

  // Cultivo vs parafernalia con ese diseno estampado (ver DESIGN_TERMS).
  if (
    DESIGN_TERMS.some((term) => text.includes(term)) &&
    !PARAPHERNALIA_DESIGN_CONTEXT.some((term) => text.includes(term))
  ) {
    return null;
  }

  // Estuches y Bolsos Ozeta específicos (por encima de moledores genéricos)
  if (hasAny(titleOnly, ["chestbag", "shoulderbag", "crossbag", "lonchera", "muslera", "estuche antiolor", "bolso antiolor", "anti-olor ozeta", "tubo case", "porta joint"]) ||
      (hasAny(titleOnly, ["porta papelillo", "porta papelillos"]) && !hasAny(titleOnly, ["filtro", "filtros", "tip", "tips", "boquilla", "boquillas"])) ||
      (hasAny(titleOnly, ["caja metalica", "cajita metalica"]) && !hasAny(titleOnly, ["filtro", "filtros", "tip", "tips", "boquilla", "boquillas", "papelillo", "papelillos"]))) {
    return "Contenedores y estuches";
  }

  if (hasAny(titleOnly, ["moledor", "grinder"])) {
    return "Moledores";
  }

  if (hasAny(titleOnly, ["encendedor", "clipper", "soplete", "torch", "butano", "zippo"])) {
    return "Encendedores y sopletes";
  }

  if (isExtractVape(titleOnly)) {
    return "Accesorios de extraccion";
  }

  if (isDisposableVape(titleOnly)) {
    return "Vaporizadores electronicos";
  }

  if (isVaporizerAccessory(titleOnly, text)) {
    return VAPORIZER_REPLACEMENT_CATEGORY;
  }

  if (/\biso\s*[- ]?plex\b|\bisoplex\b/.test(text)) {
    return "Accesorios de extraccion";
  }

  // "kleaner" es la marca, escrita con K: sin ella, "Kleaner Detox Saliva" y
  // "Kleaner Spray Detox 30ml" caian en "Otros parafernalia" mientras sus dos
  // hermanas (las que dicen "Limpiador" en el titulo) caian en "Limpieza". Esa
  // grieta era peligrosa, no cosmetica: la reclasificacion post-scrape DESVINCULA
  // la oferta cuando le cambia la categoria, asi que el proximo scrape de Fumetas
  // o Kushbreak habria sacado esas dos ofertas de P10764 en silencio.
  if (hasAny(titleOnly, ["limpia", "limpieza", "cleaner", "kleaner", "escobilla"])) {
    return "Limpieza";
  }

  // Bangers de Cuarzo y accesorios específicos de dabbing (Accesorios de extracción)
  if (hasAny(titleOnly, ["banger", "nail quartz", "clavo cuarzo", "slurper", "terp slurper", "terp balls", "carb cap", "marble set"])) {
    return "Accesorios de extraccion";
  }

  if (hasAny(text, ["rosin", "dab", "dabber", "dabbing", "wax liquidizer", "nectar collector"])) {
    return "Accesorios de extraccion";
  }

  // Quemadores, difusores, bowls y repuestos (Repuestos de Bongs y Vapos).
  // This must run before the herbal-vaporizer fallback: brand names such as
  // Mighty, Crafty and Storz & Bickel also appear on their accessories.
  if (hasAny(titleOnly, ["quemador", "difusor", "atrapa ceniza", "atrapaceniza", "bowl", "repuesto", "chiller unit", "purify carbon", "adaptador", "titanium screen", "malla para extractos"])) {
    return VAPORIZER_REPLACEMENT_CATEGORY;
  }

  if (/\bbongs?\b|\bbubbler\b|\bbeaker\b|\brig\b|\bhookah\b|\bwater pipe\b/.test(titleOnly) || hasKnownBongModel(titleOnly)) {
    return "Bongs";
  }

  if (/\bpipas?\b|\bpipe\b|\bhitter\b|\bchillum\b/.test(titleOnly) || titleOnly.includes("heavy gear")) {
    return "Pipas";
  }

  if (isHerbalVaporizer(titleOnly, text)) {
    return "Vaporizadores herbales";
  }

  if (
    hasAny(titleOnly, [
      "papelillo",
      "papelillos",
      "rolling paper",
      "papel king",
      "papel 1 1/4",
      "papel de fumar",
      "papel fumar",
      "papel de liar",
      "papel liar",
      "rolling kit",
      "deluxe kit",
    ]) ||
    hasAny(text, ["/papelillos/"])
  ) {
    return "Papelillos";
  }

  if (hasAny(titleOnly, ["boquilla", "boquillas", "tip", "tips", "filtro", "filtros"])) {
    return "Filtros y boquillas";
  }

  if (hasAny(titleOnly, ["cono", "conos", "blunt", "wrap"])) {
    return "Conos y blunts";
  }

  if (hasAny(titleOnly, ["bandeja", "tray", "cenicero", "ashtray"])) {
    return "Bandejas y ceniceros";
  }

  if (hasAny(titleOnly, ["contenedor", "container", "estuche", "bolso", "anti olor", "antiolor", "stash", "jar", "ocultacion", "guarda", "chestbag", "shoulderbag", "crossbag", "lonchera", "muslera", "tubo case", "porta joint", "cajita metalica", "porta papeles"])) {
    return "Contenedores y estuches";
  }

  if (hasAny(text, ["accesorios vaporizadores", "vaporizacion accesorios"]) && !hasAny(text, VAPE_EXCLUDED_TERMS)) {
    return VAPORIZER_REPLACEMENT_CATEGORY;
  }

  if (isPotentialCandidate(text)) {
    return "Otros parafernalia";
  }

  return null;
}

function isVaporizerAccessory(titleOnly: string, text: string) {
  if (hasAny(text, VAPE_EXCLUDED_TERMS)) {
    return false;
  }

  if (hasAny(titleOnly, ["sin bateria", "sin baterias", "sin pila", "sin pilas", "no incluye bateria"])) {
    return false;
  }

  if (/\bstarter\s*set\b/.test(titleOnly) && hasAny(text, ["storz", "bickel", "volcano", "mighty", "crafty", "venty"])) {
    return true;
  }
  if (/\bstarter\s*set\b/.test(titleOnly) && hasAny(text, ["dynavap", "davinci", "pax", "arizer"])) {
    return false;
  }

  return (
    hasAny(text, ["accesorios vaporizadores", "vaporizacion accesorios"]) ||
    (hasAny(text, ["vaporizador", "vaporizer"]) && hasAny(titleOnly, VAPE_ACCESSORY_TERMS)) ||
    (hasAny(text, ["airis", "airistech", "storz", "bickel", "dynavap", "davinci", "pax", "arizer", "xvape", "fenix", "focus v", "puffco", "yocan", "vivant", "volcano", "mighty", "crafty", "venty", "veazy"]) &&
      hasAny(titleOnly, VAPE_ACCESSORY_TERMS))
  );
}

function isDisposableVape(titleOnly: string) {
  return /\b(?:vaper|vape|recarga\s+vaporizador)\b/.test(titleOnly) || /\b(?:oxbar|svopp|p\d{4,5}|neo\s+p8000)\b/.test(titleOnly);
}

// SoloWeed compara parafernalia cannabica: los desechables de nicotina con sabores
// quedan FUERA del catalogo (decision del usuario, 27 jul 2026). Se excluyen al
// clasificar para que un scrape nuevo no los reintroduzca despues de despublicarlos.
//
// La lista blanca va PRIMERO y es la parte critica: "puff" matchea dentro de
// "Puffco", que vaporiza concentrados de cannabis y si pertenece al catalogo (~40
// productos). Lo mismo con Focus V, DynaVap, Storz & Bickel, DaVinci, Yocan y
// Airistech: vaporizadores herbales o de extractos, todos dentro.
const HERBAL_VAPE_BRANDS = /\b(?:puffco|focus\s*v|dynavap|storz|bickel|davinci|yocan|airistech|volcano|mighty|crafty|arizer|pax|xvape|fenix|herbva|veazy|naar)\b/;
const FLAVOUR_VAPE_BRANDS = /\b(?:oxbar|svopp|trifusion|nasty|fume|life\s*pod|innobar|fly\s+is)\b/;

/**
 * Hardware de vapeo de e-liquido RECARGABLE (pod kits, pod mods). No son
 * desechables, asi que las senales duras no los agarran, pero tampoco son
 * herbales ni de concentrados: fuera del catalogo por la misma decision del
 * usuario (ampliada el 27 jul 2026 tras encontrar 71 ofertas Vaporesso).
 *
 * Van DESPUES de la lista blanca herbal a proposito: una bateria 510 para
 * cartuchos de concentrado si pertenece al catalogo, y varias las venden marcas
 * que tambien hacen pods. Medido antes de aplicar: 112 ofertas afectadas, 0
 * curadas y 0 con senal de "510 / cartridge / concentrado / wax / dab".
 */
const ELIQUID_HARDWARE_BRANDS = /\b(?:vaporesso|smok|voopoo|geekvape|uwell|vaporlax|elf\s*bar|wotofo|nexpod|nexbar)\b/;
const ELIQUID_HARDWARE_SIGNALS = /\b(?:pod\s*kit|pod\s*system|pod\s*mod|e-?liquids?)\b/;
/**
 * `\bp\s?\d{4,5}\b` es el CODIGO DE MODELO que trae el recuento de puffs sin la
 * palabra "puffs": P8000, P20000, P28000, P30000, P45000. Sin el, la lista blanca
 * herbal dejaba entrar toda la linea "Airis Neo P8000 <sabor>" porque el titulo
 * dice "Airistech", que si vende herbales legitimos (Herbva, Nokiva, ambos
 * curados). El caso lo destapo r59: el ejecutor propuso 5 productos nuevos de
 * sabores (Strawberry Banana, Black Ice 5%, Sakura Grape Ice) siguiendo la regla
 * correcta -- preguntarle al clasificador -- y el clasificador dijo que si.
 *
 * Medido antes de aplicar (28 jul 2026): 94 ofertas con el codigo en el titulo,
 * **0 curadas**; delta real dentro->fuera = **26 ofertas, 0 curadas**
 * (Airis Neo P8000 en piranha/growbarato/astro + 2 WiWi Plus P32000). Cero
 * falsos positivos sobre vaporizadores herbales o de concentrados.
 */
const FLAVOUR_VAPE_SIGNALS = /\b(?:\d{1,3}[.,]?\d{3}\s*puffs?|\d{4,5}\s*puffs?|p\s?\d{4,5}|vaporizador\s+desechable|nicotina|\d+\s*mg\/ml|e-?liquid|esencia\s+salt)\b/;

function isOutOfScopeVape(titleOnly: string, text: string) {
  // Las senales duras mandan sobre la lista blanca: hay desechables que llevan en el
  // nombre comercial una palabra de marca herbal ("Fume Vaporizador Desechable Nicky
  // Jam 15.000 Puffs - Fenix"). Si el titulo dice desechable, puffs, nicotina o mg/ml,
  // no hay ambiguedad posible.
  if (FLAVOUR_VAPE_SIGNALS.test(titleOnly)) {
    return true;
  }
  if (HERBAL_VAPE_BRANDS.test(text)) {
    return false;
  }
  return (
    FLAVOUR_VAPE_BRANDS.test(titleOnly) ||
    ELIQUID_HARDWARE_BRANDS.test(text) ||
    ELIQUID_HARDWARE_SIGNALS.test(titleOnly)
  );
}

function isExtractVape(titleOnly: string) {
  if (hasAny(titleOnly, VAPE_ACCESSORY_TERMS)) return false;

  return /\b(?:puffco|doteco|apx\s+volt|wax\s+pen|hot\s+knife|dabber\s+electrico|cartridges?\s+510|bateria\s+510|bater[ií]a\s+510)\b/.test(titleOnly) ||
    (/\bvaporizador\b/.test(titleOnly) && /\b(?:extractos?|concentrados?|wax|cartridges?)\b/.test(titleOnly));
}

function hasKnownBongModel(text: string) {
  return /\b(?:r3\s+mini|big\s+blow|bongbastic|classic\s+ice|color\s+cube|double\s+shot|fat\s+candy|headshot|heavy\s+trash|honey\s+waffle|jelly\s+drop|jelly\s+fish|km3|little\s+buchner|mad\s+professor|medusa|mercurial\s+kh1|pocket\s+bell|prisma|roller\s+coaster|the\s+(?:sheikh|trash)|tiny\s+bell|water\s+splash|glycerin\s+green\s+avalanche)\b/.test(text);
}

function isHerbalVaporizer(titleOnly: string, text: string) {
  if (!hasAny(text, ["vaporizador", "vaporizer", "storz", "bickel", "dynavap", "davinci", "pax", "arizer", "xvape", "fenix", "herbva", "veazy", "volcano", "mighty", "crafty", "hierbas secas", "herbal"])) {
    return false;
  }

  if (hasAny(titleOnly, VAPE_EXCLUDED_TERMS)) {
    return false;
  }

  return true;
}

export function isPotentialCandidate(value: string) {
  const text = normalizeForSearch(value);
  return CANDIDATE_KEYWORDS.some((keyword) => text.includes(keyword)) || getCandidateBrandKey(text) !== "generico";
}

export function isAllowedUrl(value: string, baseUrl: string) {
  try {
    const url = new URL(value);
    const base = new URL(baseUrl);
    const path = normalizeForSearch(url.pathname);

    if (url.hostname !== base.hostname) {
      return false;
    }

    return !DISALLOWED_PATH_PARTS.some((part) => path.includes(part));
  } catch {
    return false;
  }
}

export function isLikelyProductUrl(value: string) {
  try {
    const url = new URL(value);
    const path = url.pathname.toLowerCase();

    if (url.hostname === "piranha.cl" || url.hostname === "www.growbaratochile.cl") {
      return path.endsWith(".html");
    }

    return path !== "/";
  } catch {
    return false;
  }
}

export function isDiscoveryUrl(value: string, baseUrl: string) {
  try {
    const url = new URL(value);
    const base = new URL(baseUrl);
    const path = url.pathname.toLowerCase();

    if (url.hostname !== base.hostname || path === "/") {
      return false;
    }

    if (url.searchParams.has("page")) {
      return true;
    }

    if (url.hostname === "piranha.cl" || url.hostname === "www.growbaratochile.cl") {
      return !path.endsWith(".html");
    }

    return !hasProductLikeMetaPath(path) || path.split("/").filter(Boolean).length > 1;
  } catch {
    return false;
  }
}

function hasProductLikeMetaPath(path: string) {
  return CANDIDATE_KEYWORDS.some((keyword) => path.includes(keyword.replace(/\s+/g, "-")));
}

export function isRetryableHttpStatus(status: number) {
  return status === 408 || status === 425 || status === 429 || (status >= 500 && status <= 599);
}

export async function fetchText(
  url: string,
  options?: {
    maxAttempts?: number;
    baseDelayMs?: number;
    fetchImpl?: typeof fetch;
    sleep?: (ms: number) => Promise<void>;
  },
) {
  const maxAttempts = Math.max(1, options?.maxAttempts ?? 3);
  const baseDelayMs = options?.baseDelayMs ?? 300;
  const fetchImpl = options?.fetchImpl ?? fetch;
  const sleep = options?.sleep ?? delay;

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetchImpl(url, {
        signal: controller.signal,
        headers: {
          "user-agent": "SoloWeedBot/0.1 (+https://soloweed.store; price comparison)",
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
      });

      if (!response.ok) {
        const httpError = new Error(`HTTP ${response.status}`);
        if (attempt < maxAttempts && isRetryableHttpStatus(response.status)) {
          lastError = httpError;
          await sleep(baseDelayMs * attempt);
          continue;
        }
        throw httpError;
      }

      return await response.text();
    } catch (error) {
      lastError = error;
      const message = getErrorMessage(error);
      const nonRetryableHttp = /^HTTP (\d{3})$/.exec(message);
      if (nonRetryableHttp && !isRetryableHttpStatus(Number(nonRetryableHttp[1]))) {
        throw error;
      }
      if (attempt >= maxAttempts) {
        throw error;
      }
      await sleep(baseDelayMs * attempt);
    } finally {
      clearTimeout(timeout);
    }
  }

  throw lastError instanceof Error ? lastError : new Error(getErrorMessage(lastError));
}

function normalizeUrl(value: string | undefined | null, baseUrl: string) {
  if (!value) {
    return null;
  }

  try {
    const url = new URL(value, baseUrl);
    url.hash = "";

    for (const key of Array.from(url.searchParams.keys())) {
      if (/^utm_/i.test(key) || ["fbclid", "gclid", "srsltid"].includes(key.toLowerCase())) {
        url.searchParams.delete(key);
      }
    }

    return url.toString();
  } catch {
    return null;
  }
}

function meta($: ReturnType<typeof load>, attr: "name" | "property", value: string) {
  return cleanOptional($(`meta[${attr}='${value}']`).attr("content"));
}

function parsePrice(value: unknown) {
  const text = asText(value)?.trim();

  if (!text) {
    return undefined;
  }

  if (/^\d+$/.test(text)) {
    return Number(text);
  }

  const decimalMatch = text.match(/^\d+[.,]\d{1,2}$/);

  if (decimalMatch) {
    return Math.round(Number(text.replace(",", ".")));
  }

  const onlyDigits = text.replace(/\D/g, "");

  if (!onlyDigits) {
    return undefined;
  }

  return Number(onlyDigits);
}

function extractDatalayerPrice(html: string) {
  const match = html.match(/["']price["']\s*:\s*["']?(\d{3,})/i);
  return match ? Number(match[1]) : undefined;
}

function slugify(value: string) {
  const slug = normalizeForSearch(value)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);

  return slug || "producto";
}

// Exportada para que el backfill de entidades recalcule `normalizedTitle` /
// `normalizedName` con EXACTAMENTE la misma funcion que usa el scraper.
export function normalizeForSearch(value: string) {
  return value
    .replace(/¼/g, "1/4")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&amp;/g, "&")
    .toLowerCase()
    .replace(/([a-z])(?=1\s*(?:1\s*\/\s*4|-\s*14|\s+14)\b)/g, "$1 ")
    .replace(/\b(\d+)[-\s]*(pisos?|piezas?|pcs|pieces)\b/g, " $1 partes ")
    .replace(/[^a-z0-9\s\-/&.]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sanitizeText(value: string) {
  return new TextDecoder("utf-8", { fatal: false })
    .decode(new TextEncoder().encode(value));
}

// Las entidades se decodifican AL GUARDAR (no solo al renderizar): un `&amp;`
// persistido se re-escapa en el render -> "Storz &amp; Bickel" en la ficha, y
// ademas contamina todo consumidor que no sea el render (CSV, matching, IA).
// decodeHtmlEntities decodifica dos veces, que es lo que hace falta para los
// titulos doble-escapados de Fumetas ("Wake &amp;amp; Bake").
function cleanText(value: unknown) {
  return sanitizeText(
    decodeHtmlEntities(String(value ?? ""))
      .replace(/\s+/g, " ")
      .trim(),
  );
}

function cleanOptional(value: unknown) {
  const text = cleanText(value);
  return text || undefined;
}

function asText(value: unknown) {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return undefined;
}

function getRecord(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  return value as Record<string, unknown>;
}

function isInStock(availability?: string) {
  const value = normalizeForSearch(availability ?? "");

  if (!value) {
    return true;
  }

  return !hasAny(value, ["outofstock", "out of stock", "agotado", "no disponible", "unavailable"]);
}

function hasAny(value: string, terms: string[]) {
  return terms.some((term) => value.includes(term));
}

function decodeXml(value: string) {
  // Los sitemaps de PrestaShop (Piranha/GrowBarato) envuelven cada <loc> en
  // CDATA; su contenido es literal, no lleva entidades que decodificar.
  const cdata = value.trim().match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  if (cdata) {
    return cdata[1].trim();
  }

  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function basePageUrl(offerUrl: string) {
  return offerUrl.split("?variant=")[0];
}

function hasSoftRedirect(html: string, pageUrl: string) {
  const canonical = load(html)("link[rel='canonical']").attr("href");
  if (!canonical) {
    return false;
  }

  try {
    const requestedPath = new URL(pageUrl).pathname.replace(/\/$/, "");
    const canonicalPath = new URL(canonical, pageUrl).pathname.replace(/\/$/, "");
    return requestedPath !== canonicalPath;
  } catch {
    return false;
  }
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

// Solo ejecutar el scrape en invocacion directa (npm run scrape); otros scripts
// importan helpers de este archivo y no deben disparar un scrape completo.
const isDirectRun = process.argv[1]
  ? import.meta.url === pathToFileURL(process.argv[1]).href
  : false;

if (isDirectRun) {
  runScrape()
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
