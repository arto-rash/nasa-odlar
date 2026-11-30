"use client";

import { useId, useMemo, useState } from "react";
import { HatchDefs, CellLegend } from "@/components/charts/cell-style";
import { ChartTooltip, TipRow } from "@/components/charts/tooltip";
import { useTheme } from "@/components/layout/theme-toggle";
import { cn } from "@/lib/cn";
import { interpolateRgbBasis } from "d3-interpolate";
import { heat, heatScale, isActiveWeek } from "@/lib/colors";
import { fmt, fmtDate } from "@/lib/partners/i18n";
import { monthStarts, SEASON_WEEKS, seasonLabel } from "@/lib/partners/season";
import { usePartner } from "./context";
import { useSize } from "@/lib/use-size";

// Light theme ("Paper & Ember"): pale paper to deep ember, more intense = more fires.
const heatPaper = interpolateRgbBasis(["#f3e8da", "#f4c8a0", "#ee9a62", "#e0652e", "#c23b22", "#8f1d22", "#4a0e18"]);
const cellHeat = (t: number, theme: "dark" | "light") => (theme === "light" ? heatPaper(Math.max(0, Math.min(1, t))) : heat(t, theme));

type Props = {
  seasons: number[];
  matrix: number[][];
  raw: number[][];
  spread: number[][];
  state: number[][];
  /** weeks to outline, as "seasonIndex:week" (the date search) */
  highlight?: Set<string>;
  /** a click on an observed week */
  onCell?: (si: number, w: number) => void;
};

/** Week of the season → its Monday (ISO), for the tooltip. */
function weekDate(season: number, w: number, start: number): string {
  const d = new Date(Date.UTC(season, start - 1, 1 + w * 7));
  const back = (d.getUTCDay() + 6) % 7; // to Monday
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

export function SeasonCalendar({ seasons, matrix, raw, spread, state, highlight, onCell }: Props) {
  const { partner, lang, t } = usePartner();
  const start = partner.seasonStart;
  const [theme] = useTheme();
  const hatch = `hatch-${useId().replace(/:/g, "")}`;
  const [ref, { width }] = useSize<HTMLDivElement>();
  const [mode, setMode] = useState<"corrected" | "raw">("corrected");
  const [hover, setHover] = useState<{ si: number; w: number; x: number; y: number } | null>(null);
  // most recent season on top
  const order = useMemo(() => seasons.map((_, i) => seasons.length - 1 - i), [seasons]);
  const data = mode === "raw" ? raw : matrix;
  const scale = useMemo(() => heatScale(matrix.flat()), [matrix]);
  // the value at the top of the scale (heatScale: square root up to the 98th percentile of
  // active weeks), so the legend can name real numbers
  const scaleTop = useMemo(() => {
    const v = matrix.flat().filter(isActiveWeek).sort((a, b) => a - b);
    return Math.max(1, v.length ? v[Math.min(v.length - 1, Math.floor(v.length * 0.98))] : 1);
  }, [matrix]);
  const left = 64;
  const top = 20;
  const cw = Math.max(5, (width - left - 4) / SEASON_WEEKS);
  const ch = Math.max(9, Math.min(15, cw * 0.85));
  const height = top + seasons.length * ch + 4;
  const empty = theme === "dark" ? "rgb(255 240 225 / 0.035)" : "#f1e9de";

  return (
    <div>
      <div className="mb-3">
        <div className="inline-flex rounded-lg border border-line p-0.5 text-[13px]">
          {(["corrected", "raw"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cn("rounded-md px-3 py-1 transition", mode === m ? "bg-panel-hover text-text" : "text-faint hover:text-text")}
            >
              {m === "corrected" ? t.region.value : t.region.raw}
            </button>
          ))}
        </div>
      </div>
      <div ref={ref} className="relative">
        {width > 0 && (
          <svg width={width} height={height} className="block" onPointerLeave={() => setHover(null)}>
            <defs>
              <HatchDefs id={hatch} />
            </defs>
            {monthStarts(start).map(({ week, month }) => (
              <text key={month} x={left + week * cw} y={12} className="fill-faint text-[11.5px]">
                {t.months[month]}
              </text>
            ))}
            {order.map((si, row) => (
              <g key={seasons[si]}>
                <text x={left - 8} y={top + row * ch + ch / 2} textAnchor="end" dominantBaseline="middle" className="fill-faint text-[10px] tabular-nums">
                  {seasonLabel(seasons[si], start)}
                </text>
                {data[si].map((v, w) => {
                  const observed = state[si][w] === 0;
                  const ahead = state[si][w] === -2;
                  return (
                    <rect
                      key={w}
                      x={left + w * cw + 0.5}
                      y={top + row * ch + 0.5}
                      width={cw - 1}
                      height={ch - 1}
                      rx={1.5}
                      fill={ahead ? "transparent" : !observed ? `url(#${hatch})` : isActiveWeek(v) ? cellHeat(scale(v), theme) : empty}
                      stroke={highlight?.has(`${si}:${w}`) || (hover && hover.si === si && hover.w === w) ? "var(--text)" : "none"}
                      strokeWidth={highlight?.has(`${si}:${w}`) ? 2 : 1}
                      style={{ cursor: onCell && observed ? "pointer" : undefined }}
                      onClick={() => observed && onCell?.(si, w)}
                      onPointerEnter={() => setHover({ si, w, x: left + w * cw + cw / 2, y: top + row * ch + ch / 2 })}
                    />
                  );
                })}
              </g>
            ))}
          </svg>
        )}
        <ChartTooltip show={!!hover} x={hover?.x ?? 0} y={hover?.y ?? 0} width={width}>
          {hover && (
            <>
              <p className="mb-1 font-medium text-text">
                {t.region.season} {seasonLabel(seasons[hover.si], start)} · {fmtDate(weekDate(seasons[hover.si], hover.w, start), lang)}
              </p>
              {state[hover.si][hover.w] !== 0 ? (
                <p className="text-dim">{state[hover.si][hover.w] === -2 ? t.region.notYet : t.region.beforeRecord}</p>
              ) : (
                <>
                  <TipRow label={t.region.value} value={fmt(matrix[hover.si][hover.w], lang, 1)} />
                  {spread[hover.si][hover.w] > 0 && (
                    <TipRow
                      label={t.region.range}
                      value={`± ${fmt(spread[hover.si][hover.w] * matrix[hover.si][hover.w], lang, 1)}`}
                    />
                  )}
                  <TipRow label={t.region.raw} value={fmt(raw[hover.si][hover.w], lang)} />
                </>
              )}
            </>
          )}
        </ChartTooltip>
      </div>
      {/* uncertainty is told in words and in the tooltip's ± range: faded cells read as other colours */}
      {/* legend under the grid, starting where the cells start: the colour scale with its
          numbers right below it, then the hatched key, then the note on the MODIS years */}
      <div className="mt-3 space-y-2" style={{ paddingLeft: left }}>
        <div className="flex flex-wrap items-start gap-x-6 gap-y-2 text-[12px] text-faint">
          <div className="flex items-start gap-2.5" aria-label={t.region.scale}>
            <span className="leading-[10px]">{t.region.scale}</span>
            <div className="w-[160px]">
              <div className="h-2.5 rounded-sm" style={{ background: `linear-gradient(90deg, ${[0.02, 0.2, 0.4, 0.6, 0.8, 1].map((x) => cellHeat(x, theme)).join(",")})` }} />
              <div className="mt-1 flex justify-between text-[11px] leading-none tabular">
                <span>0</span>
                <span>{fmt(scaleTop / 4, lang)}</span>
                <span>≥ {fmt(scaleTop, lang)}</span>
              </div>
            </div>
          </div>
          <div className="leading-[10px]">
            <CellLegend labels={{ noData: t.region.noData, reduced: "" }} reduced={false} />
          </div>
        </div>
        <p className="text-[12.5px] text-faint">{t.region.lessCertain}</p>
      </div>
    </div>
  );
}
