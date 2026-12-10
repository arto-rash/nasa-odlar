"use client";

import type { FeatureCollection, Position } from "geojson";
import { MapPin, Search, X } from "lucide-react";
import type { Map as MlMap } from "maplibre-gl";
import { useMemo, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { useMap } from "./base-map";

/** A region (its units' slugs, and its id when it has a panel of its own), a unit (one
 *  slug) or a place (a town: its point and the unit it lies in). */
export type SearchItem = { name: string; sub?: string; slugs: string[]; group?: string; point?: [number, number] };

type Box = [[number, number], [number, number]];
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** The box of the units' land, without far-off islands: polygons are taken largest first
 *  and one joins only if it lies within ~3° of the box so far. Valparaíso's provinces
 *  include Juan Fernández and Easter Island, which otherwise stretch the box across the Pacific. */
function bboxOf(fc: FeatureCollection, slugs: Set<string>): Box | null {
  const parts: { w: number; s: number; e: number; n: number; a: number }[] = [];
  const ring = (r: Position[]) => {
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (const [x, y] of r) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
    parts.push({ w, s, e, n, a: (e - w) * (n - s) });
  };
  for (const f of fc.features) {
    const g = f.geometry;
    if (!slugs.has(String(f.properties?.slug)) || !g) continue;
    if (g.type === "Polygon") ring(g.coordinates[0]);
    else if (g.type === "MultiPolygon") g.coordinates.forEach((p) => ring(p[0]));
  }
  if (!parts.length) return null;
  parts.sort((a, b) => b.a - a.a);
  const box = { ...parts[0] };
  for (const p of parts.slice(1)) {
    const cx = (p.w + p.e) / 2, cy = (p.s + p.n) / 2;
    const dx = Math.max(box.w - cx, 0, cx - box.e), dy = Math.max(box.s - cy, 0, cy - box.n);
    if (Math.hypot(dx, dy) > 3) continue;
    box.w = Math.min(box.w, p.w); box.e = Math.max(box.e, p.e); box.s = Math.min(box.s, p.s); box.n = Math.max(box.n, p.n);
  }
  return [[box.w, box.s], [box.e, box.n]];
}

/** Room for the search and layers panel on the left and the region panel that opens on
 *  the right; on a phone both are folded over the map, so only a small margin. */
function paddingFor(map: MlMap) {
  const w = map.getContainer().clientWidth;
  if (w < 640) return { top: 80, bottom: 120, left: 24, right: 24 };
  const side = w - 340 - 410 >= 320 ? { left: 340, right: 410 } : { left: 60, right: 60 };
  return { top: 60, bottom: 130, ...side };
}

/** A search box over a partner's map: type a region, province or town, pick it, and the map
 *  zooms to it and opens its panel. Only partner maps render it. */
export function RegionSearch({ items, regions, placeholder, none, onSelect, onGroup, className }: {
  items: SearchItem[];
  regions: FeatureCollection | null | undefined;
  placeholder: string;
  none: string;
  onSelect: (slug: string | null) => void;
  /** a region was picked: open its panel */
  onGroup?: (id: string) => void;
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
    // names that start with the query first; otherwise regions, provinces, then towns by size
    return items
      .filter((i) => norm(`${i.name} ${i.sub ?? ""}`).includes(nq))
      .sort((a, b) => Number(!norm(a.name).startsWith(nq)) - Number(!norm(b.name).startsWith(nq)))
      .slice(0, 8);
  }, [items, q]);

  const pick = (i: SearchItem) => {
    setQ(i.name);
    setOpen(false);
    input.current?.blur();
    if (map) {
      const [lon, lat] = i.point ?? [NaN, NaN];
      const box: Box | null = i.point ? [[lon - 0.04, lat - 0.04], [lon + 0.04, lat + 0.04]] : regions ? bboxOf(regions, new Set(i.slugs)) : null;
      if (box) map.fitBounds(box, { padding: paddingFor(map), duration: 1200, maxZoom: i.point ? 11 : 9 });
    }
    if (i.group && onGroup) onGroup(i.group);
    else onSelect(i.slugs.length === 1 ? i.slugs[0] : null);
  };

  return (
    <div className={cn("absolute z-10", className)}>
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
          className="w-full glass rounded-lg border border-line py-2 pl-9 pr-8 text-[13.5px] shadow-sm outline-none backdrop-blur placeholder:text-faint focus:border-ember-400"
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
        <ul className="mt-1.5 overflow-hidden rounded-xl border border-line bg-panel py-1 text-[13.5px] shadow-lg">
          {hits.length === 0 && <li className="px-3 py-2 text-faint">{none}</li>}
          {hits.map((i, k) => (
            <li key={i.slugs.join(",") + i.name + (i.point?.join(",") ?? "")}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(i)}
                onMouseEnter={() => setActive(k)}
                className={cn("flex w-full items-baseline justify-between gap-3 px-3 py-1.5 text-left", k === active && "bg-panel-hover")}
              >
                <span className="flex min-w-0 items-baseline gap-1.5">
                  {i.point && <MapPin className="size-3 shrink-0 translate-y-[1px] text-faint" />}
                  <span className="truncate">{i.name}</span>
                </span>
                {i.sub && <span className="shrink-0 text-[12px] text-faint">{i.sub}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
