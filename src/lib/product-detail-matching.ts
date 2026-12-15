import { KNOWN_BRAND_PHRASES } from "@/lib/matching-constants";
import {
  countIntersection,
  getRawTrayModel,
  getAccessoryKind,
  hasAnyToken,
  hasIntersection,
  hasCompatibleSize,
  hasHardModelConflict,
  hasAccessoryKindConflict,
  hasRawTrayModelConflict,
} from "@/lib/matching-utils";

export type SortableOffer = {
  id: number;
  inStock: boolean;
  price: number;
  lastSeenAt: Date;
};

export type MatchableOffer = {
  brand: string | null;
  category: string;
  id: number;
  title: string;
  url?: string;
};

export function compareMatchedOffers<T extends SortableOffer>(first: T, second: T) {
  if (first.inStock !== second.inStock) {
    return first.inStock ? -1 : 1;
  }

  if (first.price !== second.price) {
    return first.price - second.price;
  }

  return second.lastSeenAt.getTime() - first.lastSeenAt.getTime();
}

export function buildStorePrices<TStore extends { id: number }, TOffer extends SortableOffer & MatchableOffer & { storeId: number }>(
  stores: TStore[],
  offers: TOffer[],
  seedOffers: MatchableOffer[],
) {
  const offersByStore = new Map<number, TOffer[]>();

  for (const offer of offers) {
    const storeOffers = offersByStore.get(offer.storeId) ?? [];
    storeOffers.push(offer);
    offersByStore.set(offer.storeId, storeOffers);
  }

  return stores.map((store) => {
    const storeOffers = [...(offersByStore.get(store.id) ?? [])].sort((first, second) =>
      compareOffers(first, second, seedOffers),
    );

    return {
      store,
      offers: storeOffers,
      offer: storeOffers[0],
    };
  });
}

function compareOffers<T extends SortableOffer & MatchableOffer>(first: T, second: T, seedOffers: MatchableOffer[]) {
  const firstScore = getBestMatchScore(seedOffers, first);
  const secondScore = getBestMatchScore(seedOffers, second);

  if (Math.abs(firstScore - secondScore) > 0.01) {
    return secondScore - firstScore;
  }

  if (first.inStock !== second.inStock) {
    return first.inStock ? -1 : 1;
  }

  if (first.price !== second.price) {
    return first.price - second.price;
  }

  return second.lastSeenAt.getTime() - first.lastSeenAt.getTime();
}

function getBestMatchScore(seedOffers: MatchableOffer[], candidateOffer: MatchableOffer) {
  if (seedOffers.length === 0) {
    return 0;
  }

  return Math.max(...seedOffers.map((seedOffer) => getMatchScore(seedOffer, candidateOffer)));
}

const MATCH_THRESHOLD = 0.72;

const GENERIC_MATCH_TOKENS = new Set([
  "accesorio",
  "accesorios",
  "articulo",
  "articulos",
  "aleatoria",
  "aleatorio",
  "aprox",
  "aproximado",
  "activado",
  "activo",
  "bandeja",
  "bandejas",
  "bong",
  "bongs",
  "boquilla",
  "boquillas",
  "brand",
  "cachimba",
  "cachimbas",
  "cenicero",
  "ceniceros",
  "chile",
  "cierre",
  "cl",
  "cm",
  "compacto",
  "compartidor",
  "compartimento",
  "compartimentos",
  "con",
  "de",
  "del",
  "diseno",
  "duradero",
  "el",
  "eleccion",
  "en",
  "encendedor",
  "encendedores",
  "fumar",
  "fumador",
  "fumadores",
  "filtro",
  "filtros",
  "gb",
  "generico",
  "grinder",
  "green",
  "growbarato",
  "hoja",
  "hojas",
  "kushbreak",
  "la",
  "las",
  "liar",
  "los",
  "m",
  "marihuana",
  "metalico",
  "metalica",
  "model",
  "modelo",
  "ml",
  "mm",
  "moledor",
  "moledores",
  "neodimio",
  "new",
  "papel",
  "papeles",
  "papeleria",
  "papelillo",
  "papelillos",
  "para",
  "parafernalia",
  "parte",
  "partes",
  "pipa",
  "pipas",
  "pieza",
  "piezas",
  "piso",
  "pisos",
  "piranha",
  "producto",
  "productos",
  "recargable",
  "resistente",
  "shop",
  "sin",
  "smokeshop",
  "soplete",
  "sopletes",
  "tray",
  "the",
  "tienda",
  "tamiz",
  "tip",
  "tips",
  "ultra",
  "usar",
  "uso",
  "variado",
  "variados",
  "variedad",
  "variedades",
  "vaporizador",
  "vaporizadores",
  "y",
]);

const OPTIONAL_DESCRIPTOR_TOKENS = new Set([
  "amarillo",
  "animal",
  "azul",
  "black",
  "blanco",
  "blue",
  "celeste",
  "clear",
  "color",
  "colores",
  "dorado",
  "gold",
  "green",
  "morado",
  "natural",
  "negra",
  "negro",
  "pink",
  "plateado",
  "print",
  "purple",
  "red",
  "rojo",
  "rose",
  "silver",
  "transparente",
  "verde",
  "white",
]);

const EXCLUSIVE_DESCRIPTOR_GROUPS = [
  ["amarillo"],
  ["animal"],
  ["azul", "blue", "celeste"],
  ["black", "negra", "negro"],
  ["blanco", "white"],
  ["clear", "transparente"],
  ["dorado", "gold"],
  ["green", "verde"],
  ["morado", "purple"],
  ["pink", "rose"],
  ["plateado", "silver"],
  ["print"],
  ["red", "rojo"],
];

const EXCLUSIVE_DESCRIPTOR_KEYS = new Map<string, string>(
  EXCLUSIVE_DESCRIPTOR_GROUPS.flatMap((group) => group.map((token) => [token, group[0]] as const)),
);

const DESCRIPTOR_WILDCARD_TOKENS = new Set(["color", "colores"]);

const VARIANT_MATCH_TOKENS = new Set([
  "bamboo",
  "carbon",
  "canamo",
  "acrilico",
  "aluminio",
  "aluminum",
  "classic",
  "ceramic",
  "ceramics",
  "ceramica",
  "ceramico",
  "carton",
  "cartonico",
  "cardboard",
  "carbon",
  "borosilicato",
  "borosilicate",
  "extra-fino",
  "extrafino",
  "glass",
  "cuarzo",
  "hemp",
  "madera",
  "menthol",
  "mentolado",
  "metalica",
  "metalico",
  "organico",
  "plastic",
  "plastico",
  "premium",
  "pyrex",
  "quartz",
  "regular",
  "silicona",
  "silicone",
  "ultrafino",
  "ultimate",
  "unbleached",
  "vidrio",
  "virgin",
  "x-pert",
  "xpert",
]);

const VARIANT_MATCH_KEYS = new Map([
  ["aluminio", "metal"],
  ["aluminum", "metal"],
  ["canamo", "hemp"],
  ["ceramic", "ceramic"],
  ["ceramics", "ceramic"],
  ["ceramica", "ceramic"],
  ["ceramico", "ceramic"],
  ["carton", "paper"],
  ["cartonico", "paper"],
  ["cardboard", "paper"],
  ["carbon", "carbon"],
  ["borosilicato", "glass"],
  ["borosilicate", "glass"],
  ["cuarzo", "quartz"],
  ["pyrex", "glass"],
  ["quartz", "quartz"],
  ["vidrio", "glass"],
  ["hemp", "hemp"],
  ["metalica", "metal"],
  ["metalico", "metal"],
  ["plastic", "plastic"],
  ["plastico", "plastic"],
  ["silicona", "silicone"],
  ["silicone", "silicone"],
]);

const MATERIAL_VARIANT_KEYS = new Set(["acrilico", "carbon", "ceramic", "glass", "madera", "metal", "paper", "plastic", "silicone"]);

const BRAND_SIZE_MATCH_CATEGORIES = new Set([
  "accesorios de extraccion",
  "conos y blunts",
  "contenedores y estuches",
  "encendedores y sopletes",
  "filtros y boquillas",
  "limpieza",
  "papelillos",
  "repuestos para bongs y vaporizadores",
]);

const BRAND_MODEL_MATCH_CATEGORIES = new Set([
  "accesorios de extraccion",
  "bandejas y ceniceros",
  "bongs",
  "contenedores y estuches",
  "encendedores y sopletes",
  "filtros y boquillas",
  "limpieza",
  "moledores",
  "papelillos",
  "pipas",
  "repuestos para bongs y vaporizadores",
  "vaporizadores herbales",
]);

const EXCLUSIVE_OPTION_TOKENS = new Set([
  "boquilla",
  "boquillas",
  "filtro",
  "filtros",
  "insert",
  "kit",
  "king-size",
  "pre-rolled",
  "pre-rolado",
  "pre-rolados",
  "roll",
  "rollo",
  "sabanas",
  "slim",
  "tip",
  "tips",
]);

type ComparableProfile = {
  accessoryKind: string | null;
  brandTokens: Set<string>;
  category: string;
  coreTokens: Set<string>;
  descriptors: Set<string>;
  identifiers: Set<string>;
  sizes: Set<string>;
  tokens: Set<string>;
  variants: Set<string>;
};

export function areEquivalentOffers(seedOffer: MatchableOffer, candidateOffer: MatchableOffer) {
  if (seedOffer.id === candidateOffer.id) {
    return true;
  }

  return getMatchScore(seedOffer, candidateOffer) >= MATCH_THRESHOLD;
}

function getMatchScore(seedOffer: MatchableOffer, candidateOffer: MatchableOffer) {
  const seed = buildComparableProfile(seedOffer);
  const candidate = buildComparableProfile(candidateOffer);

  if (
    seed.category === "accesorios de extraccion" ||
    candidate.category === "accesorios de extraccion" ||
    seed.category === "limpieza" ||
    candidate.category === "limpieza" ||
    seed.category === "otros parafernalia" ||
    candidate.category === "otros parafernalia" ||
    seed.category === "vaporizadores electronicos" ||
    candidate.category === "vaporizadores electronicos"
  ) {
    return 0;
  }

  if (!areCompatibleCategories(seed.category, candidate.category)) {
    return 0;
  }

  if (hasAccessoryKindConflictLocal(seed, candidate)) {
    return 0;
  }

  if (hasRawTrayModelConflictLocal(seed, candidate)) {
    return 0;
  }

  if (seed.brandTokens.size > 0 && !hasIntersection(seed.brandTokens, candidate.tokens)) {
    return 0;
  }

  if (
    seed.brandTokens.size > 0 &&
    candidate.brandTokens.size > 0 &&
    !hasIntersection(seed.brandTokens, candidate.brandTokens)
  ) {
    return 0;
  }

  if (hasExclusiveMismatch(seed, candidate)) {
    return 0;
  }

  if (hasDescriptorMismatch(seed, candidate)) {
    return 0;
  }

  if (hasIdentifierMismatch(seed, candidate)) {
    return 0;
  }

  if (hasCoreMismatch(seed, candidate)) {
    return 0;
  }

  if (seed.sizes.size > 0 && candidate.sizes.size === 0 && !canMatchWithoutCandidateSize(seed, candidate)) {
    return 0;
  }

  if (seed.sizes.size > 0 && candidate.sizes.size > 0 && !hasCompatibleSize(seed.sizes, candidate.sizes)) {
    return 0;
  }

  if (seed.variants.size > 0 && candidate.variants.size > 0 && !hasIntersection(seed.variants, candidate.variants) && !canIgnoreFilterVariantMismatch(seed, candidate)) {
    return 0;
  }

  const brandMatches = seed.brandTokens.size > 0 && hasIntersection(seed.brandTokens, candidate.tokens);
  const sizeMatches = seed.sizes.size > 0 && hasCompatibleSize(seed.sizes, candidate.sizes);
  const variantMatches = seed.variants.size > 0 && hasIntersection(seed.variants, candidate.variants);
  const identifierMatches = seed.identifiers.size > 0 && hasIntersection(seed.identifiers, candidate.identifiers);
  const overlap = countIntersection(seed.coreTokens, candidate.coreTokens);
  const seedCoverage = overlap / Math.max(seed.coreTokens.size, 1);
  const candidateCoverage = overlap / Math.max(candidate.coreTokens.size, 1);
  const brandBonus = brandMatches ? 0.12 : 0;
  const sizeBonus = sizeMatches ? 0.14 : 0;
  const variantBonus = variantMatches ? 0.1 : 0;
  const descriptorBonus = getDescriptorBonus(seed, candidate);
  const identifierBonus = identifierMatches ? 0.12 : 0;
  let score = seedCoverage * 0.5 + candidateCoverage * 0.2 + brandBonus + sizeBonus + variantBonus + descriptorBonus + identifierBonus;

  if (hasStrongMoledorStructure(seed, candidate) && !hasHardModelConflict(seed.coreTokens, candidate.coreTokens) && overlap >= 2) {
    score = Math.max(score, 0.72);
  }

  if (canMatchBySharedModel(seed, candidate, brandMatches, overlap, variantMatches, sizeMatches, identifierMatches)) {
    score = Math.max(score, 0.72);
  }

  if (canMatchRawTray(seed, candidate, brandMatches, variantMatches, overlap)) {
    score = Math.max(score, 0.72);
  }

  if (canMatchByStructuredSignals(seed, candidate, brandMatches, variantMatches, sizeMatches, identifierMatches)) {
    score = Math.max(score, 0.72);
  }

  if (canMatchFilterTips(seed, candidate, brandMatches, variantMatches, sizeMatches, identifierMatches, overlap)) {
    score = Math.max(score, 0.72);
  }

  return score;
}

function buildComparableProfile(offer: MatchableOffer) {
  const text = normalizeForMatching(`${offer.brand ?? ""} ${cleanMatchTitle(offer.title)} ${getMatchUrlPath(offer.url)}`);
  const brandText = normalizeForMatching(offer.brand ?? "");
  const tokens = tokenizeMatchText(text);
  const brandTokens = new Set([
    ...[...tokenizeMatchText(brandText)].filter((token) => token && !isIgnoredMatchToken(token)),
    ...extractKnownBrandTokens(text),
  ]);
  const descriptors = new Set([...tokens].filter((token) => OPTIONAL_DESCRIPTOR_TOKENS.has(token)));
  const sizes = new Set([...tokens].filter(isSizeToken).map(getSizeMatchKey));
  const variants = new Set([...tokens].filter((token) => VARIANT_MATCH_TOKENS.has(token)).map(getVariantMatchKey));
  const identifiers = new Set([...tokens].filter((token) => isIdentifierToken(token) && !sizes.has(token) && !isMatchSizeResidue(token, sizes)));
  const coreTokens = new Set(
    [...tokens].filter(
      (token) =>
        !isIgnoredMatchToken(token) &&
        !brandTokens.has(token) &&
        !isSizeToken(token) &&
        !isMatchSizeResidue(token, sizes) &&
        !identifiers.has(token) &&
        !OPTIONAL_DESCRIPTOR_TOKENS.has(token) &&
        !VARIANT_MATCH_TOKENS.has(token),
    ),
  );

  return {
    accessoryKind: getAccessoryKind(tokens),
    brandTokens,
    category: normalizeForMatching(offer.category),
    coreTokens,
    descriptors,
    identifiers,
    sizes,
    tokens,
    variants,
  } satisfies ComparableProfile;
}

function cleanMatchTitle(value: string) {
  return value
    .replace(/&quot;/g, '"')
    .replace(/\s*\|\s*PIRANHA\s*$/i, "")
    .replace(/\s*-\s*GB The Green Brand\s*$/i, "")
    .replace(/\s*-\s*Grow\s*Barato\s*Chile\s*$/i, "")
    .replace(/\s*\((?:color|diseno)\s+(?:a\s+eleccion|aleatorio)\)\s*/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getMatchUrlPath(value?: string) {
  if (!value) {
    return "";
  }

  try {
    const segments = new URL(value).pathname.split("/").filter(Boolean);
    return (segments[segments.length - 1] ?? "").replace(/\.(?:html?|php|aspx?)$/i, " ");
  } catch {
    return value;
  }
}

function areCompatibleCategories(first: string, second: string) {
  return first === second;
}

function getVariantMatchKey(token: string) {
  return VARIANT_MATCH_KEYS.get(token) ?? token;
}

function extractKnownBrandTokens(text: string) {
  const brandTokens = new Set<string>();
  const tokens = tokenizeMatchText(text);

  for (const brand of KNOWN_BRAND_PHRASES) {
    const normalizedBrand = normalizeForMatching(brand);
    const parts = [...tokenizeMatchText(normalizedBrand)].filter(Boolean);

    if (parts.length > 0 && parts.every((part) => tokens.has(part))) {
      parts.forEach((part) => brandTokens.add(part));
    }
  }

  return brandTokens;
}

function tokenizeMatchText(text: string) {
  const tokens = new Set(text.split(/[\s/-]+/).filter(Boolean));

  for (const compound of ["1-1/4", "extra-fino", "king-size", "pre-rolled", "pre-picada", "pre-rolado", "ultrafino", "x-pert"]) {
    if (text.includes(compound)) {
      tokens.add(compound);
    }
  }

  for (const match of text.matchAll(/\b\d+-partes\b/g)) {
    tokens.add(match[0]);
  }

  return tokens;
}

function normalizeForMatching(value: string) {
  return value
    .replace(/½/g, "1/2")
    .replace(/¼/g, "1/4")
    .replace(/¾/g, "3/4")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&amp;/g, "&")
    .toLowerCase()
    .replace(/([a-z])(?=1\s*(?:1\s*\/\s*4|-\s*14|\s+14)\b)/g, "$1 ")
    .replace(/\b1\s*(?:u|un|und|ud)\b-?/g, " ")
    .replace(/\b(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)\s*(cm|mm)\b/g, (_, width: string, height: string, unit: string) => {
      return ` ${width.replace(",", ".")}${unit} ${height.replace(",", ".")}${unit} `;
    })
    .replace(/\b(\d+(?:[.,]\d+)?)\s*(cm|mm|ml|cc|oz|gr|g|lts?|litros?|mts?|metros?)\b/g, (_, amount: string, unit: string) => {
      const normalizedUnit = unit.replace(/^litros?$/, "l").replace(/^lts?$/, "l").replace(/^metros?$/, "m").replace(/^mts?$/, "m");
      return ` ${amount.replace(",", ".")}${normalizedUnit} `;
    })
    .replace(/\b(\d+)[-\s]*(partes?|pisos?|piezas?|pcs|pieces)\b/g, " $1-partes ")
    .replace(/\b1\s*-\s*1\s*\/\s*4\b/g, " 1-1/4 ")
    .replace(/\b1\s*\.\s*1\s*\/\s*4\b/g, " 1-1/4 ")
    .replace(/\b11\s*\/\s*4\b/g, " 1-1/4 ")
    .replace(/\b1\s+1\s*\/\s*4\b/g, " 1-1/4 ")
    .replace(/\b1\s*-\s*14\b/g, " 1-1/4 ")
    .replace(/\b1\s+14\b/g, " 1-1/4 ")
    .replace(/\b114\b/g, " 1-1/4 ")
    .replace(/\bextra\s*finos?\b/g, " extra-fino ")
    .replace(/\bking\s*size\b|\bking-size\b|\bkingsize\b|\bks\b/g, " king-size ")
    .replace(/\bpre\s*-?\s*rolled\b/g, " pre-rolled ")
    .replace(/\bpre\s*-?\s*enrolad[oa]s?\b/g, " pre-rolled ")
    .replace(/\bpre\s*-?\s*picad[oa]s?\b/g, " pre-picada ")
    .replace(/\bpre\s*-?\s*rolados?\b/g, " pre-rolado ")
    .replace(/\bcarbon\s+activ(?:o|ado)\b/g, " carbon ")
    .replace(/\bcarbons?\b/g, " carbon ")
    .replace(/\bultra\s*finos?\b/g, " ultrafino ")
    .replace(/\bx[\s-]?pert\b/g, " x-pert ")
    .replace(/[^a-z0-9\s/.-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isIgnoredMatchToken(token: string) {
  return (
    GENERIC_MATCH_TOKENS.has(token) ||
    OPTIONAL_DESCRIPTOR_TOKENS.has(token) ||
    token.length <= 1 ||
    token === "u" ||
    token === "un" ||
    token === "una" ||
    token === "unidad" ||
    token === "unidades" ||
    /^\d+u?$/.test(token)
  );
}

function isSizeToken(token: string) {
  return (
    token === "1-1/4" ||
    token === "king-size" ||
    token === "slim" ||
    /^\d+(?:\.\d+)?(cm|mm|ml|cc|oz|g|gr|l|m)$/.test(token) ||
    /^\d+-partes$/.test(token)
  );
}

function getSizeMatchKey(token: string) {
  const dimension = token.match(/^(\d+(?:\.\d+)?)(cm|mm)$/);

  if (dimension) {
    const amount = Number(dimension[1]);
    const millimeters = dimension[2] === "cm" ? amount * 10 : amount;

    return `${Math.round(millimeters)}mm`;
  }

  const volume = token.match(/^(\d+(?:\.\d+)?)(cc|ml)$/);

  if (volume) {
    return `${Math.round(Number(volume[1]))}ml`;
  }

  return token;
}

function isMatchSizeResidue(token: string, sizes: Set<string>) {
  if (sizes.has("1-1/4") && (token === "14" || token === "114")) {
    return true;
  }

  if (/^\d+(?:\.\d+)?(?:cm|mm|cc|ml)$/.test(token) && sizes.has(getSizeMatchKey(token))) {
    return true;
  }

  if (/^\d+$/.test(token) && (sizes.has(`${token}mm`) || sizes.has(`${Number(token) * 10}mm`))) {
    return true;
  }

  return false;
}



function canMatchWithoutCandidateSize(seed: ComparableProfile, candidate: ComparableProfile) {
  if (seed.category === candidate.category && seed.category !== "otros parafernalia") {
    return (
      hasIntersection(seed.brandTokens, candidate.brandTokens) &&
      (hasIntersection(seed.coreTokens, candidate.coreTokens) || hasIntersection(seed.identifiers, candidate.identifiers))
    );
  }

  return (
    seed.category === "moledores" &&
    candidate.category === "moledores" &&
    (hasIntersection(seed.coreTokens, candidate.coreTokens) || hasIntersection(seed.identifiers, candidate.identifiers))
  );
}

function isIdentifierToken(token: string) {
  return /^[a-z]+\d+[a-z0-9-]*$/.test(token) || /^\d+[a-z]+[a-z0-9-]*$/.test(token) || /^\d+u$/.test(token) || /^\d{2,}$/.test(token);
}

function hasExclusiveMismatch(first: ComparableProfile, second: ComparableProfile) {
  for (const token of EXCLUSIVE_OPTION_TOKENS) {
    if (isFilterTipToken(token) && first.category === "filtros y boquillas" && second.category === "filtros y boquillas") {
      continue;
    }

    const firstHasToken = first.tokens.has(token);
    const secondHasToken = second.tokens.has(token);

    if (firstHasToken !== secondHasToken) {
      if (token === "slim" && isPapelilloKingSizeMatch(first, second)) {
        continue;
      }

      return true;
    }
  }

  return false;
}

function isFilterTipToken(token: string) {
  return token === "boquilla" || token === "boquillas" || token === "filtro" || token === "filtros" || token === "tip" || token === "tips";
}

function isPapelilloKingSizeMatch(first: ComparableProfile, second: ComparableProfile) {
  return (
    first.category === "papelillos" &&
    second.category === "papelillos" &&
    first.tokens.has("king-size") &&
    second.tokens.has("king-size")
  );
}

function hasDescriptorMismatch(first: ComparableProfile, second: ComparableProfile) {
  if (canIgnoreFilterDescriptorMismatch(first, second)) {
    return false;
  }

  const firstExclusive = getExclusiveDescriptorKeys(first.descriptors);
  const secondExclusive = getExclusiveDescriptorKeys(second.descriptors);

  if (firstExclusive.size > 0 && secondExclusive.size > 0) {
    if (hasDescriptorWildcard(first) || hasDescriptorWildcard(second)) {
      return false;
    }

    return !hasIntersection(firstExclusive, secondExclusive);
  }

  return first.descriptors.size > 0 && second.descriptors.size > 0 && !hasIntersection(first.descriptors, second.descriptors);
}

function canIgnoreFilterDescriptorMismatch(first: ComparableProfile, second: ComparableProfile) {
  return (
    first.category === "filtros y boquillas" &&
    second.category === "filtros y boquillas" &&
    hasIntersection(first.brandTokens, second.brandTokens) &&
    hasIntersection(first.variants, second.variants) &&
    hasCompatibleSize(first.sizes, second.sizes)
  );
}

function getExclusiveDescriptorKeys(descriptors: Set<string>) {
  const keys = new Set<string>();

  for (const descriptor of descriptors) {
    const key = EXCLUSIVE_DESCRIPTOR_KEYS.get(descriptor);

    if (key) {
      keys.add(key);
    }
  }

  return keys;
}

function hasDescriptorWildcard(profile: ComparableProfile) {
  return (
    hasIntersection(profile.descriptors, DESCRIPTOR_WILDCARD_TOKENS) ||
    hasAnyToken(profile.tokens, ["aleatorio", "aleatoria", "eleccion", "variado", "variados", "variedad", "variedades"])
  );
}

function hasIdentifierMismatch(first: ComparableProfile, second: ComparableProfile) {
  return first.identifiers.size > 0 && second.identifiers.size > 0 && !hasIntersection(first.identifiers, second.identifiers);
}

function hasCoreMismatch(first: ComparableProfile, second: ComparableProfile) {
  if (first.category !== "moledores" || second.category !== "moledores") {
    return false;
  }

  if (hasStrongMoledorStructure(first, second) && !hasHardModelConflict(first.coreTokens, second.coreTokens)) {
    return false;
  }

  if (hasIntersection(first.identifiers, second.identifiers)) {
    return false;
  }

  if (first.coreTokens.size === 0 && second.coreTokens.size === 0) {
    return false;
  }

  return !hasIntersection(first.coreTokens, second.coreTokens);
}

function hasStrongMoledorStructure(first: ComparableProfile, second: ComparableProfile) {
  return (
    hasIntersection(first.brandTokens, second.brandTokens) &&
    hasCompatibleSize(first.sizes, second.sizes) &&
    hasIntersection(getMaterialVariants(first.variants), getMaterialVariants(second.variants))
  );
}

function canMatchBySharedModel(
  seed: ComparableProfile,
  candidate: ComparableProfile,
  brandMatches: boolean,
  overlap: number,
  variantMatches: boolean,
  sizeMatches: boolean,
  identifierMatches: boolean,
) {
  return (
    seed.category === candidate.category &&
    BRAND_MODEL_MATCH_CATEGORIES.has(seed.category) &&
    brandMatches &&
    overlap > 0 &&
    (overlap >= 2 || variantMatches || sizeMatches || identifierMatches)
  );
}

function canMatchRawTray(
  seed: ComparableProfile,
  candidate: ComparableProfile,
  brandMatches: boolean,
  variantMatches: boolean,
  overlap: number,
) {
  if (seed.category !== "bandejas y ceniceros" || candidate.category !== "bandejas y ceniceros" || !brandMatches || !variantMatches) {
    return false;
  }

  if (!seed.brandTokens.has("raw") || !candidate.brandTokens.has("raw")) {
    return false;
  }

  const seedModel = getRawTrayModel(seed.tokens);
  const candidateModel = getRawTrayModel(candidate.tokens);

  if (seedModel && candidateModel) {
    return seedModel === candidateModel;
  }

  if (seedModel || candidateModel) {
    return seedModel === "classic" || candidateModel === "classic";
  }

  return overlap > 0;
}

function hasAccessoryKindConflictLocal(seed: ComparableProfile, candidate: ComparableProfile) { return hasAccessoryKindConflict(seed.category, seed.accessoryKind, candidate.category, candidate.accessoryKind); }
function hasRawTrayModelConflictLocal(seed: ComparableProfile, candidate: ComparableProfile) { return hasRawTrayModelConflict(seed.category, seed.brandTokens, seed.tokens, candidate.category, candidate.brandTokens, candidate.tokens); }



function canMatchByStructuredSignals(
  seed: ComparableProfile,
  candidate: ComparableProfile,
  brandMatches: boolean,
  variantMatches: boolean,
  sizeMatches: boolean,
  identifierMatches: boolean,
) {
  if (seed.category !== candidate.category || !brandMatches || hasHardModelConflict(seed.coreTokens, candidate.coreTokens)) {
    return false;
  }

  if (BRAND_SIZE_MATCH_CATEGORIES.has(seed.category) && (sizeMatches || identifierMatches)) {
    return true;
  }

  if (seed.category === "filtros y boquillas" && (variantMatches || sizeMatches || identifierMatches)) {
    return true;
  }

  return identifierMatches || (variantMatches && sizeMatches);
}

function canMatchFilterTips(
  seed: ComparableProfile,
  candidate: ComparableProfile,
  brandMatches: boolean,
  variantMatches: boolean,
  sizeMatches: boolean,
  identifierMatches: boolean,
  overlap: number,
) {
  return (
    seed.category === "filtros y boquillas" &&
    candidate.category === "filtros y boquillas" &&
    brandMatches &&
    (variantMatches || sizeMatches || identifierMatches || overlap > 0)
  );
}

function canIgnoreFilterVariantMismatch(seed: ComparableProfile, candidate: ComparableProfile) {
  return seed.category === "filtros y boquillas" && candidate.category === "filtros y boquillas" && hasIntersection(seed.coreTokens, candidate.coreTokens);
}

function getMaterialVariants(variants: Set<string>) {
  const materials = new Set<string>();

  for (const variant of variants) {
    if (MATERIAL_VARIANT_KEYS.has(variant)) {
      materials.add(variant);
    }
  }

  return materials;
}





function getDescriptorBonus(seed: ComparableProfile, candidate: ComparableProfile) {
  if (seed.descriptors.size > 0 && hasIntersection(seed.descriptors, candidate.descriptors)) {
    return 0.12;
  }

  if (seed.variants.has("premium") && hasAnyToken(candidate.descriptors, ["black", "negra", "negro"])) {
    return 0.06;
  }

  return 0;
}

