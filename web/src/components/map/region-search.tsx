"use client";

import type { FeatureCollection, Position } from "geojson";
import { Search, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { useMap } from "./base-map";

export type SearchItem = { name: string; sub?: string; slugs: string[] };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function bboxOf(fc: FeatureCollection, slugs: Set<string>): [[number, number], [number, number]] | null {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const visit = (c: unknown): void => {
    if (typeof (c as Position)[0] === "number") {
      const [x, y] = c as Position;
      w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y);
    } else (c as unknown[]).forEach(visit);
  };
  for (const f of fc.features) {
    if (!slugs.has(String(f.properties?.slug)) || !f.geometry || !("coordinates" in f.geometry)) continue;
    visit(f.geometry.coordinates);
  }
  return Number.isFinite(w) ? [[w, s], [e, n]] : null;
}

/** A search box over a partner's map: type a region or province, pick it, and the map
 *  fits to it (a single province is also selected). Only partner maps render it. */
export function RegionSearch({ items, regions, placeholder, none, onSelect, className }: {
  items: SearchItem[];
  regions: FeatureCollection | null | undefined;
  placeholder: string;
  none: string;
  onSelect: (slug: string | null) => void;
  className?: string;
}) {
  const map = useMap();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const hits = useMemo(() => {
    const nq = norm(q.trim());
    if (!nq) return [];
    return items
      .filter((i) => norm(`${i.name} ${i.sub ?? ""}`).includes(nq))
      .sort((a, b) => Number(!norm(a.name).startsWith(nq)) - Number(!norm(b.name).startsWith(nq)))
      .slice(0, 8);
  }, [items, q]);

  const pick = (i: SearchItem) => {
    setQ(i.name);
    setOpen(false);
    input.current?.blur();
    const box = regions ? bboxOf(regions, new Set(i.slugs)) : null;
    if (map && box) map.fitBounds(box, { padding: { top: 80, bottom: 160, left: 380, right: 80 }, duration: 1200, maxZoom: 9 });
    onSelect(i.slugs.length === 1 ? i.slugs[0] : null);
  };

  return (
    <div className={cn("absolute z-10 w-[280px]", className)}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-faint" />
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            // keep the map's own shortcuts (space, arrows) from firing while typing
            e.stopPropagation();
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, hits.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            if (e.key === "Enter" && hits[active]) pick(hits[active]);
            if (e.key === "Escape") { setOpen(false); input.current?.blur(); }
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className="w-full rounded-xl border border-line bg-panel/95 py-2 pl-9 pr-8 text-[13.5px] shadow-sm outline-none backdrop-blur placeholder:text-faint focus:border-ember-400"
        />
        {q && (
          <button
            type="button"
            aria-label="×"
            onClick={() => {
              setQ("");
              onSelect(null);
              input.current?.focus();
            }}
            className="absolute right-2 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded text-faint hover:text-text"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
      {open && q.trim() && (
        <ul className="mt-1.5 overflow-hidden rounded-xl border border-line bg-panel/95 py-1 text-[13.5px] shadow-lg backdrop-blur">
          {hits.length === 0 && <li className="px-3 py-2 text-faint">{none}</li>}
          {hits.map((i, k) => (
            <li key={i.slugs.join(",") + i.name}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(i)}
                onMouseEnter={() => setActive(k)}
                className={cn("flex w-full items-baseline justify-between gap-3 px-3 py-1.5 text-left", k === active && "bg-panel-hover")}
              >
                <span className="truncate">{i.name}</span>
                {i.sub && <span className="shrink-0 text-[12px] text-faint">{i.sub}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
