"use client";

import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export type ComboOption = {
  value: string;
  label: string;
  /** smaller text on the right, also searched (a code, the parent region) */
  hint?: string;
  /** shown under its heading when the list is not filtered */
  group?: string;
  /** a child of the option before it (a province under its region) */
  indent?: boolean;
};

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** A dropdown with a search field: our replacement for long native selects
 *  (16 regions and their provinces). Type to filter, arrows and Enter to pick. */
export function Combobox({
  value, onChange, options, placeholder, searchPlaceholder, none, className, buttonClassName, ariaLabel, renderValue,
}: {
  value: string | null;
  onChange: (value: string) => void;
  options: ComboOption[];
  placeholder?: React.ReactNode;
  searchPlaceholder: string;
  none: string;
  className?: string;
  buttonClassName?: string;
  ariaLabel?: string;
  renderValue?: (o: ComboOption) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const current = options.find((o) => o.value === value);
  const shown = useMemo(() => {
    const nq = norm(q.trim());
    return nq ? options.filter((o) => norm(`${o.label} ${o.hint ?? ""}`).includes(nq)) : options;
  }, [options, q]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  useEffect(() => {
    list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const show = () => {
    setQ("");
    setOpen(true);
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setTimeout(() => input.current?.focus(), 0);
  };
  const pick = (o: ComboOption) => {
    onChange(o.value);
    setOpen(false);
  };

  return (
    <div ref={root} className={cn("relative", className)}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            show();
          }
        }}
        className={cn(
          "flex w-full items-center gap-2 rounded-lg border border-line-strong bg-bg-elev py-1.5 pl-3 pr-2.5 text-left text-[14px] text-text outline-none transition focus-visible:border-ember-400",
          open && "border-ember-400",
          buttonClassName,
        )}
      >
        <span className={cn("min-w-0 flex-1 truncate", !current && "text-faint")}>{current ? (renderValue ? renderValue(current) : current.label) : placeholder}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-faint transition", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1.5 min-w-[240px] overflow-hidden rounded-xl border border-line-strong bg-panel shadow-xl">
          <div className="relative border-b border-line">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <input
              ref={input}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setActive(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, shown.length - 1)); }
                if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
                if (e.key === "Enter") { e.preventDefault(); if (shown[active]) pick(shown[active]); }
                if (e.key === "Escape") setOpen(false);
              }}
              placeholder={searchPlaceholder}
              aria-controls={id}
              className="w-full bg-transparent py-2.5 pl-9 pr-3 text-[14px] outline-none placeholder:text-faint"
            />
          </div>
          <ul ref={list} id={id} role="listbox" className="max-h-[300px] overflow-y-auto py-1">
            {shown.length === 0 && <li className="px-3 py-2 text-[13.5px] text-faint">{none}</li>}
            {shown.map((o, i) => {
              const heading = !q.trim() && o.group && o.group !== shown[i - 1]?.group ? o.group : null;
              return (
                <li key={o.value} role="presentation">
                  {heading && <p className="px-3 pb-1 pt-2.5 text-[11.5px] font-medium uppercase tracking-wide text-faint">{heading}</p>}
                  <button
                    type="button"
                    role="option"
                    aria-selected={o.value === value}
                    data-i={i}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(o)}
                    className={cn(
                      "flex w-full items-center gap-2 py-1.5 pr-3 text-left text-[13.5px]",
                      o.indent && !q.trim() ? "pl-7" : "pl-3",
                      i === active && "bg-panel-hover",
                      o.value === value ? "text-text" : "text-dim",
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    {o.hint && <span className="shrink-0 text-[12px] text-faint">{o.hint}</span>}
                    <Check className={cn("size-3.5 shrink-0 text-[var(--accent-text)]", o.value !== value && "invisible")} />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
