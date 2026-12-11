"use client";

import { Check, X } from "lucide-react";
import { useState, useTransition } from "react";
import { reportFalsePositive } from "@/app/partner/[partner]/(app)/exclusions/actions";
import type { ExcludedZone, PickedHotspot } from "@/components/explore/scope";
import { cn } from "@/lib/cn";
import { fmt, fmtDate } from "@/lib/partners/i18n";
import type { ExclusionReason } from "@/lib/partners/model";
import { usePartner } from "./context";

const REASONS: ExclusionReason[] = ["industry", "mine", "flare", "volcano", "burn", "other"];
const RADII = [0.5, 1, 1.5, 3];

/** A clicked detection on the partner map, and the form to report it as a false positive:
 *  every date (a fixed source) or that day only. A second person confirms it on the
 *  "False positives" page before anything changes. */
export function ReportCard({ h, unit, unitName, zone, close }: { h: PickedHotspot; unit: string | null; unitName: string | null; zone?: ExcludedZone; close: () => void }) {
  const { partner, lang, t } = usePartner();
  const x = t.exclusions;
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<"all" | "day">("all");
  const [radius, setRadius] = useState(1.5);
  const [reason, setReason] = useState<ExclusionReason>("industry");
  const [comment, setComment] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const sensor = h.sensor === "M" ? "MODIS" : "VIIRS";

  const chip = (on: boolean) =>
    cn("rounded-lg px-2.5 py-1.5 text-[13px] ring-1 transition", on ? "bg-panel-hover font-medium text-text ring-line-strong" : "text-dim ring-line hover:text-text");

  const send = () =>
    start(async () => {
      setError(null);
      const r = await reportFalsePositive(partner.id, {
        lat: h.lat, lon: h.lon, radius_km: radius, scope, date: h.date, reason, comment, unit,
        detection: { date: h.date, sensor: h.sensor, frp: h.frp },
      });
      if (r.ok) setDone(true);
      else setError(r.error ?? "error");
    });

  return (
    <div className="text-[13.5px]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium">{unitName ?? `${fmt(h.lat, lang, 3)}, ${fmt(h.lon, lang, 3)}`}</p>
          <p className="text-[12.5px] text-faint">
            {x.detected.replace("{date}", fmtDate(h.date, lang)).replace("{sensor}", sensor)} · FRP {fmt(h.frp, lang, 1)} MW
          </p>
        </div>
        <button type="button" onClick={close} aria-label={x.cancel} className="-mr-1 -mt-1 rounded-md p-1 text-faint hover:text-text">
          <X className="size-4" />
        </button>
      </div>

      {zone ? (
        <p className="mt-3 text-dim">
          {(zone.scope === "all" ? x.zoneAll : x.zoneDay.replace("{date}", fmtDate(zone.date ?? h.date, lang)))}
          {zone.label ? `: ${zone.label}` : ""}. {x.notCounted}
        </p>
      ) : done ? (
        <p className="mt-3 flex gap-2 text-dim">
          <Check className="mt-0.5 size-4 shrink-0 text-[var(--risk-low)]" /> {x.sent}
        </p>
      ) : !open ? (
        <button type="button" onClick={() => setOpen(true)} className="mt-3 rounded-lg border border-line-strong px-3 py-1.5 text-[13px] font-medium hover:bg-panel-hover">
          {x.report}
        </button>
      ) : (
        <div className="mt-3 space-y-3">
          <p className="text-dim">{x.reportLead}</p>
          <div>
            <p className="mb-1.5 text-[12px] text-faint">{x.scope}</p>
            <div className="grid grid-cols-2 gap-2">
              {(["all", "day"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={scope === s}
                  onClick={() => {
                    setScope(s);
                    setRadius(s === "all" ? 1.5 : 0.5);
                  }}
                  className={cn("rounded-lg p-2.5 text-left ring-1 transition", scope === s ? "bg-panel-hover ring-line-strong" : "ring-line hover:bg-panel-hover/50")}
                >
                  <span className="block text-[13px] font-medium">{s === "all" ? x.scopeAll : x.scopeDay.replace("{date}", fmtDate(h.date, lang))}</span>
                  <span className="mt-0.5 block text-[11.5px] leading-snug text-faint">{s === "all" ? x.scopeAllHint : x.scopeDayHint}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[12px] text-faint">{x.radius}</p>
            <div className="flex flex-wrap gap-1.5">
              {RADII.map((r) => (
                <button key={r} type="button" aria-pressed={radius === r} onClick={() => setRadius(r)} className={chip(radius === r)}>
                  {fmt(r, lang, 1)} km
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[12px] text-faint">{x.reason}</p>
            <div className="flex flex-wrap gap-1.5">
              {REASONS.map((r) => (
                <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)} className={chip(reason === r)}>
                  {x.reasons[r]}
                </button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="mb-1.5 block text-[12px] text-faint">{x.comment}</span>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={2}
              maxLength={2000}
              placeholder={x.commentPh}
              className="w-full resize-none rounded-lg border border-line-strong bg-bg-elev px-3 py-2 text-[13.5px] outline-none focus:border-ember-400"
            />
          </label>
          {error && <p className="text-[12.5px] text-[var(--risk-extreme)]">{error}</p>}
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-1.5 text-[13px] text-dim hover:text-text">
              {x.cancel}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={send}
              className="rounded-lg bg-ember-500 px-3.5 py-1.5 text-[13px] font-medium text-white transition hover:bg-ember-600 disabled:opacity-60"
            >
              {pending ? x.sending : x.send}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
