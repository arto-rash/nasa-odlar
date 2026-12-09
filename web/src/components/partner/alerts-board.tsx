"use client";

import { Bell, Check, Mail, RefreshCw, Send, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { addRecipient, addWatch, checkNow, decide, removeRecipient, removeWatch } from "@/app/partner/[partner]/(app)/alerts/actions";
import { cn } from "@/lib/cn";
import type { PartnerAlert, Recipient, Watch } from "@/lib/partners/alerts";
import { fmt, fmtDate } from "@/lib/partners/i18n";
import type { Lang } from "@/lib/partners/types";
import type { RiskLevel } from "@/lib/types";
import { usePartner } from "./context";
import { DangerDays } from "./forecast-table";
import { PeriodMap } from "./period-view";
import { Select } from "./select";
import { Card, RiskBadge } from "./ui";

const LEVELS = ["moderate", "high", "very_high", "extreme"] as const;
const field = "w-full rounded-lg border border-line-strong bg-bg-elev px-3 py-1.5 text-[14px] text-text outline-none transition focus:border-ember-400";
const button = "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[13.5px] font-medium transition disabled:opacity-50";

function when(iso: string | null, lang: Lang): string {
  if (!iso) return "–";
  const d = new Date(iso);
  return d.toLocaleString(lang === "es" ? "es-CL" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" });
}

/** What the system saw: the risk numbers and the next days' danger, or the day's detections on a map. */
function Evidence({ a }: { a: PartnerAlert }) {
  const { lang, t } = usePartner();
  const s = t.alerts;
  const e = a.evidence;
  if (a.kind === "risk") {
    return (
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-[13.5px] text-dim">
          {s.riskLine
            .replace("{level}", t.level[(a.level ?? "low") as RiskLevel].toLowerCase())
            .replace("{p}", fmt((a.probability ?? 0) * 100, lang))
            .replace("{e}", fmt(e.expected7, lang, 1))
            .replace("{n}", fmt(e.normal7, lang, 1))}
        </p>
        {e.days && <DangerDays days={e.days.filter((d) => d.danger != null).map((d) => [d.date, d.danger as number])} />}
      </div>
    );
  }
  return (
    <div className="space-y-2.5">
      <p className="text-[13.5px] text-dim">
        {s.detLine
          .replace("{count}", fmt(e.count, lang))
          .replace("{date}", fmtDate(a.as_of, lang))
          .replace("{m}", fmt(e.modis, lang))
          .replace("{v}", fmt(e.viirs, lang))
          .replace("{min}", fmt(e.minimum, lang))}
      </p>
      {e.points && e.points.length > 0 && (
        <PeriodMap period={{ days: [[a.as_of, e.modis ?? 0, e.viirs ?? 0]], points: e.points, sampled: (e.count ?? 0) > e.points.length, truncated: false }} slugs={[a.region.slug]} />
      )}
    </div>
  );
}

function Proposal({ a, recipients }: { a: PartnerAlert; recipients: Recipient[] }) {
  const { partner, lang, t } = usePartner();
  const s = t.alerts;
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const reachable = recipients.filter((r) => r.linked);
  const act = (d: "approve" | "dismiss") =>
    start(async () => {
      const r = await decide(partner.id, a.id, d, note);
      setError(r.ok ? null : s.error.replace("{msg}", r.error ?? ""));
    });
  return (
    <li className="rounded-xl border border-line bg-panel p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[12px] text-faint">
            {a.kind === "risk" ? s.kindRisk : s.kindDetections} · {s.proposedOn.replace("{at}", when(a.created_at, lang))}
          </p>
          <Link href={`/region/${a.region.slug}`} className="text-[16px] font-semibold hover:text-[var(--accent-text)]">
            {a.region.name.replace(/^Provincia de(l)? /, "")}
          </Link>
        </div>
        {a.level && <RiskBadge level={a.level as RiskLevel} labels={t.level} />}
      </div>
      <div className="mt-3">
        <Evidence a={a} />
      </div>
      <label className="mt-3 block text-[12.5px] text-faint">
        {s.note}
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder={s.notePh} className={cn(field, "mt-1")} />
      </label>
      <p className="mt-2 text-[12.5px] text-faint">{reachable.length ? s.sendsTo.replace("{names}", reachable.map((r) => r.name).join(", ")) : s.noRecipients}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={() => act("approve")} className={cn(button, "bg-ember-500 text-white hover:bg-ember-600")}>
          <Send className="size-4" /> {s.approve}
        </button>
        <button type="button" disabled={pending} onClick={() => act("dismiss")} className={cn(button, "border border-line-strong text-dim hover:text-text")}>
          <X className="size-4" /> {s.dismiss}
        </button>
      </div>
      {error && <p className="mt-2 text-[12.5px] text-risk-extreme">{error}</p>}
    </li>
  );
}

function History({ items }: { items: PartnerAlert[] }) {
  const { lang, t } = usePartner();
  const s = t.alerts;
  if (!items.length) return <p className="text-[13.5px] text-faint">{s.historyNone}</p>;
  return (
    <ul className="divide-y divide-line/60">
      {items.map((a) => (
        <li key={a.id} className="py-3 text-[13.5px]">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span>
              <span className="font-medium">{a.region.name.replace(/^Provincia de(l)? /, "")}</span>
              <span className="ml-2 text-[12px] text-faint">
                {a.kind === "risk" ? s.kindRisk : s.kindDetections} · {fmtDate(a.as_of, lang)}
              </span>
            </span>
            <span className={cn("inline-flex items-center gap-1 text-[12.5px]", a.status === "approved" ? "text-[var(--accent-text)]" : "text-faint")}>
              {a.status === "approved" ? <Check className="size-3.5" /> : <X className="size-3.5" />}
              {(a.status === "approved" ? s.approvedBy : s.dismissedBy).replace("{by}", a.decided_by ?? "–").replace("{at}", when(a.decided_at, lang))}
            </span>
          </div>
          {a.note && <p className="mt-1 text-[12.5px] text-dim">“{a.note}”</p>}
          {a.status === "approved" && (
            <p className="mt-1 text-[12px] text-faint">
              {a.deliveries.length ? a.deliveries.map((d) => `${d.to}: ${s.status[d.status] ?? d.status}`).join(" · ") : s.noDelivery}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

function Watches({ watches }: { watches: Watch[] }) {
  const { partner, lang, t } = usePartner();
  const s = t.alerts;
  const units = partner.groups.flatMap((g) => g.units);
  const [region, setRegion] = useState(units[0]?.slug ?? "");
  const [risk, setRisk] = useState("high");
  const [det, setDet] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const nameOf = (slug: string, fallback: string) => units.find((u) => u.slug === slug)?.name ?? fallback;
  const conds = (w: Watch) =>
    [w.risk_threshold && s.condRisk.replace("{level}", t.level[w.risk_threshold as RiskLevel].toLowerCase()), w.detections_min && s.condDet.replace("{n}", fmt(w.detections_min, lang))]
      .filter(Boolean)
      .join(s.or);
  return (
    <Card title={s.watches} lead={s.watchesLead}>
      <form
        className="grid gap-3 sm:grid-cols-2 sm:items-end lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await addWatch(partner.id, region, risk, det);
            setError(r.ok ? null : s.error.replace("{msg}", r.error ?? ""));
            if (r.ok) setDet("");
          });
        }}
      >
        <label className="block text-[12.5px] text-faint">
          {s.area}
          <Select value={region} onChange={(e) => setRegion(e.target.value)} wrapperClassName="mt-1 w-full">
            {partner.groups.map((g) => (
              <optgroup key={g.id} label={g.code ? `${g.code} · ${g.short ?? g.name}` : g.name}>
                {g.units.map((u) => (
                  <option key={u.slug} value={u.slug}>
                    {u.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        </label>
        <label className="block text-[12.5px] text-faint">
          {s.riskAt}
          <Select value={risk} onChange={(e) => setRisk(e.target.value)} wrapperClassName="mt-1 w-full">
            <option value="">{s.noRisk}</option>
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                {t.level[l]}
              </option>
            ))}
          </Select>
        </label>
        <label className="block text-[12.5px] text-faint">
          {s.detAt}
          <input value={det} onChange={(e) => setDet(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder={s.detPh} className={cn(field, "mt-1")} />
        </label>
        <button type="submit" disabled={pending || (!risk && !det)} className={cn(button, "bg-text text-bg hover:opacity-90")}>
          {s.add}
        </button>
      </form>
      {error && <p className="mt-2 text-[12.5px] text-risk-extreme">{error}</p>}
      {watches.length ? (
        <ul className="mt-4 divide-y divide-line/60">
          {watches.map((w) => (
            <li key={w.id} className="flex items-center justify-between gap-3 py-2.5 text-[13.5px]">
              <span className="min-w-0">
                <Link href={`/region/${w.region.slug}`} className="font-medium hover:text-[var(--accent-text)]">
                  {nameOf(w.region.slug, w.region.name)}
                </Link>
                <span className="block text-[12px] text-faint">{conds(w)}</span>
              </span>
              <button
                type="button"
                aria-label={s.remove}
                title={s.remove}
                onClick={() => start(async () => void (await removeWatch(partner.id, w.id)))}
                className="grid size-8 shrink-0 place-items-center rounded-md text-faint hover:bg-panel-hover hover:text-text"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-[13.5px] text-faint">{s.watchNone}</p>
      )}
    </Card>
  );
}

function Recipients({ recipients, telegram }: { recipients: Recipient[]; telegram: boolean }) {
  const { partner, lang, t } = usePartner();
  const s = t.alerts;
  const [name, setName] = useState("");
  const [channel, setChannel] = useState<"email" | "telegram">("email");
  const [email, setEmail] = useState("");
  const [locale, setLocale] = useState<string>(lang);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Card title={s.recipients} lead={s.recipientsLead}>
      <form
        className="grid gap-3 sm:grid-cols-2 sm:items-end xl:grid-cols-[minmax(0,1.3fr)_8.5rem_minmax(0,1.3fr)_8.5rem_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await addRecipient(partner.id, name, channel, email, locale);
            setError(r.ok ? null : s.error.replace("{msg}", r.error ?? ""));
            setLink(r.ok ? (r.telegramLink ?? null) : null);
            if (r.ok) {
              setName("");
              setEmail("");
            }
          });
        }}
      >
        <label className="block text-[12.5px] text-faint">
          {s.name}
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} placeholder={s.namePh} className={cn(field, "mt-1")} />
        </label>
        <label className="block text-[12.5px] text-faint">
          {s.channel}
          <Select value={channel} onChange={(e) => setChannel(e.target.value as "email" | "telegram")} wrapperClassName="mt-1 w-full">
            <option value="email">{s.email}</option>
            <option value="telegram" disabled={!telegram}>
              {s.telegram}
            </option>
          </Select>
        </label>
        <label className={cn("block text-[12.5px] text-faint", channel !== "email" && "invisible")}>
          {s.email}
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required={channel === "email"} className={cn(field, "mt-1")} />
        </label>
        <label className="block text-[12.5px] text-faint">
          {s.language}
          <Select value={locale} onChange={(e) => setLocale(e.target.value)} wrapperClassName="mt-1 w-full">
            <option value="es">Español</option>
            <option value="en">English</option>
          </Select>
        </label>
        <button type="submit" disabled={pending || !name.trim()} className={cn(button, "bg-text text-bg hover:opacity-90")}>
          {s.add}
        </button>
      </form>
      {!telegram && <p className="mt-2 text-[12px] text-faint">{s.telegramOff}</p>}
      {error && <p className="mt-2 text-[12.5px] text-risk-extreme">{error}</p>}
      {link && (
        <p className="mt-3 rounded-lg border border-line bg-bg-sunken/40 p-3 text-[13px] text-dim">
          {s.telegramHint}{" "}
          <a href={link} target="_blank" rel="noopener" className="break-all text-[var(--accent-text)] hover:underline">
            {link}
          </a>
        </p>
      )}
      {recipients.length ? (
        <ul className="mt-4 divide-y divide-line/60">
          {recipients.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-[13.5px]">
              <span className="flex min-w-0 items-center gap-2.5">
                {r.channel === "email" ? <Mail className="size-4 shrink-0 text-faint" /> : <Send className="size-4 shrink-0 text-faint" />}
                <span className="min-w-0">
                  <span className="block truncate font-medium">{r.name}</span>
                  <span className="block truncate text-[12px] text-faint">
                    {r.channel === "email" ? r.email : r.linked ? s.telegram : s.unlinked} · {r.locale.toUpperCase()} · {s.addedBy.replace("{by}", r.created_by)}
                  </span>
                </span>
              </span>
              <button
                type="button"
                aria-label={s.remove}
                title={s.remove}
                onClick={() => start(async () => void (await removeRecipient(partner.id, r.id)))}
                className="grid size-8 shrink-0 place-items-center rounded-md text-faint hover:bg-panel-hover hover:text-text"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-[13.5px] text-faint">{s.recipientNone}</p>
      )}
    </Card>
  );
}

/** The alerts page: what to review now, what was decided, and the settings below. */
export function AlertsBoard({ pending, history, watches, recipients, telegram }: { pending: PartnerAlert[]; history: PartnerAlert[]; watches: Watch[]; recipients: Recipient[]; telegram: boolean }) {
  const { partner, t } = usePartner();
  const s = t.alerts;
  const [checking, start] = useTransition();
  const [checked, setChecked] = useState<string | null>(null);
  return (
    <div className="space-y-6">
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="inline-flex items-center gap-2 text-[17px] font-semibold">
            <Bell className="size-[18px] text-[var(--accent-text)]" /> {s.pending}
            {pending.length > 0 && <span className="rounded-md bg-ember-500/15 px-1.5 text-[13px] tabular text-[var(--accent-text)]">{pending.length}</span>}
          </h2>
          <span className="flex items-center gap-3">
            {checked && <span className="text-[12.5px] text-faint">{checked}</span>}
            <button
              type="button"
              disabled={checking || watches.length === 0}
              onClick={() =>
                start(async () => {
                  const r = await checkNow(partner.id);
                  setChecked(r.ok ? s.checked.replace("{n}", String(r.proposed ?? 0)) : s.error.replace("{msg}", r.error ?? ""));
                })
              }
              className={cn(button, "border border-line-strong text-dim hover:text-text")}
            >
              <RefreshCw className={cn("size-4", checking && "animate-spin")} /> {checking ? s.checking : s.checkNow}
            </button>
          </span>
        </div>
        {pending.length ? (
          <ul className="grid gap-4 lg:grid-cols-2">
            {pending.map((a) => (
              <Proposal key={a.id} a={a} recipients={recipients} />
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-line bg-panel p-4 text-[13.5px] text-faint">{s.pendingNone}</p>
        )}
      </section>

      <Card title={s.history}>
        <History items={history} />
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Watches watches={watches} />
        <Recipients recipients={recipients} telegram={telegram} />
      </div>
    </div>
  );
}
