// CONAF (Corporación Nacional Forestal, Chile): the first partner dashboard.
// Chile's 16 regions as CONAF reports them, built from ODLAR's 56 provinces; a
// region's figures are the sum of its provinces. Easter Island (Valparaíso) is
// kept apart: CONAF's mainland figures and the satellite record treat it separately.
import type { Group, MethodSection, PartnerConfig, Text, Unit } from "../types";
import { EN, ES } from "./method";
import causes from "./causes.json";
import validation from "./validation.json";

const u = (name: string, slug?: string): Unit => ({
  name,
  slug:
    slug ??
    `cl-provincia-de-${name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z]+/g, "-")}`,
});

const GROUPS: Group[] = [
  { id: "arica-y-parinacota", code: "XV", name: "Arica y Parinacota", units: [u("Arica"), u("Parinacota")] },
  { id: "tarapaca", code: "I", name: "Tarapacá", units: [u("Iquique"), u("Tamarugal", "cl-provincia-del-tamarugal")] },
  { id: "antofagasta", code: "II", name: "Antofagasta", units: [u("Antofagasta"), u("El Loa"), u("Tocopilla")] },
  { id: "atacama", code: "III", name: "Atacama", units: [u("Copiapó"), u("Chañaral"), u("Huasco")] },
  { id: "coquimbo", code: "IV", name: "Coquimbo", units: [u("Elqui"), u("Limarí"), u("Choapa")] },
  {
    id: "valparaiso", code: "V", name: "Valparaíso",
    units: [u("Valparaíso"), u("Marga Marga"), u("Quillota"), u("San Antonio"), u("San Felipe de Aconcagua"), u("Los Andes"), u("Petorca")],
  },
  {
    id: "metropolitana", code: "RM", codeSort: 13, name: "Metropolitana de Santiago", short: "Metropolitana",
    units: [u("Santiago"), u("Cordillera"), u("Chacabuco"), u("Maipo"), u("Talagante"), u("Melipilla")],
  },
  { id: "ohiggins", code: "VI", name: "Libertador General Bernardo O'Higgins", short: "O'Higgins", units: [u("Cachapoal"), u("Colchagua"), u("Cardenal Caro")] },
  { id: "maule", code: "VII", name: "Maule", units: [u("Talca"), u("Curicó"), u("Linares"), u("Cauquenes")] },
  { id: "nuble", code: "XVI", name: "Ñuble", units: [u("Diguillín"), u("Itata"), u("Punilla")] },
  { id: "biobio", code: "VIII", name: "Biobío", units: [u("Concepción"), u("Arauco"), u("Biobío", "cl-provincia-de-bio-bio")] },
  { id: "araucania", code: "IX", name: "La Araucanía", units: [u("Cautín"), u("Malleco")] },
  { id: "los-rios", code: "XIV", name: "Los Ríos", units: [u("Valdivia"), u("Ranco")] },
  { id: "los-lagos", code: "X", name: "Los Lagos", units: [u("Llanquihue"), u("Osorno"), u("Chiloé"), u("Palena")] },
  {
    id: "aysen", code: "XI", name: "Aysén del General Carlos Ibáñez del Campo", short: "Aysén",
    units: [u("Coyhaique"), u("Aysén"), u("Capitán Prat"), u("General Carrera")],
  },
  {
    id: "magallanes", code: "XII", name: "Magallanes y de la Antártica Chilena", short: "Magallanes",
    units: [u("Magallanes"), u("Última Esperanza"), u("Tierra del Fuego"), u("Antártica Chilena", "cl-provincia-de-la-antartica-chilena")],
  },
];

const both = (es: string, en: string): Text => ({ es, en });
const method = (): { lead: Text; sections: MethodSection[] } => ({
  lead: both(ES.lead, EN.lead),
  sections: ES.sections.map((s, i) => ({ title: both(s.title, EN.sections[i].title), items: s.items.map((it, j) => both(it, EN.sections[i].items[j])) })),
});

export const CONAF: PartnerConfig = {
  id: "conaf",
  subdomain: "conaf",
  org: "CONAF",
  orgFull: "Corporación Nacional Forestal",
  logo: { src: "/partners/conaf/conaf-logo.png", width: 265, height: 161, bothThemes: true },
  languages: ["es", "en"],
  country: "cl",
  area: both("Chile", "Chile"),
  bounds: [[-76.2, -56.2], [-66.2, -17.4]],
  seasonStart: 7,
  groupLabel: { one: both("región", "region"), many: both("regiones", "regions") },
  unitLabel: { one: both("provincia", "province"), many: both("provincias", "provinces") },
  groups: GROUPS,
  orderLabel: both("De norte a sur", "North to south"),
  focus: ["biobio", "valparaiso"],
  excluded: [{ slug: "cl-easter-island", name: "Isla de Pascua", reason: both("Se informa aparte de Valparaíso continental.", "Reported apart from mainland Valparaíso.") }],
  shapes: { groups: "/partners/conaf/groups.geojson", units: "/partners/conaf/units.geojson", map: "/partners/conaf/map.geojson",
    // geoBoundaries CHL ADM2 (OpenStreetMap) at full resolution
    borders: { path: "/partners/conaf/borders", maxzoom: 11 },
    // cities, towns and villages of the OpenFreeMap (OpenStreetMap) place labels, each in its provincia
    places: "/partners/conaf/places.json",
  },
  publicStats: {
    label: both("Estadísticas públicas de CONAF", "CONAF public statistics"),
    source: both(
      "CONAF, Resumen de ocurrencia y daño por comuna 1985–2024 (versión octubre 2024), conaf.cl",
      "CONAF, per-commune occurrence and damage summary 1985–2024 (October 2024 edition), conaf.cl",
    ),
  },
  connectors: [
    {
      name: "SIDCO",
      body: both(
        "Lectura de incendios del Sistema de Información Digital para Control de Operaciones (fecha, ubicación, superficie, causa), para el cruce diario con focos.",
        "Reading fires from the operations system (date, location, area, cause) for a daily match with detections.",
      ),
    },
    {
      name: "ArcGIS / IDE (WFS, REST)",
      body: both(
        "Consumo de sus capas geográficas: perímetros, cicatrices, quemas autorizadas e interfaz urbano-forestal.",
        "Using your map layers: perimeters, burn scars, authorised burns and the wildland-urban interface.",
      ),
    },
    {
      name: "Archivo programado (SFTP o correo)",
      body: both("Recepción automática de un CSV o Excel diario o semanal, sin integración de sistemas.", "Automatic intake of a daily or weekly CSV or Excel file, with no system integration."),
    },
    {
      name: "API ODLAR",
      body: both("Sus sistemas consultan nuestras series, riesgo y focos con una clave propia (REST, JSON, CSV, GeoJSON).", "Your systems query our series, risk and detections with their own key (REST, JSON, CSV, GeoJSON)."),
    },
  ],
  method: method(),
  validation: validation as PartnerConfig["validation"],
  causes: causes as unknown as PartnerConfig["causes"],
};
