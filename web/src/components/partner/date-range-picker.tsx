"use client";

import * as Popover from "@radix-ui/react-popover";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { fmtDate } from "@/lib/partners/i18n";
import { usePartner } from "./context";

const DAY = 86400_000;
const t0 = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const FULL_MONTHS: Record<string, string[]> = {
  es: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};

/** A date range in the dashboard's own style: one field, a month grid with month and year
 *  menus (the record spans 25 years), click the first day then the last, shortcuts below. */
export function DateRangePicker({
  from, to, min, max, onChange,
}: {
  from: string;
  to: string;
  min: string;
  max: string;
  onChange: (from: string, to: string) => void;
}) {
  const { partner, lang, t } = usePartner();
  const s = t.search;
  const months = FULL_MONTHS[lang] ?? FULL_MONTHS.en;
  const [open, setOpen] = useState(false);
  // the month on screen, and the first day while the second is being chosen
  const anchor = to || from || max;
  const [view, setView] = useState({ y: Number(anchor.slice(0, 4)), m: Number(anchor.slice(5, 7)) - 1 });
  const [first, setFirst] = useState<string | null>(null);
  const [hoverDay, setHoverDay] = useState<string | null>(null);

  const minY = Number(min.slice(0, 4));
  const maxY = Number(max.slice(0, 4));
  const go = (dy: number, dm: number) =>
    setView(({ y, m }) => {
      const n = y * 12 + m + dm + dy * 12;
      const ny = Math.floor(n / 12);
      if (ny < minY || ny > maxY) return { y, m };
      return { y: ny, m: n - ny * 12 };
    });

  // 6 weeks from the Monday on or before the 1st
  const firstOfMonth = Date.UTC(view.y, view.m, 1);
  const lead = (new Date(firstOfMonth).getUTCDay() + 6) % 7;
  const days = Array.from({ length: 42 }, (_, i) => iso(firstOfMonth + (i - lead) * DAY));

  // the range shown: the one chosen, or the one being chosen (first day to the day under the pointer)
  const lo = first ? [first, hoverDay ?? first].sort()[0] : from;
  const hi = first ? [first, hoverDay ?? first].sort()[1] : to;

  const pick = (day: string) => {
    if (!first) {
      setFirst(day);
      return;
    }
    const [a, b] = [first, day].sort();
    setFirst(null);
    onChange(a, b);
    setOpen(false);
  };

  const shortcut = (a: string, b: string) => {
    setFirst(null);
    onChange(a, b);
    setView({ y: Number(b.slice(0, 4)), m: Number(b.slice(5, 7)) - 1 });
    setOpen(false);
  };
  const maxT = t0(max);
  const seasonStartYear = Number(max.slice(5, 7)) >= partner.seasonStart ? maxY : maxY - 1;
  const seasonStart = `${seasonStartYear}-${String(partner.seasonStart).padStart(2, "0")}-01`;

  const select = "rounded-md border border-line bg-bg-elev px-2 py-1 text-[13px] text-text outline-none focus:border-ember-400";

  return (
    <Popover.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setFirst(null);
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          className="inline-flex min-w-[260px] items-center gap-2.5 rounded-lg border border-line-strong bg-bg-elev px-3 py-2 text-left text-[14px] transition hover:border-ember-400 focus-visible:border-ember-400 focus-visible:outline-none"
        >
          <CalendarDays className="size-4 shrink-0 text-faint" />
          {from && to ? (
            <span className="tabular">
              {fmtDate(from, lang)} – {fmtDate(to, lang)}
            </span>
          ) : (
            <span className="text-faint">{s.pick}</span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className="z-50 w-[300px] rounded-xl border border-line-strong bg-panel-solid p-3 text-text shadow-2xl"
        >
          <div className="mb-2 flex items-center gap-1.5">
            <button type="button" onClick={() => go(0, -1)} aria-label={s.prev} className="grid size-7 place-items-center rounded-md text-dim hover:bg-panel-hover hover:text-text">
              <ChevronLeft className="size-4" />
            </button>
            <select value={view.m} onChange={(e) => setView((v) => ({ ...v, m: Number(e.target.value) }))} className={cn(select, "flex-1 capitalize")}>
              {months.map((name, i) => (
                <option key={i} value={i}>
                  {name}
                </option>
              ))}
            </select>
            <select value={view.y} onChange={(e) => setView((v) => ({ ...v, y: Number(e.target.value) }))} className={cn(select, "tabular")}>
              {Array.from({ length: maxY - minY + 1 }, (_, i) => maxY - i).map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => go(0, 1)} aria-label={s.next} className="grid size-7 place-items-center rounded-md text-dim hover:bg-panel-hover hover:text-text">
              <ChevronRight className="size-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 text-center text-[11px] text-faint">
            {s.weekdays.map((d, i) => (
              <span key={i} className="py-1">
                {d}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-y-0.5" onPointerLeave={() => setHoverDay(null)}>
            {days.map((day) => {
              const outside = Number(day.slice(5, 7)) - 1 !== view.m;
              const disabled = day < min || day > max;
              const edge = day === lo || day === hi;
              const inside = lo && hi && day > lo && day < hi;
              return (
                <button
                  key={day}
                  type="button"
                  disabled={disabled}
                  onClick={() => pick(day)}
                  onPointerEnter={() => first && setHoverDay(day)}
                  className={cn(
                    "h-8 text-[13px] tabular transition",
                    edge ? "rounded-md bg-ember-500 font-semibold text-white" : inside ? "bg-ember-500/15 text-text" : "rounded-md hover:bg-panel-hover",
                    outside && !edge && !inside && "text-faint/60",
                    disabled && "pointer-events-none opacity-25",
                  )}
                >
                  {Number(day.slice(8, 10))}
                </button>
              );
            })}
          </div>

          <p className="mt-2 min-h-[16px] text-[11.5px] text-faint">{first ? s.pickEnd : ""}</p>
          <div className="mt-1 flex flex-wrap gap-1.5 border-t border-line pt-2.5 text-[12.5px]">
            <button type="button" onClick={() => shortcut(seasonStart, max)} className="rounded-md border border-line px-2.5 py-1 text-dim hover:text-text">
              {s.thisSeason}
            </button>
            <button type="button" onClick={() => shortcut(iso(maxT - 29 * DAY), max)} className="rounded-md border border-line px-2.5 py-1 text-dim hover:text-text">
              {s.last30}
            </button>
            {(from || to) && (
              <button
                type="button"
                onClick={() => {
                  setFirst(null);
                  onChange("", "");
                  setOpen(false);
                }}
                className="ml-auto rounded-md px-2.5 py-1 text-faint hover:text-text"
              >
                {s.clear}
              </button>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
