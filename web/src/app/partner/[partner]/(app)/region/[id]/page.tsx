import { ArrowRight, ChevronLeft, ChevronRight, Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CurveLegend, SeasonBars, SeasonCurve, type SeasonBar } from "@/components/partner/charts";
import { CalendarPanel, type WeekRow } from "@/components/partner/calendar-panel";
import { CausesCard } from "@/components/partner/causes-card";
import { causesFor } from "@/lib/partners/causes";
import { Card, Delta, ExtremeBadge, RiskBadge, Stat } from "@/components/partner/ui";
import { dataEnd, groupRisk, groupWeekly, seasonCalendar, seasonCurves, seasonToDate, seasonTotals, unitRisk, unitsMeta, unitWeekly } from "@/lib/partners/data";
import { fmt, fmtDate, fmtFixed, seasonSpan } from "@/lib/partners/i18n";
import { agreement, partnerSeason } from "@/lib/partners/public-stats";
import { getPartner, groupById, groupName, unitBySlug } from "@/lib/partners/registry";
import { seasonLabel } from "@/lib/partners/season";
import { getT, partnerOf } from "@/lib/partners/server";

export const dynamic = "force-dynamic";

type Params = Promise<{ partner: string; id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { partner, id } = await params;
  const p = getPartner(partner);
  const g = p && groupById(p, id);
  const u = p && unitBySlug(p, id);
  return { title: g ? groupName(g) : u ? u.unit.name : undefined };
}

/** A group (región) or one of its units (provincia). */
export default async function PartnerRegion({ params }: { params: Params }) {
  const p = await partnerOf(params);
  const { id } = await params;
  const { lang, t } = await getT(p);
  const start = p.seasonStart;
  const group = groupById(p, id);
  const unit = group ? undefined : unitBySlug(p, id);
  const parent = group ?? unit?.group;
  if (!parent) notFound();

  const units = group ? group.units : [unit!.unit];
  const [rows, meta, risks] = await Promise.all([
    group ? groupWeekly(p, group) : unitWeekly(unit!.unit.slug, p.id),
    unitsMeta(p),
    Promise.all(units.map(async (u) => ({ u, d: await unitRisk(u.slug, p) }))),
  ]);
  const cal = seasonCalendar(rows, start);
  // the partner's own statistics by cause, for the whole region (not published per unit)
  const causes = parent.code ? causesFor(p, parent.code) : null;
  // compact weekly rows for the date search (rounded: ~25 years × 52 weeks)
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const weekRows: WeekRow[] = rows.map((w) => [w.week, r1(w.harmonized), r1(w.lo), r1(w.hi), w.naive]);
  const totals = seasonTotals(rows, start);
  const td = seasonToDate(rows, start);
  const curves = seasonCurves(rows, start);
  const current = td?.season ?? 0;
  const complete = totals.filter((s) => s.season >= 2001 && s.season < current);
  const mean = complete.reduce((a, s) => a + s.harmonized, 0) / Math.max(1, complete.length);
  const record = complete.reduce<(typeof complete)[number] | null>((a, s) => (!a || s.harmonized > a.harmonized ? s : a), null);
  const risk = group
    ? groupRisk(group, meta)
    : (() => {
        const m = meta.get(unit!.unit.slug);
        return m?.level ? { level: m.level, probability: m.probability ?? 0, extremeAlarm: m.extremeAlarm ?? false } : null;
      })();
  const bars: SeasonBar[] = totals.map((s) => {
    const c = group ? partnerSeason(p.id, group.id, s.season) : null;
    return { season: s.season, value: s.harmonized, lo: s.lo, hi: s.hi, raw: s.naive, partial: s.season < 2001 || s.season >= current, partnerHa: c?.ha ?? null, partnerN: c?.n ?? null };
  });
  const agree = group && p.publicStats ? agreement(p.id, group.id, complete) : null;
  const area = group ? group.id : unit!.unit.slug;
  const exportHref = (kind: string) => `/export?area=${area}&kind=${kind}&format=csv-es`;
  // the last 90 days of individual detections, as GIS files (the API allows 92 days at most)
  const last = (await dataEnd().catch(() => null)) ?? new Date().toISOString().slice(0, 10);
  const first = new Date(Date.parse(`${last}T00:00:00Z`) - 89 * 86400_000).toISOString().slice(0, 10);
  const pointsHref = (format: string) => `/export?area=${area}&kind=hotspots&format=${format}&from=${first}&to=${last}`;
  // how much of an average season has usually happened by now (from the same 5-season average curve)
  const now = curves ? curves.current.filter(Number.isFinite).length - 1 : -1;
  const doneShare = curves && now >= 0 && curves.average.at(-1)! > 0 ? curves.average[now] / curves.average.at(-1)! : null;
  const code = (g: typeof parent) => (g.code ? `${t.overview.region} ${g.code}` : t.overview.region);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          {/* breadcrumbs: Regions › Region › Province */}
          <nav aria-label="breadcrumb" className="flex flex-wrap items-center gap-1 text-[13px] text-faint">
            <Link href="/regions" className="inline-flex items-center gap-1 hover:text-text">
              <ChevronLeft className="size-3.5" />
              {t.nav.regions}
            </Link>
            <ChevronRight className="size-3.5 text-line-strong" aria-hidden />
            {group ? (
              <span className="text-dim">{code(group)}</span>
            ) : (
              <>
                <Link href={`/region/${parent.id}`} className="hover:text-text">
                  {code(parent)} {groupName(parent, true)}
                </Link>
                <ChevronRight className="size-3.5 text-line-strong" aria-hidden />
                <span className="text-dim">{t.region.province}</span>
              </>
            )}
          </nav>
          <h1 className="font-display text-[30px] leading-tight sm:text-[36px]">{group ? groupName(group) : unit!.unit.name}</h1>
          {group && group.units.length > 1 && (
            <p className="mt-1.5 text-[13.5px] text-faint">
              {t.region.provinces}:{" "}
              {group.units.map((u, i) => (
                <span key={u.slug}>
                  {i > 0 && <span className="mx-1.5 text-line-strong">/</span>}
                  <Link href={`/region/${u.slug}`} className="text-dim underline decoration-line-strong underline-offset-4 hover:text-text">
                    {u.name}
                  </Link>
                </span>
              ))}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13.5px]">
          <a href={exportHref("weekly")} className="inline-flex items-center gap-1.5 text-dim hover:text-text">
            <Download className="size-4" /> {t.export.weekly} (CSV)
          </a>
          <a href={exportHref("season")} className="inline-flex items-center gap-1.5 text-dim hover:text-text">
            <Download className="size-4" /> {t.export.season.split(" (")[0]} (CSV)
          </a>
          <span className="inline-flex items-center gap-1.5 text-dim">
            <Download className="size-4" /> {t.export.recent}:
            <a href={pointsHref("shp")} className="underline decoration-line-strong underline-offset-4 hover:text-text">SHP</a>
            <a href={pointsHref("kml")} className="underline decoration-line-strong underline-offset-4 hover:text-text">KML</a>
            <a href={pointsHref("csv-es")} className="underline decoration-line-strong underline-offset-4 hover:text-text">CSV</a>
          </span>
          <Link href={`/download?area=${area}`} className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong px-3 py-1.5 text-text hover:bg-panel-hover">
            <Download className="size-4" /> {t.nav.export}
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label={`${t.overview.seasonToDate} ${td ? seasonLabel(td.season, start) : ""}`}
          value={fmt(td?.current, lang)}
          sub={td ? <>{t.overview.average}: <Delta current={td.current} base={td.average} lang={lang} /></> : undefined}
        />
        <Stat
          label={t.overview.risk}
          hint={t.overview.riskHint}
          value={<RiskBadge level={risk?.level} labels={t.level} className="text-[22px]" />}
          sub={
            risk ? (
              <span className="flex flex-wrap items-center gap-2">
                {fmt(risk.probability * 100, lang)}%
                {risk.extremeAlarm && <span className="text-[12px] font-medium text-[var(--risk-extreme)]">{t.model.extremeShort}</span>}
              </span>
            ) : undefined
          }
        />
        <Stat label={t.region.meanSeason} value={fmt(mean, lang)} sub={`${seasonLabel(2001, start)} – ${seasonLabel(current - 1, start)}`} />
        <Stat label={t.region.record} value={record ? seasonLabel(record.season, start) : "–"} sub={record ? `${fmt(record.harmonized, lang)} ${t.units.detections}` : undefined} />
      </div>

      {curves && (
        <Card title={`${t.overview.seasonToDate} ${seasonLabel(curves.season, start)}`} lead={t.overview.vsAverage} action={<CurveLegend />}>
          <SeasonCurve current={curves.current} previous={curves.previous} average={curves.average} height={220} />
          {doneShare != null && doneShare < 0.97 && (
            <p className="mt-3 text-[12.5px] text-faint">
              {t.region.inProgress.replace("{span}", seasonSpan(lang, start)).replace("{pct}", fmt(doneShare * 100, lang))}
            </p>
          )}
        </Card>
      )}

      <Card title={t.region.calendar} lead={t.region.calendarLead}>
        <CalendarPanel cal={{ seasons: cal.seasons, matrix: cal.matrix, raw: cal.raw, spread: cal.spread, state: cal.state }} weeks={weekRows} area={area} />
      </Card>

      <Card
        title={t.region.seasons}
        lead={t.region.seasonsLead}
        action={
          agree ? (
            <span className="inline-flex items-center gap-3 text-[12.5px] text-faint">
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[var(--harmonized)]" />ODLAR</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[var(--viirs)]" />{t.region.partnerHa}</span>
            </span>
          ) : undefined
        }
      >
        <SeasonBars data={bars} />
        {agree && agree.odlar != null && (
          <p className="mt-3 text-[13px] text-dim">
            {t.data.agreement}: <b className="tabular text-text">{fmtFixed(agree.odlar, lang)}</b> ({t.data.agreementRaw}: {fmtFixed(agree.raw, lang)}),{" "}
            {agree.n} {t.data.seasonsCompared} ({seasonLabel(agree.first!, start)} – {seasonLabel(agree.last!, start)}).{" "}
            <Link href="/data" className="inline-flex items-center gap-1 text-accent-text hover:underline">
              {t.nav.data} <ArrowRight className="size-3.5" />
            </Link>
          </p>
        )}
      </Card>

      {causes && <CausesCard periods={causes} region={groupName(parent)} unit={unit ? unit.unit.name : undefined} edition={p.causes!.source.edition} />}

      <Card title={t.region.risk} lead={t.region.riskLead}>
        <div className="-mx-4 overflow-x-auto sm:-mx-5">
          <table className="w-full min-w-[560px] text-[13.5px]">
            <thead>
              <tr className="border-b border-line text-left text-[12px] text-faint">
                <th className="px-4 py-2 font-normal sm:px-5">{t.region.province}</th>
                <th className="px-2 py-2 font-normal">{t.overview.risk}</th>
                <th className="px-2 py-2 text-right font-normal">{t.region.outlook}</th>
                <th className="px-4 py-2 text-right font-normal sm:px-5">{t.region.usual}</th>
              </tr>
            </thead>
            <tbody>
              {risks.map(({ u, d }) => (
                <tr key={u.slug} className="border-b border-line/60 last:border-0">
                  <td className="px-4 py-2 sm:px-5">
                    <Link href={`/region/${u.slug}`} className="hover:text-[var(--accent-text)]">{u.name}</Link>
                  </td>
                  <td className="px-2 py-2">
                    {d ? (
                      <span className="inline-flex items-center gap-2">
                        <RiskBadge level={d.short.level} labels={t.level} />
                        <span className="text-[12px] text-faint tabular">{fmt(d.short.probability * 100, lang)}%</span>
                        <ExtremeBadge on={d.short.extremeAlarm} probability={d.short.extreme} label={t.model.extremeShort} hint={t.model.extreme} lang={lang} />
                      </span>
                    ) : "–"}
                  </td>
                  <td className="px-2 py-2 text-right tabular">
                    {d ? (
                      <>
                        {fmt(d.outlook.q50, lang)} <span className="text-[12px] text-faint">({fmt(d.outlook.q10, lang)}–{fmt(d.outlook.q90, lang)})</span>
                      </>
                    ) : "–"}
                  </td>
                  <td className="px-4 py-2 text-right tabular text-dim sm:px-5">{d ? fmt(d.outlook.normal, lang) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {risks[0]?.d && <p className="mt-3 text-[12.5px] text-faint">{t.overview.dataThrough} {fmtDate(risks[0].d.as_of, lang)}</p>}
        <p className="mt-1.5 text-[12.5px] text-faint">{t.overview.riskHint}</p>
      </Card>
    </div>
  );
}
