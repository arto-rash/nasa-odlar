"use client";

import { Check, ExternalLink, Undo2, X } from "lucide-react";
import { useState, useTransition } from "react";
import { decideExclusion, withdrawExclusion } from "@/app/partner/[partner]/(app)/exclusions/actions";
import { cn } from "@/lib/cn";
import { fmt, fmtDate, type Lang } from "@/lib/partners/i18n";
import type { AppliedExclusion, ExclusionReport } from "@/lib/partners/model";
import { usePartner } from "./context";

const button = "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[13.5px] font-medium transition disabled:opacity-50";
const field = "w-full rounded-lg border border-line-strong bg-bg-elev px-3 py-1.5 text-[14px] text-text outline-none transition focus:border-ember-400";
const day = (iso: string | null, lang: Lang) => (iso ? fmtDate(iso.slice(0, 10), lang) : "–");

type Tab = "pending" | "approved" | "rejected";

/** The partner's false-positive reports: to confirm (by someone other than the reporter),
 *  confirmed (with what each took out of the record), and rejected. */
export function ExclusionsBoard({ reports, applied, me }: { reports: ExclusionReport[]; applied: AppliedExclusion[]; me: string }) {
  const { t } = usePartner();
  const x = t.exclusions;
  const [tab, setTab] = useState<Tab>("pending");
  const removed = new Map(applied.map((a) => [a.id, a.removed]));
  // to confirm: oldest first (ODLAR's proposals come strongest evidence first); decided: newest first
  const shown = reports.filter((r) => r.status === tab).sort((a, b) => (tab === "pending" ? a.id - b.id : b.id - a.id));
  const count = (s: Tab) => reports.filter((r) => r.status === s).length;
  return (
    <div>
      <div role="tablist" className="mb-4 inline-flex rounded-lg border border-line bg-panel p-1">
        {(["pending", "approved", "rejected"] as const).map((s) => (
          <button
            key={s}
            role="tab"
            type="button"
            aria-selected={tab === s}
            onClick={() => setTab(s)}
            className={cn("rounded-md px-3 py-1.5 text-[13.5px] transition", tab === s ? "bg-panel-hover font-medium text-text" : "text-dim hover:text-text")}
          >
            {x[s]} <span className="ml-1 text-faint tabular">{count(s)}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="rounded-xl border border-line bg-panel p-5 text-[14px] text-dim">{x.none}</p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {shown.map((r) => (
            <Report key={r.id} r={r} me={me} removed={removed.get(r.id)} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Report({ r, me, removed }: { r: ExclusionReport; me: string; removed?: number }) {
  const { partner, lang, t } = usePartner();
  const x = t.exclusions;
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const own = r.reported_by.toLowerCase() === me.toLowerCase();
  const unit = r.unit ? partner.groups.flatMap((g) => g.units).find((u) => u.slug === r.unit)?.name : null;
  const run = (f: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const res = await f();
      setError(res.ok ? null : (res.error ?? "error"));
    });
  const e = r.evidence;
  const satellite = `https://www.google.com/maps/@${r.lat},${r.lon},1800m/data=!3m1!1e3`;
  return (
    <li className="rounded-xl border border-line bg-panel p-4 text-[13.5px]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[12px] text-faint">
            {x.reasons[r.reason]} · {r.scope === "all" ? x.scopeAll : x.zoneDay.replace("{date}", day(r.date, lang))} · {fmt(r.radius_km, lang, 1)} km
          </p>
          <p className="text-[16px] font-semibold">{r.label || unit || `${fmt(r.lat, lang, 3)}, ${fmt(r.lon, lang, 3)}`}</p>
          {(r.label && unit) && <p className="text-[12.5px] text-faint">{unit}</p>}
        </div>
        {r.source === "odlar" && <span className="rounded-full bg-panel-hover px-2 py-0.5 text-[11.5px] text-dim">{x.byOdlar}</span>}
      </div>
      {r.comment && <p className="mt-2 text-dim">{r.comment}</p>}
      {e?.months_active != null && (
        <p className="mt-2 text-[12.5px] text-dim">
          {x.evidence
            .replace("{months}", String(e.months_active))
            .replace("{total}", String(e.months_in_record ?? "–"))
            .replace("{days}", String(e.days_last_year ?? 0))
            .replace("{n}", fmt(e.detections, lang))
            .replace("{first}", day(e.first ?? null, lang))
            .replace("{last}", day(e.last ?? null, lang))}
        </p>
      )}
      {r.status === "approved" && removed != null && <p className="mt-2 text-[12.5px] font-medium text-text">{x.removed.replace("{n}", fmt(removed, lang))}</p>}
      <p className="mt-2 text-[12px] text-faint">
        {x.reportedBy.replace("{who}", r.reported_by).replace("{date}", day(r.created_at, lang))}
        {r.decided_by && (
          <>
            {" · "}
            {x.decidedBy
              .replace("{status}", r.status === "approved" ? x.approved : x.rejected)
              .replace("{who}", r.decided_by)
              .replace("{date}", day(r.decided_at, lang))}
          </>
        )}
        {" · "}
        <a href={satellite} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline decoration-line-strong underline-offset-4 hover:text-text">
          {x.onMap} <ExternalLink className="size-3" />
        </a>
      </p>
      {r.note && <p className="mt-1.5 text-[12.5px] text-dim">“{r.note}”</p>}

      {r.status === "pending" &&
        (own ? (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <p className="text-[12.5px] text-faint">{x.own}</p>
            <button type="button" disabled={pending} onClick={() => run(() => withdrawExclusion(partner.id, r.id))} className={cn(button, "border border-line-strong text-dim hover:text-text")}>
              <Undo2 className="size-4" /> {x.withdraw}
            </button>
          </div>
        ) : (
          <>
            <input value={note} onChange={(ev) => setNote(ev.target.value)} maxLength={1000} placeholder={x.notePh} className={cn(field, "mt-3")} />
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button type="button" disabled={pending} onClick={() => run(() => decideExclusion(partner.id, r.id, "approve", note))} className={cn(button, "bg-ember-500 text-white hover:bg-ember-600")}>
                <Check className="size-4" /> {x.confirm}
              </button>
              <button type="button" disabled={pending} onClick={() => run(() => decideExclusion(partner.id, r.id, "reject", note))} className={cn(button, "border border-line-strong text-dim hover:text-text")}>
                <X className="size-4" /> {x.reject}
              </button>
            </div>
          </>
        ))}
      {error && <p className="mt-2 text-[12.5px] text-risk-extreme">{error}</p>}
    </li>
  );
}
