"use client";

import { scaleLinear } from "d3-scale";
import { useState } from "react";
import { ChartTooltip, TipRow } from "@/components/charts/tooltip";
import { fmt } from "@/lib/partners/i18n";
import { monthStarts, SEASON_WEEKS, seasonLabel, seasonShort } from "@/lib/partners/season";
import { usePartner } from "./context";
import { useSize } from "@/lib/use-size";

/** This season's running total against the previous season and the 5-season average. */
export function SeasonCurve({
  current, previous, average, height = 150, compact = false,
}: { current: number[]; previous: number[]; average: number[]; height?: number; compact?: boolean }) {
  const { partner, lang, t } = usePartner();
  const [ref, { width }] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: compact ? 4 : 44, r: 8, t: 8, b: compact ? 4 : 20 };
  const max = Math.max(1, ...[...current, ...previous, ...average].filter(Number.isFinite));
  const x = scaleLinear().domain([0, SEASON_WEEKS - 1]).range([pad.l, Math.max(pad.l + 1, width - pad.r)]);
  const y = scaleLinear().domain([0, max * 1.08]).range([height - pad.b, pad.t]).nice();
  const path = (v: number[]) =>
    v.reduce((d, val, i) => (Number.isFinite(val) ? `${d}${d && Number.isFinite(v[i - 1]) ? "L" : "M"}${x(i).toFixed(1)},${y(val).toFixed(1)}` : d), "");
  const lastIdx = current.reduce((a, v, i) => (Number.isFinite(v) ? i : a), -1);
  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg
          width={width}
          height={height}
          className="block"
          onPointerMove={(e) => {
            const r = (e.currentTarget as SVGElement).getBoundingClientRect();
            const i = Math.round(x.invert(e.clientX - r.left));
            setHover(Math.max(0, Math.min(SEASON_WEEKS - 1, i)));
          }}
          onPointerLeave={() => setHover(null)}
        >
          {!compact &&
            y.ticks(4).map((v) => (
              <g key={v}>
                <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} stroke="var(--line)" />
                <text x={pad.l - 8} y={y(v)} textAnchor="end" dominantBaseline="middle" className="fill-faint text-[11px] tabular-nums">
                  {fmt(v, lang)}
                </text>
              </g>
            ))}
          {!compact &&
            monthStarts(partner.seasonStart).map(({ week, month }, i) =>
              // narrow charts: every other month, so the labels never run together
              (x(SEASON_WEEKS - 1) - x(0)) / 12 < 30 && i % 2 === 1 ? null : (
                <text key={month} x={x(week)} y={height - 5} className="fill-faint text-[11px]">
                  {t.months[month]}
                </text>
              ),
            )}
          <path d={path(average)} fill="none" stroke="var(--text-faint)" strokeWidth={1.5} strokeDasharray="4 3" />
          <path d={path(previous)} fill="none" stroke="var(--viirs)" strokeWidth={1.25} opacity={0.75} />
          <path d={path(current)} fill="none" stroke="var(--harmonized)" strokeWidth={2.25} />
          {lastIdx >= 0 && <circle cx={x(lastIdx)} cy={y(current[lastIdx])} r={3.5} fill="var(--harmonized)" />}
          {hover != null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={height - pad.b} stroke="var(--line-strong)" />}
        </svg>
      )}
      {!compact && (
        <ChartTooltip show={hover != null} x={hover != null ? x(hover) : 0} y={height / 2} width={width}>
          {hover != null && (
            <>
              <p className="mb-1 font-medium text-text">
                {t.region.week} {hover + 1}
              </p>
              <TipRow color="var(--harmonized)" label={t.overview.current} value={fmt(current[hover], lang)} />
              <TipRow color="var(--viirs)" label={t.overview.previous} value={fmt(previous[hover], lang)} />
              <TipRow color="var(--text-faint)" dashed label={t.overview.average} value={fmt(average[hover], lang)} />
            </>
          )}
        </ChartTooltip>
      )}
    </div>
  );
}

export function CurveLegend() {
  const { t } = usePartner();
  const item = (color: string, label: string, dashed = false) => (
    <span className="inline-flex items-center gap-1.5">
      <span
        className="h-0.5 w-4 rounded-full"
        style={dashed ? { backgroundImage: `linear-gradient(90deg, ${color} 50%, transparent 50%)`, backgroundSize: "6px 2px" } : { background: color }}
      />
      {label}
    </span>
  );
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-faint">
      {item("var(--harmonized)", t.overview.current)}
      {item("var(--viirs)", t.overview.previous)}
      {item("var(--text-faint)", t.overview.average, true)}
    </div>
  );
}

export type SeasonBar = { season: number; value: number; lo: number; hi: number; raw: number; partial?: boolean; partnerHa?: number | null; partnerN?: number | null };

/** Season totals with their ranges; CONAF's area burned as dots on its own axis. */
export function SeasonBars({ data, height = 260, showRaw = false }: { data: SeasonBar[]; height?: number; showRaw?: boolean }) {
  const { partner, lang, t } = usePartner();
  const start = partner.seasonStart;
  const [ref, { width }] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const hasConaf = data.some((d) => d.partnerHa != null);
  const pad = { l: 48, r: hasConaf ? 56 : 10, t: 10, b: 26 };
  const n = data.length;
  const bw = Math.max(2, (width - pad.l - pad.r) / Math.max(n, 1));
  const max = Math.max(1, ...data.map((d) => Math.max(d.hi, showRaw ? d.raw : 0)));
  const y = scaleLinear().domain([0, max]).range([height - pad.b, pad.t]).nice();
  const cmax = Math.max(1, ...data.map((d) => d.partnerHa ?? 0));
  const y2 = scaleLinear().domain([0, cmax]).range([height - pad.b, pad.t]).nice();
  const xc = (i: number) => pad.l + i * bw + bw / 2;
  const h = hover != null ? data[hover] : null;
  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg width={width} height={height} className="block" onPointerLeave={() => setHover(null)}>
          {y.ticks(5).map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} stroke="var(--line)" />
              <text x={pad.l - 8} y={y(v)} textAnchor="end" dominantBaseline="middle" className="fill-faint text-[11px] tabular-nums">
                {fmt(v, lang)}
              </text>
            </g>
          ))}
          {hasConaf &&
            y2.ticks(5).map((v) => (
              <text key={v} x={width - pad.r + 8} y={y2(v)} dominantBaseline="middle" className="fill-[var(--viirs)] text-[11px] tabular-nums">
                {fmt(v, lang)}
              </text>
            ))}
          {data.map((d, i) => {
            const label = i % Math.ceil(n / Math.max(1, Math.floor((width - pad.l - pad.r) / 44))) === 0;
            return (
              <g key={d.season} onPointerEnter={() => setHover(i)}>
                <rect x={pad.l + i * bw} y={pad.t} width={bw} height={height - pad.b - pad.t} fill="transparent" />
                <rect
                  x={pad.l + i * bw + bw * 0.18}
                  y={y(d.value)}
                  width={bw * 0.64}
                  height={Math.max(0, y(0) - y(d.value))}
                  rx={2}
                  fill="var(--harmonized)"
                  opacity={d.partial ? 0.45 : hover === i ? 1 : 0.85}
                />
                {d.hi > d.lo && (
                  <line x1={xc(i)} x2={xc(i)} y1={y(d.hi)} y2={y(d.lo)} stroke="var(--text)" strokeWidth={1} opacity={0.55} />
                )}
                {showRaw && <line x1={pad.l + i * bw + bw * 0.12} x2={pad.l + i * bw + bw * 0.88} y1={y(d.raw)} y2={y(d.raw)} stroke="var(--text-faint)" strokeWidth={1.5} strokeDasharray="2 2" />}
                {d.partnerHa != null && <circle cx={xc(i)} cy={y2(d.partnerHa)} r={3.2} fill="var(--viirs)" stroke="var(--bg)" strokeWidth={1} />}
                {label && (
                  <text x={xc(i)} y={height - 8} textAnchor="middle" className="fill-faint text-[10.5px] tabular-nums">
                    {seasonShort(d.season, start)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      <ChartTooltip show={!!h} x={hover != null ? xc(hover) : 0} y={height / 2} width={width}>
        {h && (
          <>
            <p className="mb-1 font-medium text-text">
              {t.region.season} {seasonLabel(h.season, start)}
            </p>
            <TipRow color="var(--harmonized)" label={t.region.value} value={fmt(h.value, lang)} />
            {h.hi > h.lo && <TipRow label={t.region.range} value={`${fmt(h.lo, lang)} – ${fmt(h.hi, lang)}`} />}
            {showRaw && <TipRow color="var(--text-faint)" dashed label={t.region.raw} value={fmt(h.raw, lang)} />}
            {h.partnerHa != null && <TipRow color="var(--viirs)" label={t.region.partnerHa} value={`${fmt(h.partnerHa, lang)} ha`} />}
            {h.partnerN != null && <TipRow label={t.region.partnerN} value={fmt(h.partnerN, lang)} />}
          </>
        )}
      </ChartTooltip>
    </div>
  );
}
