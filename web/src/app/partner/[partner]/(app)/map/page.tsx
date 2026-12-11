import { PartnerExplore } from "@/components/partner/explore-map";
import { allGroupsWeekly, modelRisk, sumWeeks } from "@/lib/partners/data";
import { appliedExclusions } from "@/lib/partners/model";
import { partnerOf, navMetadata } from "@/lib/partners/server";
import type { TimelinePoint } from "@/lib/types";

export const generateMetadata = navMetadata("map");
export const dynamic = "force-dynamic";

export default async function PartnerMap({ params, searchParams }: { params: Promise<{ partner: string }>; searchParams: Promise<{ w?: string }> }) {
  const p = await partnerOf(params);
  const { w } = await searchParams;
  // the timeline is the partner's own weekly record (its units, reviewed false positives
  // taken out), not the world's; the provinces are coloured by the partner's own model
  const [groups, model, zones] = await Promise.all([allGroupsWeekly(p), modelRisk(p), appliedExclusions(p.id).catch(() => [])]);
  const rows = sumWeeks(groups.map((g) => g.rows));
  const risk = Object.fromEntries((model?.units ?? []).map((u) => [u.slug, { probability: u.probability, level: u.level }]));
  const timeline: TimelinePoint[] = rows.map(({ week, modis, viirs, harmonized, lo, hi }) => ({ week, modis, viirs, harmonized, lo, hi }));
  const latest = timeline[timeline.length - 1]?.week ?? new Date().toISOString().slice(0, 10);
  const initialWeek = w && timeline.some((x) => x.week === w) ? w : latest;
  return (
    <PartnerExplore
      timeline={timeline}
      initialWeek={initialWeek}
      risk={risk}
      zones={zones.map(({ id, lat, lon, radius_km, scope, date, label }) => ({ id, lat, lon, radius_km, scope, date, label }))}
    />
  );
}
