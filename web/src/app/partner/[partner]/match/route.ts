import { type NextRequest } from "next/server";
import { getPartner } from "@/lib/partners/registry";
import { currentUser } from "@/lib/partners/server";
import { api } from "@/lib/upstream";

export const dynamic = "force-dynamic";

// Which uploaded fires had a satellite detection nearby: within 2 km, from the day
// before to 3 days after the given start date. Only date, coordinates and area of at
// most 300 fires arrive here; nothing is stored or logged.
const MAX = 300;
const KM = 2;
const RECORD_START = "2000-11-01";

type Fire = { date: string; lat: number; lon: number };
type Pts = { columns: string[]; points: (string | number)[][]; truncated: boolean };

const day = (iso: string, d: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + d * 86400_000).toISOString().slice(0, 10);

function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180;
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 6371;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ partner: string }> }) {
  const p = getPartner((await params).partner);
  if (!p) return new Response("Not found", { status: 404 });
  if (!(await currentUser(p))) return new Response("Unauthorized", { status: 401 });
  // only fires inside the partner's area (with a margin) are looked up
  const [[w, s], [e, n]] = p.bounds;
  let fires: Fire[];
  try {
    const body = await req.json();
    fires = (Array.isArray(body?.fires) ? body.fires : [])
      .slice(0, MAX)
      .filter((f: Fire) => /^\d{4}-\d{2}-\d{2}$/.test(f?.date) && Number.isFinite(f?.lat) && Number.isFinite(f?.lon) && f.lat > s - 1 && f.lat < n + 1 && f.lon > w - 1 && f.lon < e + 1);
  } catch {
    return Response.json({ message: "bad request" }, { status: 400 });
  }
  const today = new Date().toISOString().slice(0, 10);

  // one detection query per calendar month of fires, over the box around that month's fires
  const groups = new Map<string, Fire[]>();
  for (const f of fires) {
    if (f.date < RECORD_START || f.date > today) continue;
    const k = f.date.slice(0, 7);
    groups.set(k, [...(groups.get(k) ?? []), f]);
  }
  const points: { lat: number; lon: number; date: string; sensor: string }[] = [];
  let truncated = false;
  const months = [...groups.values()];
  for (let i = 0; i < months.length; i += 6) {
    await Promise.all(
      months.slice(i, i + 6).map(async (fs) => {
        const lats = fs.map((f) => f.lat);
        const lons = fs.map((f) => f.lon);
        const bbox = [Math.min(...lons) - 0.05, Math.min(...lats) - 0.05, Math.max(...lons) + 0.05, Math.max(...lats) + 0.05].map((v) => v.toFixed(3)).join(",");
        const dates = fs.map((f) => f.date).sort();
        const start = day(dates[0], -1);
        const end = day(dates[dates.length - 1], 3);
        try {
          const d = await api<Pts>("/hotspots", { search: `?start=${start}&end=${end}&bbox=${bbox}&limit=50000` });
          const ix = (c: string) => d.columns.indexOf(c);
          truncated ||= d.truncated;
          for (const p of d.points) points.push({ lon: Number(p[ix("lon")]), lat: Number(p[ix("lat")]), date: String(p[ix("date")]), sensor: String(p[ix("sensor")]) });
        } catch {
          // a month that fails is reported as not checked, never as "not detected"
          for (const f of fs) (f as Fire & { unchecked?: boolean }).unchecked = true;
        }
      }),
    );
  }

  const results = fires.map((f) => {
    if (f.date < RECORD_START) return { status: "before" as const };
    if ((f as Fire & { unchecked?: boolean }).unchecked || f.date > today) return { status: "unchecked" as const };
    const lo = day(f.date, -1);
    const hi = day(f.date, 3);
    const near = points.filter((p) => p.date >= lo && p.date <= hi && Math.abs(p.lat - f.lat) < 0.03 && km(f, p) <= KM);
    return { status: near.length ? ("detected" as const) : ("missed" as const), n: near.length, viirs: near.filter((p) => p.sensor === "V").length };
  });
  return Response.json({ results, truncated, rule: { km: KM, daysBefore: 1, daysAfter: 3 } }, { headers: { "Cache-Control": "no-store" } });
}
