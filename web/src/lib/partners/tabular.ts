// Reading the files CONAF staff drop onto "Sus datos", entirely in the browser:
// CSV (comma or semicolon, decimal comma or point) and .xlsx (first sheet, via the
// browser's own deflate decoder, no library). Plus column guessing and UTM → lat/lon.

export type Table = { header: string[]; rows: string[][] };

export function parseCsv(text: string): Table {
  const t = text.replace(/^﻿/, "");
  const first = t.split(/\r?\n/, 1)[0] ?? "";
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ";" : first.includes("\t") && !first.includes(",") ? "\t" : ",";
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"' && t[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x.trim() !== "")) out.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) out.push(row);
  return toTable(out);
}

/** The header is the first row with at least three non-empty cells (sheets often start with a title). */
function toTable(grid: string[][]): Table {
  const hi = grid.findIndex((r) => r.filter((c) => c.trim() !== "").length >= 3);
  if (hi < 0) return { header: [], rows: [] };
  return { header: grid[hi].map((h) => h.trim()), rows: grid.slice(hi + 1) };
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const out = new Blob([data as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

async function unzip(buf: ArrayBuffer, wanted: (name: string) => boolean): Promise<Map<string, string>> {
  const v = new DataView(buf);
  const bytes = new Uint8Array(buf);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("not a zip");
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const files = new Map<string, string>();
  const dec = new TextDecoder();
  for (let k = 0; k < count; k++) {
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nlen = v.getUint16(p + 28, true);
    const elen = v.getUint16(p + 30, true);
    const clen = v.getUint16(p + 32, true);
    const off = v.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + elen + clen;
    if (!wanted(name)) continue;
    const lstart = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
    const raw = bytes.subarray(lstart, lstart + size);
    files.set(name, dec.decode(method === 0 ? raw : await inflate(raw)));
  }
  return files;
}

const colIndex = (ref: string) => [...ref.replace(/\d+/g, "")].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const unxml = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

export async function parseXlsx(buf: ArrayBuffer): Promise<Table> {
  const files = await unzip(buf, (n) => n === "xl/sharedStrings.xml" || n === "xl/workbook.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const shared = [...(files.get("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join("")),
  );
  const sheetName = [...files.keys()].filter((n) => n.startsWith("xl/worksheets/")).sort((a, b) => parseInt(a.replace(/\D/g, "")) - parseInt(b.replace(/\D/g, "")))[0];
  const xml = sheetName ? files.get(sheetName)! : "";
  const grid: string[][] = [];
  for (const rm of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const cm of rm[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1];
      const ref = attrs.match(/r="([A-Z]+\d+)"/)?.[1];
      const type = attrs.match(/t="(\w+)"/)?.[1];
      const body = cm[2] ?? "";
      const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let val = "";
      if (type === "s" && v != null) val = shared[Number(v)] ?? "";
      else if (type === "inlineStr") val = unxml([...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(""));
      else if (v != null) val = unxml(v);
      const i = ref ? colIndex(ref) : row.length;
      while (row.length < i) row.push("");
      row[i] = val;
    }
    if (row.some((c) => c.trim() !== "")) grid.push(row);
  }
  return toTable(grid);
}

export async function readFile(file: File): Promise<Table> {
  if (/\.xlsx$/i.test(file.name)) return parseXlsx(await file.arrayBuffer());
  const buf = await file.arrayBuffer();
  let text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
  if (text.includes("�")) text = new TextDecoder("windows-1252").decode(buf); // old Excel CSV exports
  return parseCsv(text);
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export type Mapping = { date?: number; lat?: number; lon?: number; east?: number; north?: number; zone?: number; ha?: number; season?: number; region?: number; count?: number; name?: number };

export function guessColumns(header: string[]): Mapping {
  const h = header.map(norm);
  const find = (...re: RegExp[]) => {
    for (const r of re) {
      const i = h.findIndex((x) => r.test(x));
      if (i >= 0) return i;
    }
    return undefined;
  };
  return {
    date: find(/^fecha (de )?inicio/, /^fecha/, /inicio/, /^date/, /fecha/),
    lat: find(/^lat/, /latitud/),
    lon: find(/^lon/, /^lng/, /longitud/),
    east: find(/utm.*este|^este$|^x$|utm x|coord x|^easting/),
    north: find(/utm.*norte|^norte$|^y$|utm y|coord y|^northing/),
    zone: find(/^huso|^zona utm|^zone/),
    ha: find(/superficie total/, /total superficie/, /superficie/, /^ha$|hectar/, /^area/),
    season: find(/^temporada/, /^season/, /periodo/),
    region: find(/^region/),
    count: find(/numero|n incendios|^n$|ocurrencia|^fires/),
    name: find(/^nombre/, /^name/, /incendio/, /comuna/),
  };
}

/** Numbers as people type them: "1.234,5", "1234.5", "1 234". */
export function num(s: string | undefined): number | null {
  if (s == null) return null;
  let t = s.trim().replace(/\s/g, "");
  if (!t) return null;
  if (t.includes(",") && t.includes(".")) t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  else if (t.includes(",")) t = /,\d{3}$/.test(t) && !/^-?0,/.test(t) && t.split(",").length > 2 ? t.replace(/,/g, "") : t.replace(",", ".");
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

/** dd-mm-yyyy, dd/mm/yyyy, yyyy-mm-dd, or an Excel serial day → ISO date. */
export function parseDate(s: string | undefined): string | null {
  if (!s) return null;
  const t = s.trim();
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  const serial = Number(t);
  if (Number.isFinite(serial) && serial > 20000 && serial < 80000) {
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400_000).toISOString().slice(0, 10);
  }
  return null;
}

/** UTM (WGS84) → [lat, lon]. Southern-hemisphere northings carry the 10,000 km false northing. */
export function utmToLatLon(east: number, north: number, zone: number, south = true): [number, number] {
  const a = 6378137;
  const f = 1 / 298.257223563;
  const k0 = 0.9996;
  const e2 = f * (2 - f);
  const ep2 = e2 / (1 - e2);
  const x = east - 500000;
  const y = south ? north - 10000000 : north;
  const M = y / k0;
  const mu = M / (a * (1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p1 = mu + ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) + ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) + ((151 * e1 ** 3) / 96) * Math.sin(6 * mu);
  const N1 = a / Math.sqrt(1 - e2 * Math.sin(p1) ** 2);
  const T1 = Math.tan(p1) ** 2;
  const C1 = ep2 * Math.cos(p1) ** 2;
  const R1 = (a * (1 - e2)) / (1 - e2 * Math.sin(p1) ** 2) ** 1.5;
  const D = x / (N1 * k0);
  const lat = p1 - ((N1 * Math.tan(p1)) / R1) * (D ** 2 / 2 - ((5 + 3 * T1 + 10 * C1 - 4 * C1 ** 2 - 9 * ep2) * D ** 4) / 24 + ((61 + 90 * T1 + 298 * C1 + 45 * T1 ** 2 - 252 * ep2 - 3 * C1 ** 2) * D ** 6) / 720);
  const lon = (D - ((1 + 2 * T1 + C1) * D ** 3) / 6 + ((5 - 2 * C1 + 28 * T1 - 3 * C1 ** 2 + 8 * ep2 + 24 * T1 ** 2) * D ** 5) / 120) / Math.cos(p1);
  return [(lat * 180) / Math.PI, zone * 6 - 183 + (lon * 180) / Math.PI];
}

export type Fire = { date: string; lat: number; lon: number; ha: number | null; name?: string };

/** UTM zones covering a map area ([[west, south], [east, north]]). */
export function utmZones(bounds: [[number, number], [number, number]]): number[] {
  const z = (lon: number) => Math.floor((lon + 180) / 6) + 1;
  return Array.from({ length: z(bounds[1][0]) - z(bounds[0][0]) + 1 }, (_, i) => z(bounds[0][0]) + i);
}

/** Fires inside the partner's area. `zone`: UTM zone when the file has eastings/northings but no zone column. */
export function toFires(table: Table, m: Mapping, zone: number, bounds: [[number, number], [number, number]]): Fire[] {
  const [[w, s], [e, n]] = bounds;
  const south = n < 0;
  const out: Fire[] = [];
  for (const r of table.rows) {
    const date = parseDate(m.date != null ? r[m.date] : undefined);
    if (!date) continue;
    let lat = m.lat != null ? num(r[m.lat]) : null;
    let lon = m.lon != null ? num(r[m.lon]) : null;
    if ((lat == null || lon == null) && m.east != null && m.north != null) {
      const x = num(r[m.east]);
      const y = num(r[m.north]);
      const z = m.zone != null ? num(r[m.zone]) : null;
      if (x != null && y != null && x > 100000 && y > 0) [lat, lon] = utmToLatLon(x, y, z != null && z >= 1 && z <= 60 ? z : zone, south);
    }
    if (lat == null || lon == null || lat < s - 1 || lat > n + 1 || lon < w - 1 || lon > e + 1) continue;
    out.push({ date, lat, lon, ha: m.ha != null ? num(r[m.ha]) : null, name: m.name != null ? r[m.name] : undefined });
  }
  return out;
}
