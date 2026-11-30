"use client";

import { FileUp, Loader2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { fmt, fmtDate } from "@/lib/partners/i18n";
import { guessColumns, readFile, toFires, utmZones, type Fire, type Mapping, type Table } from "@/lib/partners/tabular";
import { usePartner } from "./context";

type Result = { status: "detected" | "missed" | "before" | "unchecked"; n?: number };
const SIZES: [number, number, string][] = [
  [0, 1, "< 1 ha"],
  [1, 10, "1–10 ha"],
  [10, 100, "10–100 ha"],
  [100, 1000, "100–1.000 ha"],
  [1000, Infinity, "≥ 1.000 ha"],
];

export function UploadCompare() {
  const { partner, lang, t: dict } = usePartner();
  const t = dict.data;
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [file, setFile] = useState<string | null>(null);
  const [table, setTable] = useState<Table | null>(null);
  const [map, setMap] = useState<Mapping>({});
  const zones = useMemo(() => utmZones(partner.bounds), [partner.bounds]);
  const [zone, setZone] = useState(zones[zones.length - 1]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState<{ fires: Fire[]; results: Result[] } | null>(null);

  const fires = useMemo(() => (table ? toFires(table, map, zone, partner.bounds) : []), [table, map, zone, partner.bounds]);

  async function load(f: File) {
    setError(null);
    setChecked(null);
    setFile(f.name);
    try {
      const tb = await readFile(f);
      if (!tb.header.length) throw new Error("empty");
      setTable(tb);
      setMap(guessColumns(tb.header));
    } catch {
      setTable(null);
      setError(t.uploadError);
    }
  }

  async function check() {
    const top = [...fires].sort((a, b) => (b.ha ?? 0) - (a.ha ?? 0)).slice(0, 300);
    setBusy(true);
    try {
      const res = await fetch("/match", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fires: top.map(({ date, lat, lon }) => ({ date, lat, lon })) }) });
      if (!res.ok) throw new Error(String(res.status));
      const d = (await res.json()) as { results: Result[] };
      setChecked({ fires: top, results: d.results });
    } catch {
      setError(t.uploadError);
    } finally {
      setBusy(false);
    }
  }

  const cols: (keyof Mapping)[] = ["date", "lat", "lon", "east", "north", "zone", "ha", "name"];
  const hasUtm = map.east != null && map.north != null && (map.lat == null || map.lon == null);
  const stats = useMemo(() => {
    if (!checked) return null;
    const by = SIZES.map(([lo, hi, label]) => {
      const idx = checked.fires.map((f, i) => i).filter((i) => (checked.fires[i].ha ?? 0) >= lo && (checked.fires[i].ha ?? 0) < hi && ["detected", "missed"].includes(checked.results[i].status));
      const det = idx.filter((i) => checked.results[i].status === "detected").length;
      return { label, n: idx.length, det };
    });
    const count = (s: Result["status"]) => checked.results.filter((r) => r.status === s).length;
    return { by, detected: count("detected"), missed: count("missed"), before: count("before"), unchecked: count("unchecked") };
  }, [checked]);

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void load(f);
        }}
        className={cn("flex w-full flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-10 text-center transition", drag ? "border-ember-400 bg-ember-500/[0.06]" : "border-line-strong hover:border-ember-400")}
      >
        <FileUp className="size-6 text-dim" />
        <span className="text-[14.5px]">{file ?? t.uploadDrop}</span>
        <span className="max-w-[60ch] text-[12.5px] text-faint">{t.uploadFormats}</span>
      </button>
      <input
        ref={input}
        type="file"
        accept=".csv,.txt,.xlsx"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void load(f);
          e.target.value = "";
        }}
      />
      {error && <p className="text-[13.5px] text-risk-extreme">{error}</p>}

      {table && (
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-[13px] text-dim">
              {t.uploadColumns} · {fmt(table.rows.length, lang)} {t.uploadRows} · <b className="text-text">{fmt(fires.length, lang)}</b> {t.uploadFires}
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {cols.map((c) => (
                <label key={c} className="text-[12px] text-faint">
                  {c}
                  <select
                    value={map[c] ?? ""}
                    onChange={(e) => setMap({ ...map, [c]: e.target.value === "" ? undefined : Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-line-strong bg-bg-elev px-2 py-1.5 text-[13px] text-text"
                  >
                    <option value="">–</option>
                    {table.header.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `#${i + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              {hasUtm && map.zone == null && (
                <label className="text-[12px] text-faint">
                  {t.uploadZone}
                  <select value={zone} onChange={(e) => setZone(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-line-strong bg-bg-elev px-2 py-1.5 text-[13px] text-text">
                    {zones.map((z) => (
                      <option key={z} value={z}>
                        {z} {partner.bounds[1][1] < 0 ? "S" : "N"}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </div>
          {fires.length === 0 ? (
            <p className="text-[13.5px] text-dim">{t.uploadNoMatch}</p>
          ) : (
            <div>
              <button
                type="button"
                onClick={check}
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-xl bg-ember-500 px-4 py-2.5 text-[14.5px] font-medium text-white transition hover:bg-ember-400 disabled:opacity-60"
              >
                {busy && <Loader2 className="size-4 animate-spin" />}
                {busy ? t.uploadChecking : t.uploadMatched}
              </button>
              <p className="mt-2 text-[12.5px] text-faint">
                {t.uploadMatchRule} {fires.length > 300 && t.uploadLimit}
              </p>
            </div>
          )}
        </div>
      )}

      {checked && stats && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-line px-3.5 py-3 sm:col-span-1">
              <p className="text-[12px] text-faint">{t.uploadMatched}</p>
              <p className="mt-1 font-display text-[26px] tabular">
                {stats.detected + stats.missed > 0 ? `${fmt((stats.detected / (stats.detected + stats.missed)) * 100, lang)}%` : "–"}
              </p>
              <p className="text-[12.5px] text-dim">
                {fmt(stats.detected, lang)} {t.uploadDetected} · {fmt(stats.missed, lang)} {t.uploadMissed}
              </p>
              {(stats.before > 0 || stats.unchecked > 0) && (
                <p className="mt-1 text-[12px] text-faint">
                  {stats.before > 0 && `${stats.before} ${t.uploadBefore}. `}
                  {stats.unchecked > 0 && `${stats.unchecked} ${t.uploadUnchecked}.`}
                </p>
              )}
            </div>
            <div className="rounded-xl border border-line px-3.5 py-3 sm:col-span-3">
              <p className="mb-2 text-[12px] text-faint">{t.uploadBySize}</p>
              <div className="space-y-1.5">
                {stats.by.filter((b) => b.n > 0).map((b) => (
                  <div key={b.label} className="flex items-center gap-3 text-[13px]">
                    <span className="w-28 shrink-0 text-dim">{b.label}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-sm bg-panel-hover">
                      <div className="h-full rounded-sm bg-[var(--harmonized)]" style={{ width: `${(b.det / b.n) * 100}%` }} />
                    </div>
                    <span className="w-28 shrink-0 text-right tabular text-dim">
                      {fmt((b.det / b.n) * 100, lang)}% <span className="text-faint">({b.det}/{b.n})</span>
                    </span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[12px] text-faint">{t.uploadExplain}</p>
            </div>
          </div>
          <div>
            <p className="mb-2 text-[13px] text-dim">{t.uploadLargest}</p>
            <div className="max-h-[320px] overflow-auto rounded-xl border border-line">
              <table className="w-full text-[13px]">
                <thead className="sticky top-0 bg-panel">
                  <tr className="border-b border-line text-left text-[12px] text-faint">
                    <th className="px-3 py-1.5 font-normal">{t.uploadDate}</th>
                    <th className="px-3 py-1.5 font-normal">{t.uploadName}</th>
                    <th className="px-3 py-1.5 text-right font-normal">{t.uploadSize}</th>
                    <th className="px-3 py-1.5 font-normal">{t.uploadResult}</th>
                  </tr>
                </thead>
                <tbody>
                  {checked.fires.slice(0, 60).map((f, i) => {
                    const r = checked.results[i];
                    return (
                      <tr key={i} className="border-b border-line/60 last:border-0">
                        <td className="px-3 py-1.5 tabular">{fmtDate(f.date, lang)}</td>
                        <td className="max-w-[220px] truncate px-3 py-1.5 text-dim">{f.name ?? `${f.lat.toFixed(3)}, ${f.lon.toFixed(3)}`}</td>
                        <td className="px-3 py-1.5 text-right tabular">{f.ha != null ? `${fmt(f.ha, lang, 1)} ha` : "–"}</td>
                        <td className="px-3 py-1.5">
                          {r.status === "detected" ? (
                            <span className="text-[var(--risk-low)]">✓ {r.n} {dict.units.detections}</span>
                          ) : r.status === "missed" ? (
                            <span className="text-[var(--accent-text)]">✗ {t.uploadMissed}</span>
                          ) : (
                            <span className="text-faint">{r.status === "before" ? t.uploadBefore : t.uploadUnchecked}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
