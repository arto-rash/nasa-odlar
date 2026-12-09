import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, Stat } from "@/components/partner/ui";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/partners/i18n";
import { groupById, groupName } from "@/lib/partners/registry";
import { getT, partnerOf } from "@/lib/partners/server";
import type { Rate } from "@/lib/partners/validation";

export const metadata: Metadata = { title: "Validación" };

const pct = (v: number) => Math.round(v * 100);

/** A labelled bar: the share, filled to scale. */
function Bar({ value, tone = "ember" }: { value: number; tone?: "ember" | "muted" }) {
  return (
    <span className="relative block h-2 w-full overflow-hidden rounded-sm bg-bg-sunken">
      <span className={cn("absolute inset-y-0 left-0 rounded-sm", tone === "ember" ? "bg-ember-500" : "bg-line-strong")} style={{ width: `${Math.max(1, value * 100)}%` }} />
    </span>
  );
}

/** ODLAR's record checked against the partner's own fire records, fire by fire. */
export default async function PartnerValidation({ params }: { params: Promise<{ partner: string }> }) {
  const p = await partnerOf(params);
  const v = p.validation;
  if (!v) notFound();
  const { lang, t } = await getT(p);
  const s = t.validation;
  const big = v.viirs_by_size.find((x) => x.size === ">1000 ha");
  const mid = v.viirs_by_size.find((x) => x.size === "200-1000 ha");
  const SIZES: Record<string, [string, string]> = {
    "10-50 ha": ["10–50 ha", "10–50 ha"],
    "50-200 ha": ["50–200 ha", "50–200 ha"],
    "200-1000 ha": ["200–1.000 ha", "200–1,000 ha"],
    ">1000 ha": ["> 1.000 ha", "> 1,000 ha"],
  };
  const sz = (k: string) => SIZES[k]?.[lang === "es" ? 0 : 1] ?? k;
  const pair = (r: Rate) => (
    <span className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1">
      <Bar value={r.area_weighted_rate} />
      <span className="w-[4.5rem] text-right text-[13px] tabular">
        {pct(r.area_weighted_rate)} % <span className="text-faint">{s.area.toLowerCase()}</span>
      </span>
      <Bar value={r.rate} tone="muted" />
      <span className="w-[4.5rem] text-right text-[13px] tabular text-dim">
        {pct(r.rate)} % <span className="text-faint">{s.fires.toLowerCase()}</span>
      </span>
    </span>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[30px] leading-tight sm:text-[36px]">{t.nav.validation}</h1>
        <p className="mt-2 max-w-[80ch] text-[14.5px] text-dim">{s.lead.replace("{fires}", fmt(v.fires, lang))}</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={s.areaLabel} value={`${pct(v.viirs.area_weighted_rate)} %`} sub={s.withViirs} />
        {big && <Stat label={s.bigLabel} value={`${pct(big.rate)} %`} sub={`${fmt(big.detected, lang)} / ${fmt(big.fires, lang)} · ${s.withViirs}`} />}
        {mid && <Stat label={s.midLabel} value={`${pct(mid.rate)} %`} sub={`${fmt(mid.detected, lang)} / ${fmt(mid.fires, lang)} · ${s.withViirs}`} />}
        <Stat label={s.chanceLabel} value={`${pct(v.viirs.false_match_baseline)} %`} sub={s.chanceSub} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={s.bySize} lead={s.bySizeLead}>
          <div className="space-y-4">
            <p className="text-[12px] text-faint">{s.viirs}</p>
            {v.viirs_by_size.map((r) => (
              <div key={r.size} className="grid grid-cols-[6.5rem_1fr] items-center gap-3">
                <span className="text-[13px]">
                  {sz(r.size)}
                  <span className="block text-[11.5px] text-faint tabular">
                    {fmt(r.detected, lang)} / {fmt(r.fires, lang)}
                  </span>
                </span>
                {pair(r)}
              </div>
            ))}
          </div>
        </Card>

        <Card title={s.focus}>
          <div className="space-y-5">
            {Object.entries(v.focus).map(([id, f]) => {
              const g = groupById(p, id);
              return (
                <div key={id}>
                  <Link href={`/region/${id}`} className="font-medium hover:text-[var(--accent-text)]">
                    {g ? groupName(g) : id}
                  </Link>
                  <div className="mt-2 grid gap-2.5">
                    {[
                      [s.viirs, f.viirs],
                      [s.modis, f.modis],
                    ].map(([label, r]) => (
                      <div key={label as string} className="grid grid-cols-[6.5rem_1fr] items-center gap-3">
                        <span className="text-[12px] text-faint">{label as string}</span>
                        {pair(r as Rate)}
                      </div>
                    ))}
                  </div>
                  {id === "biobio" && <p className="mt-1.5 text-[12px] text-faint">{s.biobioNote}</p>}
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={s.bySeason} lead={s.bySeasonLead}>
          <div className="flex h-32 items-end gap-[3px]">
            {v.by_season.map((r) => (
              <span key={r.season} className="group relative flex h-full flex-1 flex-col justify-end" title={`${r.season - 1}-${r.season} · ${pct(r.area_weighted_rate)} %`}>
                <span className={cn("rounded-t-[2px]", r.season >= 2012 ? "bg-ember-500" : "bg-line-strong")} style={{ height: `${Math.max(2, r.area_weighted_rate * 100)}%` }} />
              </span>
            ))}
          </div>
          {(() => {
            // each label under its own bar
            const n = v.by_season.length;
            const at = (season: number) => `${((v.by_season.findIndex((r) => r.season === season) + 0.5) / n) * 100}%`;
            return (
              <div className="relative mt-1.5 h-4 text-[11px] text-faint tabular">
                {[v.by_season[0]?.season, 2012, v.by_season.at(-1)?.season].map((y) =>
                  y ? (
                    <span key={y} className="absolute -translate-x-1/2" style={{ left: at(y) }}>
                      {y}
                    </span>
                  ) : null,
                )}
              </div>
            );
          })()}
        </Card>

        <Card title={s.byRegion} lead={s.byRegionLead}>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left text-[12px] text-faint">
                <th className="pb-2 font-normal">{s.region}</th>
                <th className="pb-2 text-right font-normal">{s.fires}</th>
                <th className="pb-2 text-right font-normal">{s.area}</th>
              </tr>
            </thead>
            <tbody>
              {[...v.by_region]
                .sort((a, b) => b.area_weighted_rate - a.area_weighted_rate)
                .map((r) => {
                  const g = groupById(p, r.group);
                  return (
                    <tr key={r.group} className="border-t border-line/60">
                      <td className="py-1.5">{g ? groupName(g) : r.name}</td>
                      <td className="py-1.5 text-right tabular text-dim">
                        {pct(r.rate)} % <span className="text-[11.5px] text-faint">({fmt(r.fires, lang)})</span>
                      </td>
                      <td className="py-1.5 text-right tabular">{pct(r.area_weighted_rate)} %</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </Card>
      </div>

      <Card title={s.how}>
        <ul className="space-y-2.5 text-[14px] leading-relaxed text-dim">
          {[
            s.m1.replace("{km}", String(v.method.radius_km)).replace("{d}", String(v.method.window_days[1])),
            s.m2.replace("{base}", String(pct(v.viirs.false_match_baseline))).replace("{rate}", String(pct(v.viirs.rate))),
            s.m3.replace("{upper}", String(pct(v.upper.viirs.area_weighted_rate))),
            s.m4,
            s.m5,
          ].map((x, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="mt-2 size-1.5 shrink-0 rounded-sm bg-ember-400" />
              <span>{x}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[12.5px] text-faint">
          <a href={v.source.doi} target="_blank" rel="noopener" className="hover:underline">
            {v.source.doi}
          </a>
        </p>
      </Card>
    </div>
  );
}
