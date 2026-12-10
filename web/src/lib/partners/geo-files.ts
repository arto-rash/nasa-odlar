// Point files for GIS tools, written by hand so no dependency is needed:
// an ESRI shapefile (zipped .shp/.shx/.dbf/.prj/.cpg) and a KML for Google Earth.
import { deflateRawSync } from "node:zlib";

export type Field = { name: string; type: "C" | "N"; size: number; decimals?: number };
export type PointRow = { lon: number; lat: number; values: (string | number | null)[] };

const WGS84 =
  'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';

/** Shapefile (point) as a zip: .shp, .shx, .dbf (UTF-8, declared in .cpg) and .prj. */
export function shapefileZip(base: string, fields: Field[], rows: PointRow[]): Buffer {
  const n = rows.length;
  // bounding box with a loop: spreading 100k values into Math.min overflows the stack
  const box = n ? [Infinity, Infinity, -Infinity, -Infinity] : [0, 0, 0, 0];
  for (const r of rows) {
    box[0] = Math.min(box[0], r.lon);
    box[1] = Math.min(box[1], r.lat);
    box[2] = Math.max(box[2], r.lon);
    box[3] = Math.max(box[3], r.lat);
  }

  const header = (lengthBytes: number) => {
    const h = Buffer.alloc(100);
    h.writeInt32BE(9994, 0);
    h.writeInt32BE(lengthBytes / 2, 24);
    h.writeInt32LE(1000, 28);
    h.writeInt32LE(1, 32); // point
    box.forEach((v, i) => h.writeDoubleLE(v, 36 + i * 8));
    return h;
  };
  const shp = Buffer.alloc(100 + n * 28);
  const shx = Buffer.alloc(100 + n * 8);
  header(shp.length).copy(shp);
  header(shx.length).copy(shx);
  rows.forEach((r, i) => {
    const o = 100 + i * 28;
    shp.writeInt32BE(i + 1, o);
    shp.writeInt32BE(10, o + 4); // content length in 16-bit words
    shp.writeInt32LE(1, o + 8);
    shp.writeDoubleLE(r.lon, o + 12);
    shp.writeDoubleLE(r.lat, o + 20);
    shx.writeInt32BE(o / 2, 100 + i * 8);
    shx.writeInt32BE(10, 100 + i * 8 + 4);
  });

  const recLen = 1 + fields.reduce((s, f) => s + f.size, 0);
  const headLen = 32 + fields.length * 32 + 1;
  const dbf = Buffer.alloc(headLen + n * recLen + 1, 0x20);
  dbf.fill(0, 0, headLen);
  const now = new Date();
  dbf.writeUInt8(0x03, 0);
  dbf.writeUInt8(now.getUTCFullYear() - 1900, 1);
  dbf.writeUInt8(now.getUTCMonth() + 1, 2);
  dbf.writeUInt8(now.getUTCDate(), 3);
  dbf.writeUInt32LE(n, 4);
  dbf.writeUInt16LE(headLen, 8);
  dbf.writeUInt16LE(recLen, 10);
  fields.forEach((f, i) => {
    const o = 32 + i * 32;
    dbf.write(f.name.slice(0, 10), o, "latin1");
    dbf.write(f.type, o + 11, "latin1");
    dbf.writeUInt8(f.size, o + 16);
    dbf.writeUInt8(f.decimals ?? 0, o + 17);
  });
  dbf.writeUInt8(0x0d, headLen - 1);
  rows.forEach((r, i) => {
    let o = headLen + i * recLen + 1; // first byte: not deleted (space)
    fields.forEach((f, k) => {
      const v = r.values[k];
      let bytes: Buffer;
      if (v == null || (typeof v === "number" && !Number.isFinite(v))) bytes = Buffer.alloc(0);
      else if (f.type === "N") bytes = Buffer.from((typeof v === "number" ? v.toFixed(f.decimals ?? 0) : v).padStart(f.size).slice(-f.size), "latin1");
      else bytes = truncUtf8(String(v), f.size);
      bytes.copy(dbf, f.type === "N" ? o + f.size - bytes.length : o);
      o += f.size;
    });
  });
  dbf.writeUInt8(0x1a, dbf.length - 1);

  return zip([
    [`${base}.shp`, shp],
    [`${base}.shx`, shx],
    [`${base}.dbf`, dbf],
    [`${base}.prj`, Buffer.from(WGS84)],
    [`${base}.cpg`, Buffer.from("UTF-8")],
  ]);
}

/** Cut a string to at most `max` UTF-8 bytes without splitting a character. */
function truncUtf8(s: string, max: number): Buffer {
  let b = Buffer.from(s, "utf8");
  while (b.length > max) {
    s = s.slice(0, -1);
    b = Buffer.from(s, "utf8");
  }
  return b;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** KML with one placemark per point; every field goes into ExtendedData, so Google Earth
 *  and QGIS show it as attributes. Colour by FRP is left to the viewer. */
export function kml(name: string, description: string, fields: string[], rows: (PointRow & { title: string; when?: string })[]): string {
  const marks = rows.map(
    (r) =>
      `<Placemark><name>${esc(r.title)}</name>${r.when ? `<TimeStamp><when>${r.when}</when></TimeStamp>` : ""}<styleUrl>#h</styleUrl><ExtendedData>${fields
        .map((f, i) => `<Data name="${esc(f)}"><value>${r.values[i] == null ? "" : esc(String(r.values[i]))}</value></Data>`)
        .join("")}</ExtendedData><Point><coordinates>${r.lon},${r.lat}</coordinates></Point></Placemark>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(name)}</name><description>${esc(description)}</description>
<Style id="h"><IconStyle><color>ff1f6ff2</color><scale>0.6</scale><Icon><href>https://maps.google.com/mapfiles/kml/shapes/shaded_dot.png</href></Icon></IconStyle><LabelStyle><scale>0</scale></LabelStyle></Style>
${marks.join("\n")}
</Document></kml>
`;
}

// --- a minimal zip writer (deflate) ---
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();
function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zip(files: [string, Buffer][]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  // MS-DOS date and time of now (UTC): left at zero, unzip tools show the files as from 1979/1980
  const d = new Date();
  const dosTime = (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1);
  const dosDate = ((d.getUTCFullYear() - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate();
  for (const [name, data] of files) {
    const nm = Buffer.from(name, "utf8");
    const body = deflateRawSync(data);
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6); // UTF-8 names
    lh.writeUInt16LE(8, 8); // deflate
    lh.writeUInt16LE(dosTime, 10);
    lh.writeUInt16LE(dosDate, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(body.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nm.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(dosTime, 12);
    ch.writeUInt16LE(dosDate, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(body.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nm.length, 28);
    ch.writeUInt32LE(offset, 42);
    locals.push(lh, nm, body);
    centrals.push(ch, nm);
    offset += 30 + nm.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}
