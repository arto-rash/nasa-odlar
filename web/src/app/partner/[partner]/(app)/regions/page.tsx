import type { Metadata } from "next";
import { RegionsTable, type RegionRow } from "@/components/partner/regions-table";
import { allGroupsWeekly, groupRisk, seasonToDate, unitsMeta } from "@/lib/partners/data";
import { groupName } from "@/lib/partners/registry";
import { getT, partnerOf } from "@/lib/partners/server";
import { pick } from "@/lib/partners/types";

export const metadata: Metadata = { title: "Regiones" };
export const dynamic = "force-dynamic";

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
/** "XIV" → 14, "7" → 7; anything else sorts last. */
function codeValue(code?: string): number {
  if (!code) return Infinity;
  if (/^\d+$/.test(code)) return Number(code);
  if (!/^[IVXLC]+$/.test(code)) return Infinity;
  return [...code].reduce((sum, ch, i, a) => sum + (ROMAN[ch] < (ROMAN[a[i + 1]] ?? 0) ? -ROMAN[ch] : ROMAN[ch]), 0);
}

export default async function PartnerRegions({ params }: { params: Promise<{ partner: string }> }) {
  const p = await partnerOf(params);
  const { lang, t } = await getT(p);
  const [groups, meta] = await Promise.all([allGroupsWeekly(p), unitsMeta(p)]);
  const rows: RegionRow[] = groups.map(({ group, rows }, i) => {
    const td = seasonToDate(rows, p.seasonStart);
    const risk = groupRisk(group, meta);
    return {
      id: group.id,
      code: group.code ?? "",
      codeSort: group.codeSort ?? codeValue(group.code),
      name: groupName(group),
      units: group.units.map((u) => u.name),
      order: i,
      current: td?.current ?? 0,
      average: td?.average ?? 0,
      probability: risk?.probability ?? null,
      level: risk?.level ?? null,
      focus: p.focus.includes(group.id),
    };
  });
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[30px] leading-tight sm:text-[36px]">{t.nav.regions}</h1>
        <p className="mt-2 max-w-[80ch] text-[14.5px] text-dim">{t.regions.lead}</p>
      </div>
      <RegionsTable rows={rows} orderLabel={p.orderLabel ? pick(p.orderLabel, lang) : null} />
    </div>
  );
}
