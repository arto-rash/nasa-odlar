import type { Metadata } from "next";
import Link from "next/link";
import { CausesCard } from "@/components/partner/causes-card";
import { ComparePicker } from "@/components/partner/compare-picker";
import { Card, Delta, RiskBadge } from "@/components/partner/ui";
import { causesFor } from "@/lib/partners/causes";
import { groupRisk, groupWeekly, seasonToDate, seasonTotals, unitsMeta } from "@/lib/partners/data";
import { fmt, fmtFixed } from "@/lib/partners/i18n";
import { agreement, partnerSeason } from "@/lib/partners/public-stats";
import { groupById, groupName } from "@/lib/partners/registry";
import { seasonLabel } from "@/lib/partners/season";
import { getT, partnerOf } from "@/lib/partners/server";
import type { Group, PartnerConfig } from "@/lib/partners/types";

export const dynamic = "force-dynamic";

type Params = Promise<{ partner: string }>;
type Search = Promise<{ r?: string; a?: string; b?: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const p = await partnerOf(params);
  const { t } = await getT(p);
  return { title: t.compare.title };
}

/** Everything the region page shows for one group, computed the same way. */
async function load(p: PartnerConfig, g: Group, meta: Awaited<ReturnType<typeof unitsMeta>>) {
  const start = p.seasonStart;
  const rows = await groupWeekly(p, g);
  const totals = seasonTotals(rows, start);
  const td = seasonToDate(rows, start);
  const current = td?.season ?? 0;
  const complete = totals.filter((s) => s.season >= 2001 && s.season < current);
  const mean = complete.reduce((a, s) => a + s.harmonized, 0) / Math.max(1, complete.length);
  const record = complete.reduce<(typeof complete)[number] | null>((a, s) => (!a || s.harmonized > a.harmonized ? s : a), null);
  const agree = p.publicStats ? agreement(p.id, g.id, complete) : null;
  const causes = g.code ? causesFor(p, g.code) : null;
  return { g, td, current, complete, mean, record, agree, causes, risk: groupRisk(g, meta) };
}

export default async function PartnerCompare({ params, searchParams }: { params: Params; searchParams: Search }) {
  const p = await partnerOf(params);
  const { lang, t } = await getT(p);
  const c = t.compare;
  const start = p.seasonStart;
  const q = await searchParams;
  // ?r=biobio,valparaiso,nuble (2 to 4 distinct regions); ?a=&b= still works; default: the focus regions
  const asked = (q.r ?? [q.a, q.b].filter(Boolean).join(",")).split(",").map((id) => groupById(p, id.trim())).filter((g): g is Group => !!g);
  const picked = [...new Map(asked.map((g) => [g.id, g])).values()].slice(0, 4);
  for (const g of [...p.focus.map((id) => groupById(p, id)), ...p.groups]) if (picked.length < 2 && g && !picked.includes(g)) picked.push(g);
  const meta = await unitsMeta(p);
  const both = await Promise.all(picked.map((g) => load(p, g, meta)));
  const A = both[0];

  // the partner's latest season with figures for both groups
  const lastStats = [...A.complete].reverse().find((s) => both.every((x) => partnerSeason(p.id, x.g.id, s.season)))?.season ?? null;
  // the last ten complete seasons, side by side
  const seasons = A.complete.slice(-10).map((s) => s.season).reverse();
  const val = (x: typeof A, season: number) => x.complete.find((s) => s.season === season);

  const row = (label: React.ReactNode, cell: (x: typeof A) => React.ReactNode, sub?: React.ReactNode) => (
    <tr className="border-b border-line/60 last:border-0">
      <th className="px-4 py-3 text-left align-top font-normal text-dim sm:px-5">
        {label}
        {sub && <span className="block text-[12px] text-faint">{sub}</span>}
      </th>
      {both.map((x) => (
        <td key={x.g.id} className="px-4 py-3 align-top tabular sm:px-5">
          {cell(x)}
        </td>
      ))}
    </tr>
  );
  const name = (g: Group) => (g.code ? `${g.code} · ${groupName(g)}` : groupName(g));
  const topCause = (x: typeof A) => {
    const per = x.causes?.[1];
    const r = per?.rows[0];
    return r && per && per.ha > 0 ? (
      <>
        {t.causes.names[r[0]] ?? r[0]} <span className="text-faint">· {fmt((r[2] / per.ha) * 100, lang)} %</span>
      </>
    ) : (
      "–"
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h1 className="font-display text-[30px] leading-tight sm:text-[36px]">{c.title}</h1>
          <p className="mt-1.5 max-w-[640px] text-[14px] text-dim">{c.lead}</p>
        </div>
        <ComparePicker ids={picked.map((g) => g.id)} />
      </div>

      <Card className="!p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-[14px]" style={{ minWidth: 220 + both.length * 190 }}>
            <thead>
              <tr className="border-b border-line text-left">
                <th className="w-[26%] px-4 py-3 font-normal sm:px-5" />
                {both.map((x) => (
                  <th key={x.g.id} className="px-4 py-3 font-semibold sm:px-5">
                    <Link href={`/region/${x.g.id}`} className="hover:text-[var(--accent-text)]">
                      {name(x.g)}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {row(
                `${t.overview.seasonToDate} ${A.td ? seasonLabel(A.td.season, start) : ""}`,
                (x) =>
                  x.td ? (
                    <>
                      {fmt(x.td.current, lang)} {t.units.detections}
                      <span className="block text-[12px] text-faint">
                        {t.overview.average}: {fmt(x.td.average, lang)} (<Delta current={x.td.current} base={x.td.average} lang={lang} />)
                      </span>
                    </>
                  ) : "–",
              )}
              {row(t.overview.risk, (x) =>
                x.risk ? (
                  <span className="inline-flex items-center gap-2">
                    <RiskBadge level={x.risk.level} labels={t.level} />
                    <span className="text-[12px] text-faint">{fmt(x.risk.probability * 100, lang)}%</span>
                  </span>
                ) : "–",
              )}
              {row(
                t.region.meanSeason,
                (x) => `${fmt(x.mean, lang)} ${t.units.detections}`,
                `${seasonLabel(2001, start)} – ${seasonLabel(A.current - 1, start)}`,
              )}
              {row(t.region.record, (x) =>
                x.record ? (
                  <>
                    {seasonLabel(x.record.season, start)}
                    <span className="block text-[12px] text-faint">
                      {fmt(x.record.harmonized, lang)} {t.units.detections}
                    </span>
                  </>
                ) : "–",
              )}
              {lastStats != null &&
                row(t.region.partnerN, (x) => fmt(partnerSeason(p.id, x.g.id, lastStats)?.n, lang), `${t.region.season} ${seasonLabel(lastStats, start)}`)}
              {lastStats != null &&
                row(
                  t.region.partnerHa,
                  (x) => `${fmt(partnerSeason(p.id, x.g.id, lastStats)?.ha, lang)} ha`,
                  `${t.region.season} ${seasonLabel(lastStats, start)}`,
                )}
              {p.publicStats &&
                row(
                  t.data.agreement,
                  (x) =>
                    x.agree && x.agree.odlar != null ? (
                      <>
                        {fmtFixed(x.agree.odlar, lang)}
                        <span className="block text-[12px] text-faint">
                          {t.data.agreementRaw}: {fmtFixed(x.agree.raw, lang)} · {x.agree.n} {t.data.seasonsCompared}
                        </span>
                      </>
                    ) : "–",
                  c.agreementSub,
                )}
              {p.causes && row(c.topCause, topCause, A.causes ? t.causes.range.replace("{a}", seasonLabel(A.causes[1].from - 1, start)).replace("{b}", seasonLabel(A.causes[1].to - 1, start)) : undefined)}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title={c.seasons} lead={c.seasonsLead}>
        <div className="-mx-4 overflow-x-auto sm:-mx-5">
          <table className="w-full text-[13.5px]" style={{ minWidth: 140 + both.length * (p.publicStats ? 220 : 120) }}>
            <thead>
              <tr className="text-left text-[12px] text-faint">
                <th className="px-4 py-2 font-normal sm:px-5">{t.region.season}</th>
                {both.map((x) => (
                  <th key={x.g.id} colSpan={p.publicStats ? 2 : 1} className="border-l border-line/60 px-2 pb-1.5 pt-2 text-center text-[14px] font-semibold text-text">
                    {groupName(x.g)}
                  </th>
                ))}
              </tr>
              <tr className="border-b border-line text-left text-[11.5px] text-faint">
                <th className="px-4 pb-2 font-normal sm:px-5" />
                {both.map((x) => (
                  <Cols key={x.g.id} odlar={t.region.value} partner={p.publicStats ? t.region.partnerHa : null} />
                ))}
              </tr>
            </thead>
            <tbody>
              {seasons.map((s) => (
                <tr key={s} className="border-b border-line/60 last:border-0">
                  <td className="px-4 py-2 sm:px-5">{seasonLabel(s, start)}</td>
                  {both.map((x) => (
                    <SeasonCells key={x.g.id} odlar={val(x, s)?.harmonized} ha={p.publicStats ? (partnerSeason(p.id, x.g.id, s)?.ha ?? null) : undefined} lang={lang} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[12.5px] text-faint">{c.note}</p>
      </Card>

      {both.some((x) => x.causes) && (
        <div className="grid gap-6 xl:grid-cols-2">
          {both.filter((x) => x.causes).map((x) => (
            <div key={x.g.id}>
              <h2 className="mb-2 text-[14px] font-semibold">{name(x.g)}</h2>
              <CausesCard periods={x.causes!} region={groupName(x.g)} edition={p.causes!.source.edition} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Cols({ odlar, partner }: { odlar: string; partner: string | null }) {
  return (
    <>
      <th className="border-l border-line/60 px-2 pb-2 text-right font-normal">{odlar}</th>
      {partner && <th className="px-2 pb-2 text-right font-normal">{partner}</th>}
    </>
  );
}

function SeasonCells({ odlar, ha, lang }: { odlar: number | undefined; ha: number | null | undefined; lang: Parameters<typeof fmt>[1] }) {
  return (
    <>
      <td className="border-l border-line/60 px-2 py-2 text-right tabular">{fmt(odlar, lang)}</td>
      {ha !== undefined && <td className="px-2 py-2 text-right tabular text-dim">{ha == null ? "–" : fmt(ha, lang)}</td>}
    </>
  );
}
