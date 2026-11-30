// Shared text of every partner dashboard. Partner-specific words come in through
// placeholders: {org} (CONAF), {area} (Chile), {group}/{groups} (región/regiones),
// {unit}/{units} (provincia/provincias), {span} (julio a junio). Spanish follows
// Chilean institutional usage (usted, "temporada", "superficie afectada", "foco de
// calor", "quema"). Numbers and dates follow each language (es-CL: 1.234,5, dd-mm-aaaa).
import type { Lang, PartnerConfig, Text } from "./types";
import { pick } from "./types";

export type { Lang } from "./types";
export const LANG_COOKIE = "partner-lang";

const es = {
  pilot: "Piloto",
  nav: { overview: "Resumen", map: "Mapa", regions: "{Groups}", export: "Exportar", data: "Sus datos", method: "Metodología" },
  logout: "Cerrar sesión",
  login: {
    title: "Acceso {org}",
    lead: "Panel de focos de calor satelitales para {area}, en series consistentes desde noviembre de 2000.",
    email: "Correo electrónico",
    password: "Contraseña",
    submit: "Ingresar",
    error: "Correo o contraseña incorrectos.",
    limit: "Demasiados intentos. Espere unos minutos.",
    config: "El acceso no está configurado en este servidor.",
    help: "¿Necesita acceso? Contacte al equipo ODLAR.",
  },
  units: { detections: "focos", detectionsLong: "focos de calor", ha: "ha", fires: "incendios" },
  overview: {
    title: "{area}, temporada",
    lead: "Focos de calor satelitales (VIIRS, escala corregida) por {group}, temporada de {span}.",
    dataThrough: "Datos hasta",
    seasonToDate: "Temporada a la fecha",
    vsPrevious: "vs. temporada anterior a la misma fecha",
    vsAverage: "vs. promedio de las 5 temporadas anteriores a la misma fecha",
    risk: "Riesgo 7 días",
    focus: "{Groups} prioritarias",
    table: "Todas las {groups}",
    region: "{Group}",
    current: "Temporada actual",
    previous: "Temporada anterior",
    average: "Promedio quinquenio",
    lastWeek: "Última semana",
    note: "Focos de calor satelitales, no número de incendios ni superficie afectada.",
    mostActive: "Mayor actividad esta temporada",
    seeAll: "Ver todas las {groups}",
    openMap: "Abrir el mapa",
  },
  regions: {
    lead: "Todas las {groups} con su temporada a la fecha y el riesgo de los próximos 7 días. Busque, ordene y abra cualquiera.",
    search: "Buscar {group} o {unit}…",
    sort: "Ordenar por",
    code: "Código",
    name: "Nombre",
    current: "Temporada actual",
    vsAverage: "vs. promedio",
    risk: "Riesgo",
    count: "{n} de {total}",
    none: "Sin resultados.",
    jump: "Ir a otra {group}",
  },
  map: {
    title: "Mapa de focos de calor",
    period: "Período",
    day: "24 h",
    week: "7 días",
    month: "30 días",
    color: "Colorear {groups}",
    none: "Sin color",
    vsAverage: "vs. promedio",
    risk: "Riesgo 7 días",
    detections: "focos en el mapa",
    loading: "Cargando focos…",
    truncated: "Se muestran los primeros 50.000.",
    age: "Antigüedad",
    today: "último día",
    older: "más antiguos",
    click: "Clic para abrir el detalle.",
  },
  level: { low: "Bajo", moderate: "Moderado", high: "Alto", very_high: "Muy alto", extreme: "Extremo" },
  region: {
    provinces: "{Units}",
    province: "{Unit}",
    calendar: "Calendario de temporadas",
    calendarLead: "Cada fila es una temporada ({span}); cada celda, una semana. Más intenso significa más focos de calor.",
    lessCertain: "Antes de 2012 las semanas se convierten desde MODIS y son menos certeras; pase el cursor sobre una semana para ver su rango (±).",
    noData: "Antes del registro satelital",
    scale: "Focos por semana",
    scaleLess: "menos",
    scaleMore: "más focos por semana",
    beforeRecord: "Antes del registro satelital (comienza en noviembre de 2000)",
    notYet: "Aún no ocurre",
    seasons: "Focos por temporada",
    seasonsLead: "Total de cada temporada con su rango de incertidumbre. Antes de 2012 la serie se calibra desde MODIS; desde 2012 es VIIRS directo.",
    risk: "Riesgo y pronóstico",
    riskLead: "Probabilidad de que la próxima semana supere lo habitual, y focos esperados en las próximas 13 semanas.",
    outlook: "Próximas 13 semanas",
    usual: "habitual",
    week: "Semana",
    season: "Temporada",
    value: "Focos (corregido)",
    range: "Rango",
    raw: "Bruto (sin corregir)",
    partnerHa: "Superficie {org}",
    partnerN: "Incendios {org}",
    record: "Temporada récord",
    meanSeason: "Promedio por temporada",
  },
  search: {
    title: "Buscar fechas",
    from: "Desde",
    to: "Hasta",
    clear: "Limpiar",
    hint: "Elija un período, o haga clic en una semana del calendario.",
    invalid: "Elija fechas dentro del registro, con «Desde» antes de «Hasta».",
    result: "focos de calor",
    weeks: "{n} semanas",
    range: "rango",
    raw: "bruto",
    others: "Mismas fechas en otras temporadas",
    average: "promedio",
    rank: "puesto {rank} de {n}",
    ratio: "{x}× el promedio",
    map: "Ver en el mapa",
    download: "Descargar focos (CSV)",
    tooLong: "Para descargar focos individuales, elija 92 días o menos.",
    pick: "Elija un período",
    pickEnd: "Ahora elija el último día",
    thisSeason: "Temporada actual",
    last30: "Últimos 30 días",
    prev: "Mes anterior",
    next: "Mes siguiente",
    weekdays: ["L", "M", "X", "J", "V", "S", "D"],
  },
  export: {
    title: "Exportar datos",
    lead: "Descargue las series de ODLAR para cualquier {group} o {unit}. Todos los archivos incluyen el rango de incertidumbre y una nota de método.",
    area: "Área",
    all: "Todo {area}",
    kind: "Serie",
    weekly: "Semanal",
    season: "Por temporada ({span})",
    hotspots: "Focos individuales (puntos)",
    format: "Formato",
    csvEs: "CSV para Excel en español (; y coma decimal)",
    csv: "CSV estándar (, y punto decimal)",
    geojson: "GeoJSON (solo focos individuales)",
    from: "Desde",
    to: "Hasta",
    hotspotsLimit: "Focos individuales: máximo 92 días por descarga.",
    download: "Descargar",
    colsWeekly: "semana (lunes), temporada, region, area, focos_corregidos, rango_min, rango_max, focos_modis, focos_viirs, focos_brutos, metodo",
    colsSeason: "temporada, region, area, focos_corregidos, rango_min, rango_max, focos_modis, focos_viirs, focos_brutos, semanas",
    colsSeasonStats: ", incendios y superficie de {org} ({groups})",
    colsHotspots: "fecha, lat, lon, sensor, satelite, frp_mw, unidad, region",
  },
  data: {
    title: "Sus datos",
    lead: "Ponga sus registros junto a los nuestros: cargue sus propios archivos o conecte sus sistemas.",
    publicLead: "Superficie afectada por temporada ({org}) junto a los focos de calor corregidos de ODLAR. Las dos miden cosas distintas; lo que se compara es qué temporadas fueron peores.",
    agreement: "Concordancia de rangos (Spearman) con la superficie de {org}",
    agreementRaw: "con datos satelitales brutos",
    agreementScale: "1 = mismo orden de temporadas que {org}; 0 = sin relación. {Groups} con al menos 10 temporadas con datos de ambas fuentes.",
    seasonsCompared: "temporadas comparadas",
    topSeasons: "Peores temporadas",
    byPartner: "según {org} (ha)",
    byOdlar: "según ODLAR (focos)",
    raw: "Bruto",
    uploadTitle: "Cargar sus archivos",
    uploadLead: "Arrastre un archivo CSV o Excel exportado de sus sistemas. El archivo se lee en su navegador y no se sube. Para el cruce con focos de calor solo se consultan fecha, coordenadas y superficie de hasta 300 incendios, sin guardarlos.",
    uploadDrop: "Arrastre aquí un archivo .csv o .xlsx, o haga clic para elegir",
    uploadFormats: "Formato reconocido: lista de incendios con fecha, ubicación (latitud y longitud, o UTM) y superficie en ha.",
    uploadMatched: "Incendios detectados por satélite",
    uploadMatchRule: "Un incendio cuenta como detectado si hubo un foco de calor a menos de 2 km entre el día anterior y 3 días después de su inicio.",
    uploadBySize: "Por tamaño del incendio",
    uploadRows: "filas leídas",
    uploadColumns: "Asignación de columnas",
    uploadError: "No se pudo leer el archivo.",
    uploadNoMatch: "No se reconocieron columnas de fecha y coordenadas.",
    uploadChecking: "Buscando focos de calor cercanos…",
    uploadLimit: "Para el cruce con focos se usan como máximo los 300 incendios más grandes.",
    uploadZone: "Huso UTM (si el archivo no lo indica)",
    uploadFires: "incendios con fecha y ubicación",
    uploadDetected: "detectados",
    uploadMissed: "no detectados",
    uploadBefore: "antes del registro satelital (nov. 2000)",
    uploadUnchecked: "no verificados",
    uploadLargest: "Incendios más grandes del archivo",
    uploadSize: "Tamaño",
    uploadDate: "Fecha",
    uploadName: "Nombre",
    uploadResult: "Resultado",
    uploadExplain: "Los incendios pequeños, cortos o bajo nubes no siempre dejan un foco de calor: el satélite pasa pocas veces al día y su píxel es de 375 m.",
    connectTitle: "Conectar sus sistemas",
    connectLead: "Para que la transición sea cómoda, ODLAR puede leer sus datos donde ya están, o entregar los nuestros a sus sistemas.",
    connectStatus: "Disponible bajo acuerdo",
    privacy: "Sus datos se usan solo para el piloto, bajo el acuerdo que firmemos, y no se publican.",
  },
  method: { title: "Metodología y limitaciones" },
  footer: "Datos: NASA FIRMS (MODIS, VIIRS). ODLAR, piloto para {org}.",
  months: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
};

export type Dict = typeof es;

const en: Dict = {
  pilot: "Pilot",
  nav: { overview: "Overview", map: "Map", regions: "{Groups}", export: "Export", data: "Your data", method: "Method" },
  logout: "Sign out",
  login: {
    title: "{org} access",
    lead: "Satellite fire-detection dashboard for {area}, as consistent series since November 2000.",
    email: "Email",
    password: "Password",
    submit: "Sign in",
    error: "Wrong email or password.",
    limit: "Too many attempts. Wait a few minutes.",
    config: "Access is not configured on this server.",
    help: "Need access? Contact the ODLAR team.",
  },
  units: { detections: "detections", detectionsLong: "fire detections", ha: "ha", fires: "fires" },
  overview: {
    title: "{area}, season",
    lead: "Satellite fire detections (VIIRS, corrected scale) by {group}, {span} seasons.",
    dataThrough: "Data through",
    seasonToDate: "Season to date",
    vsPrevious: "vs previous season at the same date",
    vsAverage: "vs average of the previous 5 seasons at the same date",
    risk: "7-day risk",
    focus: "Priority {groups}",
    table: "All {groups}",
    region: "{Group}",
    current: "This season",
    previous: "Previous season",
    average: "5-season average",
    lastWeek: "Last week",
    note: "Satellite fire detections, not number of fires or area burned.",
    mostActive: "Most active this season",
    seeAll: "See all {groups}",
    openMap: "Open the map",
  },
  regions: {
    lead: "Every {group} with its season to date and 7-day risk. Search, sort and open any of them.",
    search: "Search a {group} or {unit}…",
    sort: "Sort by",
    code: "Code",
    name: "Name",
    current: "This season",
    vsAverage: "vs average",
    risk: "Risk",
    count: "{n} of {total}",
    none: "No results.",
    jump: "Go to another {group}",
  },
  map: {
    title: "Fire detection map",
    period: "Period",
    day: "24 h",
    week: "7 days",
    month: "30 days",
    color: "Colour {groups}",
    none: "No colour",
    vsAverage: "vs average",
    risk: "7-day risk",
    detections: "detections on the map",
    loading: "Loading detections…",
    truncated: "Showing the first 50,000.",
    age: "Age",
    today: "last day",
    older: "older",
    click: "Click to open the detail.",
  },
  level: { low: "Low", moderate: "Moderate", high: "High", very_high: "Very high", extreme: "Extreme" },
  region: {
    provinces: "{Units}",
    province: "{Unit}",
    calendar: "Season calendar",
    calendarLead: "Each row is a season ({span}); each cell is a week. More intense means more fire detections.",
    lessCertain: "Before 2012 the weeks are converted from MODIS and are less certain; hover a week to see its range (±).",
    noData: "Before the satellite record",
    scale: "Detections per week",
    scaleLess: "fewer",
    scaleMore: "more detections per week",
    beforeRecord: "Before the satellite record (it starts in November 2000)",
    notYet: "Not yet",
    seasons: "Detections per season",
    seasonsLead: "Each season's total with its uncertainty range. Before 2012 the series is calibrated from MODIS; from 2012 it is VIIRS directly.",
    risk: "Risk and outlook",
    riskLead: "Chance that next week is busier than usual, and expected detections over the next 13 weeks.",
    outlook: "Next 13 weeks",
    usual: "usual",
    week: "Week",
    season: "Season",
    value: "Detections (corrected)",
    range: "Range",
    raw: "Raw (uncorrected)",
    partnerHa: "{org} area burned",
    partnerN: "{org} fires",
    record: "Record season",
    meanSeason: "Mean per season",
  },
  search: {
    title: "Search dates",
    from: "From",
    to: "To",
    clear: "Clear",
    hint: "Pick a period, or click a week in the calendar.",
    invalid: "Pick dates inside the record, with “From” before “To”.",
    result: "fire detections",
    weeks: "{n} weeks",
    range: "range",
    raw: "raw",
    others: "Same dates in other seasons",
    average: "average",
    rank: "rank {rank} of {n}",
    ratio: "{x}× the average",
    map: "See on the map",
    download: "Download detections (CSV)",
    tooLong: "To download individual detections, pick 92 days or fewer.",
    pick: "Pick a period",
    pickEnd: "Now pick the last day",
    thisSeason: "This season",
    last30: "Last 30 days",
    prev: "Previous month",
    next: "Next month",
    weekdays: ["M", "T", "W", "T", "F", "S", "S"],
  },
  export: {
    title: "Export data",
    lead: "Download ODLAR's series for any {group} or {unit}. Every file carries the uncertainty range and a method note.",
    area: "Area",
    all: "All of {area}",
    kind: "Series",
    weekly: "Weekly",
    season: "Per season ({span})",
    hotspots: "Individual detections (points)",
    format: "Format",
    csvEs: "CSV for Spanish Excel (; and decimal comma)",
    csv: "Standard CSV (, and decimal point)",
    geojson: "GeoJSON (individual detections only)",
    from: "From",
    to: "To",
    hotspotsLimit: "Individual detections: at most 92 days per download.",
    download: "Download",
    colsWeekly: "week (Monday), season, region, area, corrected, range_min, range_max, modis, viirs, raw, method",
    colsSeason: "season, region, area, corrected, range_min, range_max, modis, viirs, raw, weeks",
    colsSeasonStats: ", {org} fires and area ({groups})",
    colsHotspots: "date, lat, lon, sensor, satellite, frp_mw, unit, region",
  },
  data: {
    title: "Your data",
    lead: "Put your records next to ours: load your own files or connect your systems.",
    publicLead: "Area burned per season ({org}) next to ODLAR's corrected fire detections. They measure different things; what is compared is which seasons were worse.",
    agreement: "Rank agreement (Spearman) with {org}'s area burned",
    agreementRaw: "with raw satellite data",
    agreementScale: "1 = same order of seasons as {org}; 0 = no relation. {Groups} with at least 10 seasons in both sources.",
    seasonsCompared: "seasons compared",
    topSeasons: "Worst seasons",
    byPartner: "by {org} (ha)",
    byOdlar: "by ODLAR (detections)",
    raw: "Raw",
    uploadTitle: "Load your files",
    uploadLead: "Drop a CSV or Excel file exported from your systems. The file is read in your browser and is not uploaded. For the match with detections only the date, coordinates and area of up to 300 fires are looked up, and nothing is kept.",
    uploadDrop: "Drop a .csv or .xlsx file here, or click to choose",
    uploadFormats: "Recognised format: a list of fires with date, location (latitude and longitude, or UTM) and area in ha.",
    uploadMatched: "Fires detected by satellite",
    uploadMatchRule: "A fire counts as detected if there was a detection within 2 km, from the day before to 3 days after it started.",
    uploadBySize: "By fire size",
    uploadRows: "rows read",
    uploadColumns: "Column mapping",
    uploadError: "The file could not be read.",
    uploadNoMatch: "No date and coordinate columns were recognised.",
    uploadChecking: "Looking for nearby detections…",
    uploadLimit: "At most the 300 largest fires are checked against detections.",
    uploadZone: "UTM zone (if the file does not say)",
    uploadFires: "fires with date and location",
    uploadDetected: "detected",
    uploadMissed: "not detected",
    uploadBefore: "before the satellite record (Nov 2000)",
    uploadUnchecked: "not checked",
    uploadLargest: "Largest fires in the file",
    uploadSize: "Size",
    uploadDate: "Date",
    uploadName: "Name",
    uploadResult: "Result",
    uploadExplain: "Small, short or cloud-covered fires do not always leave a detection: the satellite passes a few times a day and its pixel is 375 m.",
    connectTitle: "Connect your systems",
    connectLead: "To make the transition comfortable, ODLAR can read your data where it already lives, or deliver ours into your systems.",
    connectStatus: "Available under agreement",
    privacy: "Your data is used only for the pilot, under the agreement we sign, and is never published.",
  },
  method: { title: "Method and limitations" },
  footer: "Data: NASA FIRMS (MODIS, VIIRS). ODLAR, pilot for {org}.",
  months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};

const DICT: Partial<Record<Lang, Dict>> = { es, en };

const SPAN_WORD: Partial<Record<Lang, (a: string, b: string) => string>> = {
  es: (a, b) => `${a} a ${b}`,
  en: (a, b) => `${a} to ${b}`,
};
const FULL_MONTHS: Partial<Record<Lang, string[]>> = {
  es: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};

/** "julio a junio" / "July to June" (or "enero a diciembre" for calendar years). */
export function seasonSpan(lang: Lang, start: number): string {
  const months = FULL_MONTHS[lang] ?? FULL_MONTHS.en!;
  return (SPAN_WORD[lang] ?? SPAN_WORD.en!)(months[start - 1], months[(start + 10) % 12]);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function fill<T>(v: T, vars: Record<string, string>): T {
  if (typeof v === "string") return v.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m) as T;
  if (Array.isArray(v)) return v.map((x) => fill(x, vars)) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, vars)])) as T;
  return v;
}

/** The dashboard's text in one language, with the partner's words filled in. */
export function dictFor(lang: Lang, p: Pick<PartnerConfig, "org" | "area" | "groupLabel" | "unitLabel" | "seasonStart">): Dict {
  const base = DICT[lang] ?? en;
  const word = (t: { one: Text; many: Text }) => ({ one: pick(t.one, lang).toLowerCase(), many: pick(t.many, lang).toLowerCase() });
  const g = word(p.groupLabel);
  const u = word(p.unitLabel);
  const span = seasonSpan(lang, p.seasonStart);
  return fill(base, {
    org: p.org,
    area: pick(p.area, lang),
    group: g.one, groups: g.many, Group: cap(g.one), Groups: cap(g.many),
    unit: u.one, units: u.many, Unit: cap(u.one), Units: cap(u.many),
    span,
  });
}

export const isLang = (v: unknown, allowed: Lang[]): v is Lang => typeof v === "string" && (allowed as string[]).includes(v);

const NF: Partial<Record<Lang, string>> = { es: "es-CL", en: "en-GB", az: "az-Latn-AZ", pt: "pt-BR", fr: "fr-FR" };
const nf = (lang: Lang) => NF[lang] ?? "en-GB";

export function fmt(n: number | null | undefined, lang: Lang, digits = 0): string {
  if (n == null || !Number.isFinite(n)) return "–";
  return new Intl.NumberFormat(nf(lang), { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(n);
}

/** Fixed decimals (correlations: 0,70 not 0,7). */
export function fmtFixed(n: number | null | undefined, lang: Lang, digits = 2): string {
  if (n == null || !Number.isFinite(n)) return "–";
  return new Intl.NumberFormat(nf(lang), { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n);
}

export function fmtPct(n: number | null | undefined, lang: Lang): string {
  if (n == null || !Number.isFinite(n)) return "–";
  return `${new Intl.NumberFormat(nf(lang), { maximumFractionDigits: 0, signDisplay: "exceptZero" }).format(n)}%`;
}

/** 2026-11-30 → 30-11-2026 (es) or 30 Nov 2026 (others). */
export function fmtDate(iso: string, lang: Lang): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (lang === "es") return `${String(d).padStart(2, "0")}-${String(m).padStart(2, "0")}-${y}`;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(nf(lang), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
