// Chile's 16 regions as CONAF reports them, built from ODLAR's 56 provinces.
// ODLAR's Chilean units are provinces; a region's figures are the sum of its
// provinces. Easter Island (Valparaíso) is kept apart: CONAF's mainland
// comparisons and our satellite record both treat it separately.

export type ChileRegion = {
  id: string;
  code: string; // CONAF's roman numeral (RM for Santiago)
  name: string;
  provinces: { slug: string; name: string }[];
};

const p = (name: string, slug?: string) => ({
  name,
  slug: slug ?? `cl-provincia-de-${name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, "-")}`,
});

export const REGIONS: ChileRegion[] = [
  { id: "arica-y-parinacota", code: "XV", name: "Arica y Parinacota", provinces: [p("Arica"), p("Parinacota")] },
  { id: "tarapaca", code: "I", name: "Tarapacá", provinces: [p("Iquique"), p("Tamarugal", "cl-provincia-del-tamarugal")] },
  { id: "antofagasta", code: "II", name: "Antofagasta", provinces: [p("Antofagasta"), p("El Loa"), p("Tocopilla")] },
  { id: "atacama", code: "III", name: "Atacama", provinces: [p("Copiapó"), p("Chañaral"), p("Huasco")] },
  { id: "coquimbo", code: "IV", name: "Coquimbo", provinces: [p("Elqui"), p("Limarí"), p("Choapa")] },
  {
    id: "valparaiso", code: "V", name: "Valparaíso",
    provinces: [p("Valparaíso"), p("Marga Marga"), p("Quillota"), p("San Antonio"), p("San Felipe de Aconcagua"), p("Los Andes"), p("Petorca")],
  },
  {
    id: "metropolitana", code: "RM", name: "Metropolitana de Santiago",
    provinces: [p("Santiago"), p("Cordillera"), p("Chacabuco"), p("Maipo"), p("Talagante"), p("Melipilla")],
  },
  { id: "ohiggins", code: "VI", name: "Libertador General Bernardo O'Higgins", provinces: [p("Cachapoal"), p("Colchagua"), p("Cardenal Caro")] },
  { id: "maule", code: "VII", name: "Maule", provinces: [p("Talca"), p("Curicó"), p("Linares"), p("Cauquenes")] },
  { id: "nuble", code: "XVI", name: "Ñuble", provinces: [p("Diguillín"), p("Itata"), p("Punilla")] },
  { id: "biobio", code: "VIII", name: "Biobío", provinces: [p("Concepción"), p("Arauco"), p("Biobío", "cl-provincia-de-bio-bio")] },
  { id: "araucania", code: "IX", name: "La Araucanía", provinces: [p("Cautín"), p("Malleco")] },
  { id: "los-rios", code: "XIV", name: "Los Ríos", provinces: [p("Valdivia"), p("Ranco")] },
  { id: "los-lagos", code: "X", name: "Los Lagos", provinces: [p("Llanquihue"), p("Osorno"), p("Chiloé"), p("Palena")] },
  {
    id: "aysen", code: "XI", name: "Aysén del General Carlos Ibáñez del Campo",
    provinces: [p("Coyhaique"), p("Aysén"), p("Capitán Prat"), p("General Carrera")],
  },
  {
    id: "magallanes", code: "XII", name: "Magallanes y de la Antártica Chilena",
    provinces: [p("Magallanes"), p("Última Esperanza"), p("Tierra del Fuego"), p("Antártica Chilena", "cl-provincia-de-la-antartica-chilena")],
  },
];

/** Regions CONAF named as the most critical for the pilot. */
export const FOCUS = ["biobio", "valparaiso"];

export const SHORT_NAME: Record<string, string> = {
  ohiggins: "O'Higgins",
  metropolitana: "Metropolitana",
  aysen: "Aysén",
  magallanes: "Magallanes",
};

export const regionName = (r: ChileRegion, short = false) => (short ? SHORT_NAME[r.id] ?? r.name : r.name);

export const regionById = (id: string) => REGIONS.find((r) => r.id === id);

export function provinceBySlug(slug: string): { region: ChileRegion; province: { slug: string; name: string } } | undefined {
  for (const region of REGIONS) {
    const province = region.provinces.find((x) => x.slug === slug);
    if (province) return { region, province };
  }
}

export const ALL_PROVINCES = REGIONS.flatMap((r) => r.provinces.map((x) => ({ ...x, region: r.id })));
