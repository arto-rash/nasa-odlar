"""Daily: score a partner's units with its own model on its cleaned record.

Runs after the worldwide refresh (deploy/refresh.sh), reading that refresh's detections,
weather and forecast, and writes what the partner dashboard reads:

    artifacts/partners/<id>/store/
        risk.json          every unit's busy-week and extreme-week probability for the next 7 days
        weekly.parquet     the weekly record of the partner's units, exclusions taken out
        exclusions.json    the exclusions applied, with the detections each took out
        history.parquet    each day's scores as issued (out of sample by construction)

    python -m odlar.partners.refresh conaf
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import time
from datetime import UTC, date, datetime
from pathlib import Path

import pandas as pd

from odlar import partners
from odlar.partners import exclusions as X
from odlar.partners import model as M
from odlar.partners.data import Prepared, log, prepare

# From this extreme-week probability a unit shows the extreme-week alarm. On the 14-season
# backtest it raises as many alarms as there were extreme weeks (6 % of unit-weeks); 29 % of
# them were extreme weeks (4.5× chance) and they covered half of the weeks 10× normal.
EXTREME_ALARM = 0.20


def write_store(p: partners.Partner, prep: Prepared, model: M.PartnerModel, t0: float) -> dict:
    slug = prep.regions.set_index("region_id")["slug"]
    now = prep.panel[(prep.panel["date"] == prep.end) & prep.panel["region_id"].isin(prep.unit_ids)]
    scores = model.score(now)
    units = [{"slug": slug[int(r.region_id)], "probability": float(r.probability), "level": r.level,
              "extreme": float(r.extreme), "extreme_alarm": bool(r.extreme >= EXTREME_ALARM),
              "expected7": float(r.expected7), "normal7": round(float(r.clim_next7), 2),
              "busy_line": round(float(r.threshold7), 2), "recent7": round(float(r.lag7), 2)}
             for r in scores.itertuples()]
    excl = X.load(p.exclusions_file)
    removed = prep.removed
    applied = []
    for ex in excl:
        r = removed[removed["exclusion"] == ex.id]
        applied.append({**ex.__dict__, "removed": len(r),
                        "removed_by_year": {str(y): int(n) for y, n in r.groupby(r["acq_date"].dt.year).size().items()},
                        "units": sorted({slug[int(i)] for i in r["region_id"].unique()})})
    risk = {"partner": p.id, "as_of": prep.end.date().isoformat(), "scored_at": datetime.now(UTC).isoformat(timespec="seconds"),
            "model": {k: model.meta.get(k) for k in ("version", "trained_at", "trained_through", "exclusions", "excluded_detections", "validation")},
            "extreme_alarm_at": EXTREME_ALARM, "units": sorted(units, key=lambda u: -u["probability"])}

    out = p.store_dir
    tmp = out.with_name(out.name + ".new")
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir(parents=True)
    (tmp / "risk.json").write_text(json.dumps(risk, indent=1))
    (tmp / "exclusions.json").write_text(json.dumps({"partner": p.id, "exclusions": applied}, indent=1))
    w = prep.weekly.assign(slug=prep.weekly["region_id"].map(slug))
    w[w["region_id"].isin(prep.unit_ids)].drop(columns=["region_id"]).to_parquet(tmp / "weekly.parquet", index=False)
    hist = scores.assign(slug=scores["region_id"].map(slug))[["date", "slug", "probability", "extreme", "expected7"]]
    old = out / "history.parquet"
    if old.exists():
        prev = pd.read_parquet(old)
        hist = pd.concat([prev[prev["date"] != prep.end], hist], ignore_index=True)
    hist.sort_values(["date", "slug"]).to_parquet(tmp / "history.parquet", index=False)
    swap(tmp, out)
    log(f"{p.id}: {len(units)} units scored for {prep.end.date()}, "
        f"{sum(u['extreme_alarm'] for u in units)} extreme-week alarms", t0)
    return risk


def swap(new: Path, current: Path) -> None:
    old = current.with_name(current.name + ".old")
    shutil.rmtree(old, ignore_errors=True)
    if current.exists():
        os.replace(current, old)
    os.replace(new, current)
    shutil.rmtree(old, ignore_errors=True)


def run(partner_id: str, end: date | None = None) -> dict:
    t0 = time.time()
    p = partners.get(partner_id)
    if not (p.model_dir / "meta.json").exists():
        raise SystemExit(f"{partner_id}: no model yet (python -m odlar.partners.build {partner_id})")
    model = M.load(p.model_dir)
    prep = prepare(p, end, t0=t0)
    return write_store(p, prep, model, t0)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("partner", nargs="*", help="default: every partner with a model")
    ap.add_argument("--end", type=date.fromisoformat, default=None)
    a = ap.parse_args()
    names = a.partner or [k for k, p in partners.PARTNERS.items() if (p.model_dir / "meta.json").exists()]
    failed = []
    for name in names:
        try:
            run(name, a.end)
        except Exception as exc:  # noqa: BLE001 (one partner failing must not stop the others)
            print(f"   {name} failed: {exc!r}", flush=True)
            failed.append(name)
    if failed:
        raise SystemExit(f"partner refresh failed for {failed}")


if __name__ == "__main__":
    main()
