"""Two candidate improvements to the partner model, tested on the partner backtest
protocol (each season predicted from earlier data only, same number of alerts).

1. **Forecast-like training weather.** The model learns from the observed weather of
   the next 7 days but runs on forecasts. Here the training rows' forecast features are
   rebuilt from the observed days plus real forecast errors: whole 7-day error blocks
   (issued forecast minus what happened, per province, from the Open-Meteo archive,
   partner_forecast_replay) resampled onto each training row.
2. **Drought.** Rain over the last 3, 6 and 12 months and dryness (VPD) over the last
   30 and 90 days, each against the normal for that place and time of year (normals
   from the days before the season only).

Every variant is scored on the same test rows three ways: observed weather (a perfect
forecast), a simulated forecast (observed + a resampled real error block; every season)
and, for Nov-Apr 2024-25 and 2025-26, the forecasts actually issued.

    python -m odlar.validation.partner_improve ../artifacts-backtest/issued --seasons 2012-2025 \
        --out ../artifacts-backtest/improve.json
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd

from odlar.config import MODIS_START
from odlar.ingest import ndvi as ndvi_mod
from odlar.model import features as F
from odlar.model import train
from odlar.partners import forecast_errors as FE
from odlar.partners import model as PM
from odlar.partners.features import _smooth_norm, add_extras, add_neighbours
from odlar.validation.partner_backtest import NO_FC, load
from odlar.validation.partner_experiments import metrics
from odlar.validation.partner_forecast_replay import issued_features

EXTRA_DRY = ["precip_90d_anom", "tmax_30d_anom", "precip_180_ratio", "precip_365_ratio", "vpd_30_anom", "vpd_90_anom"]


def add_drought(p: pd.DataFrame, before: pd.Timestamp) -> pd.DataFrame:
    p = p.sort_values(["region_id", "date"])
    g = p["region_id"]
    roll = lambda col, n, f="sum": col.groupby(g).rolling(n, min_periods=n // 2).agg(f).reset_index(level=0, drop=True)  # noqa: E731
    p["_p180"], p["_p365"] = roll(p["precip"], 180), roll(p["precip"], 365)
    p["_v30"], p["_v90"] = roll(p["vpd"], 30, "mean"), roll(p["vpd"], 90, "mean")
    hist = p[p["date"] < before]
    idx = pd.MultiIndex.from_arrays([p["region_id"], p["date"].dt.day_of_year.clip(upper=365)])
    norm = lambda c: _smooth_norm(hist, c).reindex(idx).to_numpy()  # noqa: E731
    p["precip_180_ratio"] = (p["_p180"] + 10) / (norm("_p180") + 10)
    p["precip_365_ratio"] = (p["_p365"] + 10) / (norm("_p365") + 10)
    p["vpd_30_anom"] = p["_v30"] - norm("_v30")
    p["vpd_90_anom"] = p["_v90"] - norm("_v90")
    return p.drop(columns=["_p180", "_p365", "_v30", "_v90"])


def fit_variant(tr: pd.DataFrame, dry: bool) -> dict:
    out = {}
    for name, (feats, params, extreme) in PM.COMPONENTS.items():
        f = list(feats) + (EXTRA_DRY if dry else [])
        out[name] = train.fit_short(PM.with_target(tr, extreme), features=f, clf_params=params)
    return out


def score(models: dict, X: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
    return (models["base"].proba(X) + models["nb"].proba(X)) / 2, models["ext"].proba(X)


def run(fc_dir: Path, seasons: list[int], out: Path, batch: str = "south_america_2", end: str = "2026-10-30",
        holdout_errors: bool = False) -> None:
    t0 = time.time()
    end_ts = pd.Timestamp(end)
    regions, elevation, weather, daily, hw = load(batch, end_ts, ["caletones"])
    weather = weather.copy()
    weather["date"] = pd.to_datetime(weather["date"])
    leaves = regions[regions["level"] != "country"]
    cl = set(leaves.loc[leaves["slug"].str.startswith("cl-") & (leaves["slug"] != "cl-easter-island"), "region_id"])
    nd = ndvi_mod.climatological_ndvi(leaves, pd.date_range(MODIS_START, end_ts), elevation)
    series = F.daily_series(daily, hw, "harmonized")
    series = series[series["region_id"].isin(leaves["region_id"])]
    errors = FE.make_errors(fc_dir, weather[weather["region_id"].isin(cl)])
    pool = FE.pool(errors)
    fc = pd.concat([pd.read_parquet(f) for f in fc_dir.glob("*.parquet")], ignore_index=True)
    fc = fc[fc["n"] >= 20]
    es = 0.6108 * np.exp(17.27 * fc["tmax"] / (fc["tmax"] + 237.3))
    fc["vpd"] = (es * (1 - fc["rh"].clip(0, 100) / 100)).clip(lower=0)
    fc = fc.set_index(["region_id", "date", "lead"]).sort_index()
    print(f"[{time.time() - t0:6.0f}s] loaded; error pool for {len(pool)} provinces", flush=True)

    rows = []
    for S in seasons:
        start = pd.Timestamp(f"{S}-07-01")
        stop = min(pd.Timestamp(f"{S + 1}-06-30"), end_ts - pd.Timedelta(days=7))
        panel = F.build_panel(series, weather, regions, list(range(2001, S)), nd, elevation)
        panel = add_neighbours(add_extras(panel[panel["date"] <= end_ts].copy(), start, cl), regions)
        panel = add_drought(panel, start)
        t90 = _smooth_norm(panel[panel["date"] < start], "tmax", 0.9)
        tr = panel[(panel["date"] < start - pd.Timedelta(days=F.HORIZON)) & (panel["date"].dt.day_of_year % 2 == 0)
                   & panel["region_id"].isin(cl) & panel["target_event"].notna()]
        test = panel[(panel["date"] >= start) & (panel["date"] <= stop) & panel["region_id"].isin(cl)
                     & (panel["date"].dt.day_of_week == 0) & panel["target_event"].notna()].copy()
        tr_pool = pool
        if holdout_errors:
            # train only on forecast errors from outside the season being scored
            outside = errors[(errors["issue"] < start - pd.Timedelta(days=F.HORIZON)) | (errors["issue"] > stop)]
            tr_pool = FE.pool(outside)
        tr_fl = FE.forecast_like(tr, weather, tr_pool, t90, seed=S)
        sim = FE.forecast_like(test, weather, pool, t90, seed=10_000 + S)
        win = (test["date"].dt.month.isin([11, 12, 1, 2, 3, 4])) & (S in (2024, 2025))
        iss = None
        if win.any():
            rep, ok = issued_features(test[win], fc, t90)
            iss = rep[ok]

        r = test[["region_id", "date", "target_sum7", "target_event", "threshold7"]].copy()
        r["season"] = S
        r["p_avg"] = train.climatology_baseline(tr, test)
        r["issued_ok"] = False
        if iss is not None:
            r.loc[iss.index, "issued_ok"] = True
        for name, rows_tr, dry in (("prod", tr, False), ("noise", tr_fl, False), ("dry", tr, True), ("dry_noise", tr_fl, True)):
            m = fit_variant(rows_tr, dry)
            for cond, X in (("obs", test), ("sim", sim)):
                r[f"p_{name}_{cond}"], r[f"e_{name}_{cond}"] = score(m, X)
            if iss is not None:
                p, e = score(m, iss)
                r[f"p_{name}_iss"], r[f"e_{name}_iss"] = np.nan, np.nan
                r.loc[iss.index, f"p_{name}_iss"], r.loc[iss.index, f"e_{name}_iss"] = p, e
        for name, feats in (("nofc", NO_FC), ("nofc_dry", NO_FC + EXTRA_DRY)):
            r[f"p_{name}"] = train.fit_short(tr, features=feats).proba(test)
        rows.append(r)
        print(f"[{time.time() - t0:6.0f}s] season {S} done ({len(r)} rows)", flush=True)
        R = pd.concat(rows, ignore_index=True)
        R.to_parquet(out.with_suffix(".parquet"))
    summarize(out)


def summarize(out: Path) -> dict:
    R = pd.read_parquet(out.with_suffix(".parquet"))
    cols = [c for c in R.columns if c.startswith(("p_", "e_")) and not c.endswith("_iss")]
    res = {"rows": len(R), "seasons": sorted(R["season"].unique().tolist()),
           "all": {c: metrics(R, c) for c in cols}}
    iss_rows = R[R["issued_ok"]]
    if len(iss_rows):
        icols = [c for c in R.columns if c.endswith("_iss")] + ["p_avg", "p_nofc", "p_nofc_dry"]
        res["issued"] = {c: metrics(iss_rows, c) for c in icols}
    out.write_text(json.dumps(res, indent=1))
    return res


def main() -> None:
    a = argparse.ArgumentParser()
    a.add_argument("fc_dir", type=Path)
    a.add_argument("--seasons", default="2012-2025")
    a.add_argument("--out", type=Path, required=True)
    a.add_argument("--holdout-errors", action="store_true", help="train without the scored season's forecast errors")
    args = a.parse_args()
    lo, hi = (int(x) for x in args.seasons.split("-"))
    run(args.fc_dir, list(range(lo, hi + 1)), args.out, holdout_errors=args.holdout_errors)


if __name__ == "__main__":
    main()
