"""What ODLAR would have said about one region if its data had stopped on a given day.

The average ("climatology") uses complete calendar years before the cut-off only; the
7-day models are trained on days whose 7-day window ends by the cut-off, the 13-week
outlook on days whose window ends by it. The weeks after the cut-off are then scored and
put next to the average for those weeks and to what the satellites recorded.

    python -m odlar.validation.partner_hindcast --cutoff 2023-01-31 --units concepcion,arauco,bio-bio \
        --out ../artifacts-backtest/biobio-2023.json
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import pandas as pd

from odlar.config import MODIS_START
from odlar.ingest import ndvi as ndvi_mod
from odlar.model import features as F
from odlar.model import train
from odlar.validation.partner_backtest import NO_FC, fit_short, load
from odlar.validation.partner_experiments import VARIANTS, add_extras, add_neighbours


def _fit(tr: pd.DataFrame, variant: str):
    feats, extreme, *over = VARIANTS[variant]
    old = dict(train.CLF_PARAMS)
    train.CLF_PARAMS.update(over[0] if over else {})
    t = tr.assign(target_event=(tr["target_sum7"] > 3 * tr["threshold7"]).astype(float).where(tr["target_sum7"].notna())) if extreme else tr
    try:
        return fit_short(t, feats)
    finally:
        train.CLF_PARAMS.clear()
        train.CLF_PARAMS.update(old)


def run(batch: str, country: str, cutoff: str, units: list[str], weeks: int, issues: list[str], out: Path,
        masks: list[str] | None = None, variants: list[str] | None = None) -> dict:
    cut = pd.Timestamp(cutoff)
    end = cut + pd.Timedelta(days=7 * weeks + 100)
    regions, elevation, weather, daily, hw = load(batch, end, masks)
    leaves = regions[regions["level"] != "country"]
    ids = leaves.loc[leaves["slug"].isin([f"{country}-provincia-de-{u}" for u in units]), "region_id"].tolist()
    nd = ndvi_mod.climatological_ndvi(leaves, pd.date_range(MODIS_START, end), elevation)
    series = F.daily_series(daily, hw, "harmonized")
    series = series[series["region_id"].isin(leaves["region_id"])]
    panel = F.build_panel(series, weather, regions, list(range(2001, cut.year)), nd, elevation)
    target_ids = set(leaves.loc[leaves["slug"].str.startswith(f"{country}-") & (leaves["slug"] != f"{country}-easter-island"), "region_id"])
    panel = add_neighbours(add_extras(panel, cut, target_ids), regions)

    tr7 = panel[(panel["date"] <= cut - pd.Timedelta(days=F.HORIZON)) & (panel["date"].dt.day_of_year % 2 == 0)]
    m_fc, m_nofc = fit_short(tr7, list(F.FEATURES)), fit_short(tr7, NO_FC)
    sel = panel[panel["region_id"].isin(ids)]

    # 7-day view, issued every Monday from 4 weeks before the cut-off to `weeks` after
    mondays = pd.date_range(cut - pd.Timedelta(days=28), cut + pd.Timedelta(days=7 * weeks), freq="W-MON")
    wk = sel[sel["date"].isin(mondays)].copy()
    wk["p_fc"], wk["p_nofc"] = m_fc.proba(wk), m_nofc.proba(wk)
    wk["p_avg"] = train.climatology_baseline(tr7, wk)
    wk["n_fc"], wk["n_nofc"] = m_fc.expected(wk), m_nofc.expected(wk)
    wk["slug"] = wk["region_id"].map(leaves.set_index("region_id")["slug"])
    for v in variants or []:
        wk[f"p_{v}"] = _fit(tr7, v).proba(wk)
    seven = [
        {"issued": d.date().isoformat(), "after_cutoff": bool(d > cut),
         "observed": round(float(g["target_sum7"].sum()), 1), "average": round(float(g["clim_next7"].sum()), 1),
         "busy_line": round(float(g["threshold7"].sum()), 1),
         "expected_fc": round(float(g["n_fc"].sum()), 1), "expected_nofc": round(float(g["n_nofc"].sum()), 1),
         "p_busy_max_fc": round(float(g["p_fc"].max()), 3), "p_busy_max_nofc": round(float(g["p_nofc"].max()), 3),
         "p_busy_max_avg": round(float(g["p_avg"].max()), 3),
         "by_unit": g[["slug", "target_sum7", "threshold7", "clim_next7", "p_fc", "p_nofc", "p_avg", *[f"p_{v}" for v in variants or []]]].round(3).to_dict(orient="records")}
        for d, g in wk.groupby("date")
    ]

    # 13-week outlook issued on given days (no future weather in its features)
    outlook = []
    for iss in issues:
        t = pd.Timestamp(iss)
        tr = panel[panel["date"] <= t - pd.Timedelta(days=F.OUTLOOK_WEEKS * 7)]
        ol = train.fit_outlook(tr)
        g = sel[sel["date"] == t]
        q = ol.predict(g)
        outlook.append({"issued": iss, "observed": round(float(g["target_sum13w"].sum()), 0),
                        "average": round(float(g["clim_next13w"].sum()), 0),
                        "avg_p10": round(float(g["clim_p10_13w"].sum()), 0), "avg_p90": round(float(g["clim_p90_13w"].sum()), 0),
                        "q10": round(float(q["q10"].sum()), 0), "q50": round(float(q["q50"].sum()), 0), "q90": round(float(q["q90"].sum()), 0)})

    res = {"cutoff": cutoff, "units": units, "seven_day": seven, "outlook_13w": outlook}
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(res, indent=1, default=float))
    return res


def main() -> None:
    a = argparse.ArgumentParser()
    a.add_argument("--batch", default="south_america_2")
    a.add_argument("--country", default="cl")
    a.add_argument("--cutoff", required=True)
    a.add_argument("--units", required=True)
    a.add_argument("--weeks", type=int, default=6)
    a.add_argument("--issues", default="")
    a.add_argument("--out", type=Path, required=True)
    a.add_argument("--mask", default="caletones")
    a.add_argument("--variants", default="")
    args = a.parse_args()
    issues = [s for s in args.issues.split(",") if s] or [args.cutoff]
    res = run(args.batch, args.country, args.cutoff, args.units.split(","), args.weeks, issues, args.out,
              [m for m in args.mask.split(",") if m], [v for v in args.variants.split(",") if v])
    for r in res["seven_day"]:
        print({k: v for k, v in r.items() if k != "by_unit"})
    for r in res["outlook_13w"]:
        print(r)


if __name__ == "__main__":
    main()
