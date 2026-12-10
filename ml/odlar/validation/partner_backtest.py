"""Season-by-season backtest of the risk models against a partner's own method: the
average of past years for the same province and week.

For each fire season (July to June) every baseline and model is rebuilt from the data
before that season only: the climatology ("the average") uses past calendar years only,
the models are trained on days whose 7-day (or 13-week) window ends before the season.
Nothing from the season being scored is seen.

The 7-day model is scored twice: with the observed weather of the next 7 days (a perfect
forecast, the training setup) and with no forecast weather at all. Operational skill,
with a real 7-day forecast, lies between the two. The 13-week outlook uses no future weather.

    python -m odlar.validation.partner_backtest --batch south_america_2 --country cl \
        --out ../artifacts-backtest/conaf.json
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import brier_score_loss, roc_auc_score

from odlar.config import ARTIFACTS_DIR, MODIS_START
from odlar.grid.gridding import daily_counts
from odlar.ingest import ndvi as ndvi_mod
from odlar.ingest import synthetic
from odlar.model import features as F
from odlar.model import train

GROUPS = {
    "valparaiso": ["valparaiso", "marga-marga", "quillota", "san-antonio", "san-felipe-de-aconcagua", "los-andes", "petorca"],
    "biobio": ["concepcion", "arauco", "bio-bio"],
}
NO_FC = [f for f in F.FEATURES if not f.startswith("fc_")]
# known industrial heat sources: (name, lat, lon, radius km)
MASKS = {"caletones": ("Caletones smelter (El Teniente)", -34.105, -70.455, 3.0)}


def log(msg: str, t0: float) -> None:
    print(f"[{time.time() - t0:7.1f}s] {msg}", flush=True)


def load(batch: str, end: pd.Timestamp, masks: list[str] | None = None):
    root = ARTIFACTS_DIR / batch
    regions = pd.read_parquet(root / "state" / "regions.parquet").drop(columns=["geometry"])
    elevation = pd.read_parquet(root / "state" / "elevation.parquet").set_index("region_id")["elevation"]
    weather = pd.read_parquet(root / "state" / "weather.parquet").drop_duplicates(["region_id", "date"])
    weather = synthetic.add_dryness(weather[weather["date"] <= end])
    hot = pd.concat([pd.read_parquet(p) for p in sorted((root / "store" / "hotspots").glob("*.parquet"))], ignore_index=True)
    hot = hot[pd.to_datetime(hot["acq_date"]) <= end]
    for m in masks or []:
        _, la, lo, km = MASKS[m]
        d = np.hypot((hot["lat"] - la) * 111.0, (hot["lon"] - lo) * 111.0 * np.cos(np.radians(la)))
        print(f"mask {m}: {int((d < km).sum())} detections removed")
        hot = hot[d >= km]
    daily = daily_counts(hot, regions, pd.Timestamp(MODIS_START), end)
    hw = pd.read_parquet(root / "store" / "weekly.parquet")
    return regions, elevation, weather, daily, hw


def season_of(d: pd.Series) -> pd.Series:
    return d.dt.year - (d.dt.month < 7)


def fit_short(train_rows: pd.DataFrame, feats: list[str]) -> train.ShortModel:
    old = train.FEATURES
    train.FEATURES = feats
    try:
        return train.fit_short(train_rows)
    finally:
        train.FEATURES = old


def hit_rates(y: np.ndarray, p: np.ndarray, base: np.ndarray) -> dict:
    """Flag as many weeks as there were busy weeks; share of busy weeks each method caught."""
    k = int(y.sum())
    if k == 0:
        return {}
    top = lambda s: np.argsort(-(s + 1e-9 * np.random.default_rng(0).random(len(s))))[:k]  # noqa: E731
    return {"busy_weeks": k, "caught_model": float(y[top(p)].mean()), "caught_average": float(y[top(base)].mean())}


def run(batch: str, country: str, end: str, seasons: list[int], out: Path,
        masks: list[str] | None = None, train_on_country: bool = False) -> dict:
    t0 = time.time()
    end_ts = pd.Timestamp(end)
    regions, elevation, weather, daily, hw = load(batch, end_ts, masks)
    leaves = regions[regions["level"] != "country"]
    nd = ndvi_mod.climatological_ndvi(leaves, pd.date_range(MODIS_START, end_ts), elevation)
    series = F.daily_series(daily, hw, "harmonized")
    series = series[series["region_id"].isin(leaves["region_id"])]
    slug = regions.set_index("region_id")["slug"]
    target_ids = set(leaves.loc[leaves["slug"].str.startswith(f"{country}-") & (leaves["slug"] != f"{country}-easter-island"), "region_id"])
    group_of = {rid: g for g, units in GROUPS.items() for rid in leaves.loc[leaves["slug"].isin([f"{country}-provincia-de-{u}" for u in units]), "region_id"]}
    log(f"loaded {len(series):,} region-days, {len(target_ids)} target units", t0)

    rows, outlook_rows, by_season = [], [], []
    for S in seasons:
        start = pd.Timestamp(f"{S}-07-01")
        stop = min(pd.Timestamp(f"{S + 1}-06-30"), end_ts - pd.Timedelta(days=7))
        panel = F.build_panel(series[series["date"] <= end_ts], weather, regions, list(range(2001, S)), nd, elevation)
        panel = panel[panel["date"] <= end_ts]
        tr7 = panel[(panel["date"] < start - pd.Timedelta(days=F.HORIZON)) & (panel["date"].dt.day_of_year % 2 == 0)]
        if train_on_country:
            tr7 = tr7[tr7["region_id"].isin(target_ids)]
        test = panel[(panel["date"] >= start) & (panel["date"] <= stop) & panel["region_id"].isin(target_ids)
                     & (panel["date"].dt.day_of_week == 0)]
        test = test[test["target_event"].notna()]
        m_fc, m_nofc = fit_short(tr7, list(F.FEATURES)), fit_short(tr7, NO_FC)
        base = train.climatology_baseline(tr7, test)
        r = test[["region_id", "date", "target_sum7", "target_event", "clim_next7", "threshold7"]].copy()
        r["p_fc"], r["p_nofc"], r["p_avg"] = m_fc.proba(test), m_nofc.proba(test), base
        r["n_fc"], r["n_nofc"] = m_fc.expected(test), m_nofc.expected(test)
        r["season"] = S
        rows.append(r)

        # 13-week outlook issued on the 1st of each month of the season
        tr13 = panel[(panel["date"] < start - pd.Timedelta(days=F.OUTLOOK_WEEKS * 7))]
        ol = train.fit_outlook(tr13)
        iss = panel[panel["region_id"].isin(target_ids) & (panel["date"] >= start) & (panel["date"] <= stop)
                    & (panel["date"].dt.day == 1) & panel["target_sum13w"].notna()]
        if len(iss):
            q = ol.predict(iss)
            o = iss[["region_id", "date", "target_sum13w", "clim_next13w", "clim_p10_13w", "clim_p90_13w"]].copy()
            o[["q10", "q50", "q90"]] = q.to_numpy()
            o["season"] = S
            outlook_rows.append(o)
        y = r["target_event"].to_numpy()
        def auc(p, y=y):
            return float(roc_auc_score(y, p)) if len(np.unique(y)) == 2 else None
        by_season.append({"season": S, "n": len(r), "busy": int(y.sum()), "auc_fc": auc(r["p_fc"]),
                          "auc_nofc": auc(r["p_nofc"]), "auc_avg": auc(r["p_avg"])})
        log(f"season {S}/{S + 1 - 2000:02d}: {by_season[-1]}", t0)

    R = pd.concat(rows, ignore_index=True)
    O = pd.concat(outlook_rows, ignore_index=True) if outlook_rows else pd.DataFrame()  # noqa: E741
    R["group"] = R["region_id"].map(group_of)
    O["group"] = O["region_id"].map(group_of) if len(O) else None

    def summary(d: pd.DataFrame) -> dict:
        y = d["target_event"].to_numpy()
        if len(np.unique(y)) < 2:
            return {"n": len(d)}
        s = {"n": len(d), "busy_weeks": int(y.sum())}
        for k in ("fc", "nofc", "avg"):
            s[f"auc_{k}"] = round(float(roc_auc_score(y, d[f"p_{k}"])), 3)
            s[f"brier_{k}"] = round(float(brier_score_loss(y, d[f"p_{k}"])), 4)
        for k in ("fc", "nofc"):
            s[f"bss_{k}"] = round(1 - s[f"brier_{k}"] / s["brier_avg"], 3)
            h = hit_rates(y, d[f"p_{k}"].to_numpy(), d["p_avg"].to_numpy())
            s[f"caught_{k}"] = round(h["caught_model"], 3)
            s["caught_avg"] = round(h["caught_average"], 3)
        # 7-day counts: model's expected count vs the average for that week
        obs = d["target_sum7"].to_numpy()
        for k, pred in (("fc", d["n_fc"]), ("nofc", d["n_nofc"]), ("avg", d["clim_next7"])):
            s[f"mae_{k}"] = round(float(np.mean(np.abs(obs - pred.to_numpy()))), 2)
        return s

    def outlook_summary(o: pd.DataFrame) -> dict:
        if not len(o):
            return {}
        obs, med, avg = o["target_sum13w"].to_numpy(), o["q50"].to_numpy(), o["clim_next13w"].to_numpy()
        # direction: above or below the average, where the season actually differed from it by > 20 %
        clear = np.abs(obs - avg) > 0.2 * np.maximum(avg, 1)
        right = np.sign(med - avg) == np.sign(obs - avg)
        return {"n": len(o), "mae_model": round(float(np.mean(np.abs(obs - med))), 1), "mae_avg": round(float(np.mean(np.abs(obs - avg))), 1),
                "direction_right": round(float(right[clear].mean()), 3) if clear.any() else None, "n_clear": int(clear.sum()),
                "coverage80": round(float(((obs >= o["q10"]) & (obs <= o["q90"])).mean()), 3),
                "coverage80_avg": round(float(((obs >= o["clim_p10_13w"]) & (obs <= o["clim_p90_13w"])).mean()), 3)}

    res = {
        "batch": batch, "country": country, "data_end": end, "seasons": seasons,
        "short": {"all": summary(R), **{g: summary(R[R["group"] == g]) for g in GROUPS}},
        "short_by_season": by_season,
        "outlook": {"all": outlook_summary(O), **{g: outlook_summary(O[O["group"] == g]) for g in GROUPS}},
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(res, indent=1, default=float))
    R.assign(slug=R["region_id"].map(slug)).to_parquet(out.with_suffix(".short.parquet"))
    if len(O):
        O.assign(slug=O["region_id"].map(slug)).to_parquet(out.with_suffix(".outlook.parquet"))
    log(f"written {out}", t0)
    return res


def main() -> None:
    a = argparse.ArgumentParser()
    a.add_argument("--batch", default="south_america_2")
    a.add_argument("--country", default="cl")
    a.add_argument("--end", default="2026-10-30")
    a.add_argument("--seasons", default="2012-2025")
    a.add_argument("--out", type=Path, required=True)
    a.add_argument("--mask", default="", help="comma-separated names from MASKS")
    a.add_argument("--train-on-country", action="store_true", help="train on the country's units only, not the whole batch")
    args = a.parse_args()
    lo, hi = (int(x) for x in args.seasons.split("-"))
    print(json.dumps(run(args.batch, args.country, args.end, list(range(lo, hi + 1)), args.out,
                         [m for m in args.mask.split(",") if m], args.train_on_country)["short"]["all"], indent=1))


if __name__ == "__main__":
    main()
