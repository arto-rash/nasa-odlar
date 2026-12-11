"""Compare model variants on the partner backtest (same season-by-season protocol as
partner_backtest: everything rebuilt from data before each season).

Variants differ in features, training rows and target. Extra features:
  fc_tmax_anom, fc_vpd_anom, fc_rh_anom   forecast week vs the normal for that place and date
  hot_days_fc                              forecast days with tmax >= the place's 90th percentile
  ctry_anom7, ctry_anom30                  the whole country's recent activity vs its normal
An "extreme" target marks weeks with more than 3x the busy-week line.

    python -m odlar.validation.partner_experiments --out ../x.json
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score

from odlar.config import MODIS_START
from odlar.ingest import ndvi as ndvi_mod
from odlar.model import features as F
from odlar.model import train
from odlar.partners.features import EXTRA_CTRY, EXTRA_FC, EXTRA_NB, add_extras, add_neighbours
from odlar.validation.partner_backtest import GROUPS, NO_FC, fit_short, load

__all__ = ["VARIANTS", "add_extras", "add_neighbours", "metrics", "run"]

BIG = dict(n_estimators=700, learning_rate=0.03, num_leaves=63, min_child_samples=100)
VARIANTS = {
    # name: (features, extreme target?[, classifier params override])
    "base_fc": (list(F.FEATURES), False),
    "base_nofc": (NO_FC, False),
    "x_fc": (list(F.FEATURES) + EXTRA_FC + EXTRA_CTRY, False),
    "x_nofc": (NO_FC + EXTRA_CTRY, False),
    "xe_fc": (list(F.FEATURES) + EXTRA_FC + EXTRA_CTRY, True),
    "xe_nofc": (NO_FC + EXTRA_CTRY, True),
    "tb_fc": (list(F.FEATURES), False, BIG),
    "nb_fc": (list(F.FEATURES) + EXTRA_FC + EXTRA_CTRY + EXTRA_NB, False, BIG),
    "nb_nofc": (NO_FC + EXTRA_CTRY + ["nb_lag7", "nb_anom7", "nb_lag30"], False, BIG),
    "nbe_fc": (list(F.FEATURES) + EXTRA_FC + EXTRA_CTRY + EXTRA_NB, True, BIG),
    "tbe_fc": (list(F.FEATURES), True, BIG),
}


def metrics(d: pd.DataFrame, col: str) -> dict:
    y = d["target_event"].to_numpy()
    n, k = len(d), int(y.sum())
    s = d[col].to_numpy() + 1e-9 * np.random.default_rng(0).random(n)
    top = np.argsort(-s)[:k]
    act = d["target_sum7"].to_numpy()
    out = {"auc": round(float(roc_auc_score(y, s)), 4), "caught": round(float(y[top].mean()), 4),
           "activity": round(float(act[top].sum() / act.sum()), 4)}
    for f in (3, 10):
        big = (d["target_sum7"] > f * d["threshold7"]).to_numpy()
        out[f"x{f}"] = round(float(big[top].sum() / max(big.sum(), 1)), 4)
        # top-k_big flags for the extreme weeks themselves
        kb = int(big.sum())
        out[f"x{f}_tight"] = round(float(big[np.argsort(-s)[:kb]].mean()), 4) if kb else None
    return out


def run(batch: str, country: str, end: str, seasons: list[int], out: Path, masks: list[str], variants: list[str],
        train_country: bool) -> dict:
    t0 = time.time()
    end_ts = pd.Timestamp(end)
    regions, elevation, weather, daily, hw = load(batch, end_ts, masks)
    leaves = regions[regions["level"] != "country"]
    nd = ndvi_mod.climatological_ndvi(leaves, pd.date_range(MODIS_START, end_ts), elevation)
    series = F.daily_series(daily, hw, "harmonized")
    series = series[series["region_id"].isin(leaves["region_id"])]
    target_ids = set(leaves.loc[leaves["slug"].str.startswith(f"{country}-") & (leaves["slug"] != f"{country}-easter-island"), "region_id"])
    group_of = {rid: g for g, units in GROUPS.items() for rid in leaves.loc[leaves["slug"].isin([f"{country}-provincia-de-{u}" for u in units]), "region_id"]}
    rows = []
    for S in seasons:
        start = pd.Timestamp(f"{S}-07-01")
        stop = min(pd.Timestamp(f"{S + 1}-06-30"), end_ts - pd.Timedelta(days=7))
        panel = F.build_panel(series, weather, regions, list(range(2001, S)), nd, elevation)
        panel = add_neighbours(add_extras(panel[panel["date"] <= end_ts].copy(), start, target_ids), regions)
        tr = panel[(panel["date"] < start - pd.Timedelta(days=F.HORIZON)) & (panel["date"].dt.day_of_year % 2 == 0)]
        if train_country:
            tr = tr[tr["region_id"].isin(target_ids)]
        test = panel[(panel["date"] >= start) & (panel["date"] <= stop) & panel["region_id"].isin(target_ids)
                     & (panel["date"].dt.day_of_week == 0) & panel["target_event"].notna()]
        r = test[["region_id", "date", "target_sum7", "target_event", "clim_next7", "threshold7"]].copy()
        r["p_avg"] = train.climatology_baseline(tr, test)
        r["season"] = S
        for v in variants:
            feats, extreme, *over = VARIANTS[v]
            old = dict(train.CLF_PARAMS)
            train.CLF_PARAMS.update(over[0] if over else {})
            t = tr
            if extreme:
                t = tr.assign(target_event=(tr["target_sum7"] > 3 * tr["threshold7"]).astype(float).where(tr["target_sum7"].notna()))
            try:
                m = fit_short(t, feats)
            finally:
                train.CLF_PARAMS.clear()
                train.CLF_PARAMS.update(old)
            r[f"p_{v}"] = m.proba(test)
            if not extreme:
                r[f"n_{v}"] = m.expected(test)
        rows.append(r)
        log = {v: round(float(roc_auc_score(r["target_event"], r[f"p_{v}"])), 3) for v in variants}
        print(f"[{time.time() - t0:7.1f}s] season {S}: avg {roc_auc_score(r['target_event'], r['p_avg']):.3f} {log}", flush=True)
    R = pd.concat(rows, ignore_index=True)
    R["group"] = R["region_id"].map(group_of)
    res = {"variants": variants, "masks": masks, "train_country": train_country,
           "all": {v: metrics(R, f"p_{v}") for v in ["avg", *variants]},
           **{g: {v: metrics(R[R["group"] == g], f"p_{v}") for v in ["avg", *variants]} for g in GROUPS}}
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(res, indent=1))
    R.to_parquet(out.with_suffix(".parquet"))
    return res


def main() -> None:
    a = argparse.ArgumentParser()
    a.add_argument("--batch", default="south_america_2")
    a.add_argument("--country", default="cl")
    a.add_argument("--end", default="2026-10-30")
    a.add_argument("--seasons", default="2012-2025")
    a.add_argument("--mask", default="caletones")
    a.add_argument("--variants", default=",".join(VARIANTS))
    a.add_argument("--train-on-country", action="store_true")
    a.add_argument("--out", type=Path, required=True)
    args = a.parse_args()
    lo, hi = (int(x) for x in args.seasons.split("-"))
    res = run(args.batch, args.country, args.end, list(range(lo, hi + 1)), args.out,
              [m for m in args.mask.split(",") if m], args.variants.split(","), args.train_on_country)
    for k, v in res["all"].items():
        print(k, v)


if __name__ == "__main__":
    main()
