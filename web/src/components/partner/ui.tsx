import { Info } from "lucide-react";
import { cn } from "@/lib/cn";
import { RISK_COLOR } from "@/lib/colors";
import { type Dict, fmt, fmtPct, type Lang } from "@/lib/partners/i18n";
import type { RiskLevel } from "@/lib/types";

export function Card({ title, lead, children, className, action }: { title?: string; lead?: string; children: React.ReactNode; className?: string; action?: React.ReactNode }) {
  return (
    <section className={cn("rounded-xl border border-line bg-panel p-4 sm:p-5", className)}>
      {(title || action) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h2 className="text-[16px] font-semibold text-text">{title}</h2>}
            {lead && <p className="mt-1 max-w-[70ch] text-[13.5px] text-dim">{lead}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tone, hint }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "up" | "down"; hint?: string }) {
  return (
    <div className="rounded-xl border border-line bg-panel px-4 py-3.5">
      <p className="flex items-center gap-1.5 text-[12.5px] text-faint">
        {label}
        {hint && (
          <span title={hint} className="cursor-help" tabIndex={0} aria-label={hint}>
            <Info className="size-3.5" aria-hidden />
          </span>
        )}
      </p>
      <p className={cn("mt-1 font-display text-[26px] leading-none tabular", tone === "up" ? "text-[var(--accent-text)]" : tone === "down" ? "text-[var(--risk-low)]" : "text-text")}>
        {value}
      </p>
      {sub && <p className="mt-1.5 text-[12.5px] text-dim">{sub}</p>}
    </div>
  );
}

/** +34% in ember when above, in green when below (more detections = worse). */
export function Delta({ current, base, lang }: { current: number; base: number; lang: Lang }) {
  if (base <= 0) return <span className="text-faint">–</span>;
  const pct = (current / base - 1) * 100;
  return <span className={cn("tabular", pct > 15 ? "text-[var(--accent-text)]" : pct < -15 ? "text-[var(--risk-low)]" : "text-dim")}>{fmtPct(pct, lang)}</span>;
}

export function RiskBadge({ level, labels, className }: { level: RiskLevel | null | undefined; labels: Dict["level"]; className?: string }) {
  if (!level) return <span className="text-faint">–</span>;
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-[13px]", className)}>
      <span className="size-2 rounded-full" style={{ background: RISK_COLOR[level] }} />
      {labels[level]}
    </span>
  );
}

/** The partner model's extreme-week alarm (next 7 days over 3× the busy-week line): shown
 *  only when it is on, with its probability. */
export function ExtremeBadge({ on, probability, label, hint, lang, className }: { on?: boolean; probability?: number | null; label: string; hint?: string; lang: Lang; className?: string }) {
  if (!on || probability == null) return null;
  return (
    <span
      title={hint}
      className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[color-mix(in_oklab,var(--risk-extreme)_14%,transparent)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--risk-extreme)]", className)}
    >
      <span className="size-1.5 rounded-full bg-[var(--risk-extreme)]" aria-hidden />
      {label} · {fmt(probability * 100, lang)} %
    </span>
  );
}
