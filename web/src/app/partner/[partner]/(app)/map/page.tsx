import type { Metadata } from "next";
import { PartnerExplore } from "@/components/partner/explore-map";
import { unitWeekly } from "@/lib/partners/data";
import { partnerOf } from "@/lib/partners/server";
import type { TimelinePoint } from "@/lib/types";

export const metadata: Metadata = { title: "Mapa" };
export const dynamic = "force-dynamic";

export default async function PartnerMap({ params, searchParams }: { params: Promise<{ partner: string }>; searchParams: Promise<{ w?: string }> }) {
  const p = await partnerOf(params);
  const { w } = await searchParams;
  // the timeline is the partner country's own weekly record, not the world's
  const rows = await unitWeekly(p.country);
  const timeline: TimelinePoint[] = rows.map(({ week, modis, viirs, harmonized, lo, hi }) => ({ week, modis, viirs, harmonized, lo, hi }));
  const latest = timeline[timeline.length - 1]?.week ?? new Date().toISOString().slice(0, 10);
  const initialWeek = w && timeline.some((x) => x.week === w) ? w : latest;
  return <PartnerExplore timeline={timeline} initialWeek={initialWeek} />;
}
