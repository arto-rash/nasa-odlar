import { type NextRequest } from "next/server";
import { getPartner, groupById, unitBySlug } from "@/lib/partners/registry";
import { currentUser } from "@/lib/partners/server";
import { api } from "@/lib/upstream";

export const dynamic = "force-dynamic";

/** Most points sent to the period map (the counts are always complete). */
const MAX_POINTS = 30_000;

/**
 * One area's detections on exactly the days asked for (at most 92, like the export):
 * per-day counts by sensor for the date search, and the points for its map. The
 * calendar is weekly; this is what a single day or a few days actually held.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ partner: string }> }) {
  const p = getPartner((await params).partner);
  if (!p) return new Response("Not found", { status: 404 });
  if (!(await currentUser(p))) return new Response("Unauthorized", { status: 401 });
  const q = req.nextUrl.searchParams;
  const id = q.get("area") ?? "";
  const g = groupById(p, id);
  const u = g ? undefined : unitBySlug(p, id);
  const slugs = g ? g.units.map((x) => x.slug) : u ? [u.unit.slug] : null;
  const from = q.get("from") ?? "";
  const to = q.get("to") ?? "";
  const ok = /^\d{4}-\d{2}-\d{2}$/;
  if (!slugs || !ok.test(from) || !ok.test(to) || to < from || (Date.parse(to) - Date.parse(from)) / 86400_000 > 92) {
    return Response.json({ message: "area, from and to (at most 92 days)" }, { status: 422 });
  }

  type Pts = { columns: string[]; points: (string | number)[][]; truncated: boolean };
  const parts = await Promise.all(slugs.map((slug) => api<Pts>("/hotspots", { search: `?start=${from}&end=${to}&region=${slug}&limit=50000` })));
  const byDay = new Map<string, [number, number]>();
  const points: [number, number, 0 | 1][] = [];
  for (const d of parts) {
    const ix = (c: string) => d.columns.indexOf(c);
    const [di, la, lo, se] = [ix("date"), ix("lat"), ix("lon"), ix("sensor")];
    for (const x of d.points) {
      const day = String(x[di]).slice(0, 10);
      const v = x[se] === "V" ? 1 : 0;
      const c = byDay.get(day) ?? [0, 0];
      c[v] += 1;
      byDay.set(day, c);
      points.push([Number(x[lo]), Number(x[la]), v]);
    }
  }
  const days = [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([day, [m, v]]) => [day, m, v] as const);
  // an even sample when there are too many to draw (keeps the spread, not just the first days)
  const step = Math.max(1, Math.ceil(points.length / MAX_POINTS));
  const shown = step === 1 ? points : points.filter((_, i) => i % step === 0);
  return Response.json(
    {
      days,
      points: shown.map(([lon, lat, s]) => [Math.round(lon * 1e4) / 1e4, Math.round(lat * 1e4) / 1e4, s]),
      sampled: step > 1,
      truncated: parts.some((d) => d.truncated),
    },
    { headers: { "Cache-Control": "private, max-age=300" } },
  );
}
