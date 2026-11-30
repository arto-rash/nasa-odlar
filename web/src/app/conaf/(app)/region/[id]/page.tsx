import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CurveLegend, SeasonBars, SeasonCurve, type SeasonBar } from "@/components/conaf/charts";
import { SeasonCalendar } from "@/components/conaf/season-calendar";
import { Card, Delta, RiskBadge, Stat } from "@/components/conaf/ui";
import {
  provinceRisk, provincesMeta, provinceWeekly, regionRisk, regionWeekly, seasonCalendar, seasonCurves, seasonToDate, seasonTotals,
} from "@/lib/conaf/data";
import { fmt, fmtDate, fmtFixed, seasonLabel } from "@/lib/conaf/i18n";
import { agreement, conafSeason } from "@/lib/conaf/public-stats";
import { provinceBySlug, REGIONS, regionById, regionName } from "@/lib/conaf/regions";
import { getT } from "@/lib/conaf/server";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const r = regionById(id);
  const p = provinceBySlug(id);
  return { title: r ? regionName(r) : p ? p.province.name : "Región" };
}

export default async function ConafRegion({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { lang, t } = await getT();
  const region = regionById(id);
  const prov = region ? undefined : provinceBySlug(id);
  const parent = region ?? prov?.region;
  if (!parent) notFound();

  const provinces = region ? region.provinces : [prov!.province];
  const [rows, meta, risks] = await Promise.all([
    region ? regionWeekly(region) : provinceWeekly(prov!.province.slug),
    provincesMeta(),
    Promise.all(provinces.map(async (p) => ({ p, d: await provinceRisk(p.slug) }))),
  ]);
  const cal = seasonCalendar(rows);
  const totals = seasonTotals(rows);
  const td = seasonToDate(rows);
  const curves = seasonCurves(rows);
  const current = td?.season ?? 0;
  const complete = totals.filter((s) => s.season >= 2001 && s.season < current);
  const mean = complete.reduce((a, s) => a + s.harmonized, 0) / Math.max(1, complete.length);
  const record = complete.reduce<(typeof complete)[number] | null>((a, s) => (!a || s.harmonized > a.harmonized ? s : a), null);
  const risk = region ? regionRisk(region, meta) : (() => {
    const m = meta.get(prov!.province.slug);
    return m?.level ? { level: m.level, probability: m.probability ?? 0 } : null;
  })();
  const bars: SeasonBar[] = totals.map((s) => {
    const c = region ? conafSeason(region.id, s.season) : null;
    return { season: s.season, value: s.harmonized, lo: s.lo, hi: s.hi, raw: s.naive, partial: s.season < 2001 || s.season >= current, conafHa: c?.ha ?? null, conafN: c?.n ?? null };
  });
  const agree = region ? agreement(region.id, complete) : null;
  const name = region ? regionName(region) : prov!.province.name;
  const exportHref = (kind: string) => `/export?area=${region ? region.id : prov!.province.slug}&kind=${kind}&format=csv-es`;

  return (
    <div className="space-y-6">
      <nav className="-mx-1 flex gap-1 overflow-x-auto pb-1 text-[13px]" aria-label={t.nav.regions}>
        {REGIONS.map((r) => (
          <a
            key={r.id}
            href={`/region/${r.id}`}
            className={`shrink-0 rounded-full border px-3 py-1 transition ${r.id === parent.id ? "border-ember-400 text-text" : "border-line text-dim hover:text-text"}`}
          >
            {regionName(r, true)}
          </a>
        ))}
      </nav>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] text-faint">
            {region ? `Región ${region.code}` : (
              <>
                {t.region.province} · <a href={`/region/${parent.id}`} className="hover:text-text">Región {parent.code} {regionName(parent, true)}</a>
              </>
            )}
          </p>
          <h1 className="font-display text-[30px] leading-tight sm:text-[36px]">{name}</h1>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[12.5px]">
            {region &&
              region.provinces.map((p) => (
                <a key={p.slug} href={`/region/${p.slug}`} className="rounded-full bg-panel-hover px-2.5 py-0.5 text-dim hover:text-text">
                  {p.name}
                </a>
              ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-[13px]">
          <a href={exportHref("weekly")} className="inline-flex items-center gap-1.5 rounded-full border border-line-strong px-3 py-1.5 hover:bg-panel-hover">
            <Download className="size-3.5" /> {t.export.weekly} CSV
          </a>
          <a href={exportHref("season")} className="inline-flex items-center gap-1.5 rounded-full border border-line-strong px-3 py-1.5 hover:bg-panel-hover">
            <Download className="size-3.5" /> {t.export.season.split(" (")[0]} CSV
          </a>
          <a href={`/exportar?area=${region ? region.id : prov!.province.slug}`} className="inline-flex items-center gap-1.5 rounded-full bg-ember-500 px-3 py-1.5 text-white hover:bg-ember-400">
            {region ? t.region.export : t.region.exportProvince}
          </a>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label={`${t.overview.seasonToDate} ${td ? seasonLabel(td.season) : ""}`}
          value={fmt(td?.current, lang)}
          sub={td ? <>{t.overview.average}: <Delta current={td.current} base={td.average} lang={lang} /></> : undefined}
        />
        <Stat label={t.overview.risk} value={<RiskBadge level={risk?.level} lang={lang} className="text-[22px]" />} sub={risk ? `${fmt(risk.probability * 100, lang)}%` : undefined} />
        <Stat label={t.region.meanSeason} value={fmt(mean, lang)} sub={`2001-2002 – ${seasonLabel(current - 1)}`} />
        <Stat label={t.region.record} value={record ? seasonLabel(record.season) : "–"} sub={record ? `${fmt(record.harmonized, lang)} ${t.units.detections}` : undefined} />
      </div>

      {curves && (
        <Card title={`${t.overview.seasonToDate} ${seasonLabel(curves.season)}`} lead={t.overview.vsAverage} action={<CurveLegend lang={lang} />}>
          <SeasonCurve current={curves.current} previous={curves.previous} average={curves.average} lang={lang} height={220} />
        </Card>
      )}

      <Card title={t.region.calendar} lead={t.region.calendarLead}>
        <SeasonCalendar seasons={cal.seasons} matrix={cal.matrix} raw={cal.raw} spread={cal.spread} state={cal.state} lang={lang} />
      </Card>

      <Card
        title={t.region.seasons}
        lead={t.region.seasonsLead}
        action={
          region ? (
            <span className="inline-flex items-center gap-3 text-[12.5px] text-faint">
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[var(--harmonized)]" />ODLAR</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-[var(--viirs)]" />{t.region.conafHa}</span>
            </span>
          ) : undefined
        }
      >
        <SeasonBars data={bars} lang={lang} />
        {agree && agree.odlar != null && (
          <p className="mt-3 text-[13px] text-dim">
            {t.data.agreement}: <b className="tabular text-text">{fmtFixed(agree.odlar, lang)}</b> ({t.data.agreementRaw}: {fmtFixed(agree.raw, lang)}),{" "}
            {agree.n} {t.data.seasonsCompared} ({seasonLabel(agree.first!)} – {seasonLabel(agree.last!)}).{" "}
            <Link href="/datos" className="text-accent-text hover:underline">{t.nav.data} →</Link>
          </p>
        )}
      </Card>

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
              {risks.map(({ p, d }) => (
                <tr key={p.slug} className="border-b border-line/60 last:border-0">
                  <td className="px-4 py-2 sm:px-5">
                    <a href={`/region/${p.slug}`} className="hover:text-ember-200">{p.name}</a>
                  </td>
                  <td className="px-2 py-2">
                    {d ? (
                      <span className="inline-flex items-center gap-2">
                        <RiskBadge level={d.short.level} lang={lang} />
                        <span className="text-[12px] text-faint tabular">{fmt(d.short.probability * 100, lang)}%</span>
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
      </Card>
    </div>
  );
}
