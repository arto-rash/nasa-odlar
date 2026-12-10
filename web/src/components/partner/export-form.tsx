"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { groupName } from "@/lib/partners/registry";
import { usePartner } from "./context";
import { Select } from "./select";

const iso = (d: Date) => d.toISOString().slice(0, 10);

export function ExportForm({ initialArea, dataEnd, hasStats }: { initialArea: string; dataEnd: string; hasStats: boolean }) {
  const { partner, t: dict } = usePartner();
  const t = dict.export;
  const [area, setArea] = useState(initialArea);
  const [kind, setKind] = useState<"weekly" | "season" | "hotspots">("season");
  const [format, setFormat] = useState<"csv-es" | "csv" | "geojson" | "shp" | "kml">("csv-es");
  const end = new Date(`${dataEnd}T00:00:00Z`);
  const [to, setTo] = useState(iso(end));
  const [from, setFrom] = useState(iso(new Date(end.getTime() - 30 * 86400_000)));
  const gis = (f: string) => f === "geojson" || f === "shp" || f === "kml";
  const fmt = kind !== "hotspots" && gis(format) ? "csv-es" : format;
  const days = (Date.parse(to) - Date.parse(from)) / 86400_000;
  const badRange = kind === "hotspots" && (!(days >= 0) || days > 92);
  const href = `/export?area=${area}&kind=${kind}&format=${fmt}${kind === "hotspots" ? `&from=${from}&to=${to}` : ""}`;

  const field = "mt-1.5 w-full rounded-xl border border-line-strong bg-bg-elev px-3 py-2 text-[14.5px] outline-none focus:border-ember-400";
  const choice = (active: boolean) =>
    cn("flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-[14px] transition", active ? "border-ember-500 bg-ember-500/[0.07] text-text" : "border-line text-dim hover:border-line-strong");

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-5">
        <label className="block text-[13.5px] text-dim">
          {t.area}
          <Select value={area} onChange={(e) => setArea(e.target.value)} wrapperClassName="mt-1.5 w-full" className="rounded-xl py-2 text-[14.5px]">
            <option value="all">{t.all}</option>
            {partner.groups.map((r) => (
              <optgroup key={r.id} label={r.code ? `${r.code} · ${groupName(r)}` : groupName(r)}>
                <option value={r.id}>
                  {r.code ? `${r.code} · ` : ""}{groupName(r)} ({r.units.length})
                </option>
                {r.units.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {"   "}
                    {p.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        </label>

        <fieldset>
          <legend className="text-[13.5px] text-dim">{t.kind}</legend>
          <div className="mt-1.5 grid gap-2">
            {(["season", "weekly", "hotspots"] as const).map((k) => (
              <label key={k} className={choice(kind === k)}>
                <input type="radio" name="kind" className="mt-1 accent-[var(--ember-500)]" checked={kind === k} onChange={() => setKind(k)} />
                <span>
                  {t[k]}
                  <span className="mt-0.5 block text-[12px] text-faint">{k === "season" ? t.colsSeason + (hasStats ? t.colsSeasonStats : "") : k === "weekly" ? t.colsWeekly : t.colsHotspots}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="space-y-5">
        <fieldset>
          <legend className="text-[13.5px] text-dim">{t.format}</legend>
          <div className="mt-1.5 grid gap-2">
            {(["csv-es", "csv", "shp", "kml", "geojson"] as const).map((f) => {
              const disabled = gis(f) && kind !== "hotspots";
              return (
                <label key={f} className={cn(choice(fmt === f), disabled && "pointer-events-none opacity-40")}>
                  <input type="radio" name="format" className="mt-1 accent-[var(--ember-500)]" disabled={disabled} checked={fmt === f} onChange={() => setFormat(f)} />
                  <span>{t[f === "csv-es" ? "csvEs" : f]}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {kind === "hotspots" && (
          <div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-[13.5px] text-dim">
                {t.from}
                <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className={field} />
              </label>
              <label className="block text-[13.5px] text-dim">
                {t.to}
                <input type="date" value={to} min={from} max={iso(end)} onChange={(e) => setTo(e.target.value)} className={field} />
              </label>
            </div>
            <p className={cn("mt-2 text-[12.5px]", badRange ? "text-risk-extreme" : "text-faint")}>{t.hotspotsLimit}</p>
          </div>
        )}

        <a
          href={badRange ? undefined : href}
          aria-disabled={badRange}
          className={cn(
            "inline-flex w-full items-center justify-center gap-2 rounded-xl bg-ember-500 px-4 py-3 text-[15px] font-medium text-white transition hover:bg-ember-400",
            badRange && "pointer-events-none opacity-50",
          )}
        >
          <Download className="size-4" /> {t.download}
        </a>
      </div>
    </div>
  );
}
