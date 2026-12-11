"""Replay a partner's production model with the weather forecasts actually issued.

The season-by-season backtest (partner_experiments) gives the model the *observed*
weather of the next 7 days, i.e. a perfect forecast. This replays the production model
(odlar.partners.model) with the forecasts Open-Meteo actually issued (Previous Runs API:
every variable archived from about April 2024), for the fire months (November to April)
of the 2024-25 and 2025-26 seasons, and scores it on the same rows four ways: observed
weather, issued forecast, no forecast, and the average of past years.

For day t+k the forecast issued k days before is used, one day staler than in operation.
Foreign neighbours' forecast anomaly is set to 0 (no information): only pessimistic.

    python -m odlar.validation.partner_forecast_replay fetch ../artifacts-backtest/issued
    python -m odlar.validation.partner_forecast_replay score ../artifacts-backtest/issued \
        --out ../artifacts-backtest/replay.json
"""

from __future__ import annotations

import argparse
import json
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx
import numpy as np
import pandas as pd

from odlar.config import ARTIFACTS_DIR, MODIS_START
from odlar.ingest import ndvi as ndvi_mod
from odlar.model import features as F
from odlar.model import train
from odlar.partners import model as PM
from odlar.partners.features import _smooth_norm, add_extras, add_neighbours
from odlar.validation.partner_backtest import NO_FC, load
from odlar.validation.partner_experiments import metrics

URL = "https://previous-runs-api.open-meteo.com/v1/forecast"
VARS = ["temperature_2m", "relative_humidity_2m", "wind_speed_10m", "precipitation"]
SEASONS = (2024, 2025)
# Nov to Apr of each season, plus the week after the last Monday; two months per call
PERIODS = [("2024-11-01", "2024-12-31"), ("2025-01-01", "2025-02-28"), ("2025-03-01", "2025-05-08"),
           ("2025-11-01", "2025-12-31"), ("2026-01-01", "2026-02-28"), ("2026-03-01", "2026-05-08")]
COLS = ("p_obs", "p_issued", "p_nofc", "p_avg", "e_obs", "e_issued")


def units(regions: pd.DataFrame, country: str) -> pd.DataFrame:
    leaves = regions[regions["level"] != "country"]
    return leaves[leaves["slug"].str.startswith(f"{country}-") & (leaves["slug"] != f"{country}-easter-island")]


def _get(c: httpx.Client, slug: str, params: dict) -> dict:
    for attempt in range(10):
        try:
            resp = c.get(URL, params=params)
        except httpx.HTTPError as e:
            print(slug, "error", type(e).__name__, flush=True)
            time.sleep(15)
            continue
        if resp.status_code == 200:
            return resp.json()
        print(slug, resp.status_code, resp.text[:200], flush=True)
        time.sleep(30 + 30 * attempt)
    raise RuntimeError(f"{slug}: gave up")


def fetch_unit(u, out: Path) -> None:
    """Daily values per lead (1..7 days) in local time, aggregated like production."""
    f = out / f"{u.region_id}.parquet"
    if f.exists():
        return
    c = httpx.Client(timeout=300)
    frames = []
    for a, b in PERIODS:
        params = {"latitude": f"{u.lat:.4f}", "longitude": f"{u.lon:.4f}", "start_date": a, "end_date": b,
                  "hourly": ",".join(f"{v}_previous_day{k}" for v in VARS for k in range(1, 8)),
                  "timezone": "auto", "wind_speed_unit": "ms"}
        h = pd.DataFrame(_get(c, u.slug, params)["hourly"])
        h["date"] = pd.to_datetime(h.pop("time")).dt.normalize()
        g = h.groupby("date")
        for k in range(1, 8):
            d = pd.DataFrame({
                "tmax": g[f"temperature_2m_previous_day{k}"].max(),
                "tmean": g[f"temperature_2m_previous_day{k}"].mean(),
                "rh": g[f"relative_humidity_2m_previous_day{k}"].mean(),
                "wind": g[f"wind_speed_10m_previous_day{k}"].mean(),
                "precip": g[f"precipitation_previous_day{k}"].sum(min_count=20),
                "n": g[f"relative_humidity_2m_previous_day{k}"].count(),
            }).reset_index()
            frames.append(d.assign(lead=k, region_id=u.region_id))
        time.sleep(3)
    pd.concat(frames).to_parquet(f)
    print("ok", u.slug, flush=True)


def fetch(batch: str, country: str, out: Path) -> None:
    regions = pd.read_parquet(ARTIFACTS_DIR / batch / "state" / "regions.parquet")
    out.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(lambda u: fetch_unit(u, out), [u for _, u in units(regions, country).iterrows()]))


def _nb_weights(reg: pd.DataFrame, ids: list, km: float = 200.0) -> np.ndarray:
    """Same weights as odlar.partners.features.add_neighbours."""
    r = reg.loc[ids]
    la, lo = np.radians(r["lat"].to_numpy()), np.radians(r["lon"].to_numpy())
    d = 6371 * np.arccos(np.clip(np.sin(la)[:, None] * np.sin(la) + np.cos(la)[:, None] * np.cos(la) * np.cos(lo[:, None] - lo), -1, 1))
    w = np.where((d > 0) & (d < km), 1 / np.maximum(d, 25), 0.0)
    return w / np.maximum(w.sum(axis=1, keepdims=True), 1e-9)


def issued_features(test: pd.DataFrame, fc: pd.DataFrame, t90: pd.Series) -> tuple[pd.DataFrame, np.ndarray]:
    """The test rows with every forecast feature rebuilt from the issued forecast."""
    rep = test.copy()
    ok = np.ones(len(rep), bool)
    vals: dict[str, list] = {k: [] for k in ("fc_tmax", "fc_rh_min", "fc_wind_max", "fc_precip", "fc_vpd_max",
                                             "fc_dry_days", "hot_days_fc")}
    for i, (rid, t) in enumerate(zip(rep["region_id"], rep["date"], strict=True)):
        keys = [(rid, t + pd.Timedelta(days=k), k) for k in range(1, F.HORIZON + 1)]
        if not all(k in fc.index for k in keys):
            ok[i] = False
            for v in vals.values():
                v.append(np.nan)
            continue
        d = fc.loc[keys]
        th = np.array([t90.get((rid, min(k[1].day_of_year, 365)), np.inf) for k in keys])
        vals["fc_tmax"].append(d["tmax"].mean())
        vals["fc_rh_min"].append(d["rh"].min())
        vals["fc_wind_max"].append(d["wind"].max())
        vals["fc_precip"].append(d["precip"].sum())
        vals["fc_vpd_max"].append(d["vpd"].max())
        vals["fc_dry_days"].append(float((d["precip"] < 1).sum()))
        vals["hot_days_fc"].append(float((d["tmax"].to_numpy() >= th).sum()))
    for k, v in vals.items():
        rep[k] = v
    # anomalies against the same normals (normal = observed value - observed anomaly)
    for col, anom in (("fc_tmax", "fc_tmax_anom"), ("fc_vpd_max", "fc_vpd_anom"), ("fc_rh_min", "fc_rh_anom")):
        rep[anom] = rep[col] - (test[col] - test[anom])
    return rep, ok


def score(batch: str, country: str, end: str, fc_dir: Path, out: Path) -> dict:
    end_ts = pd.Timestamp(end)
    regions, elevation, weather, daily, hw = load(batch, end_ts, ["caletones"])
    leaves = regions[regions["level"] != "country"]
    nd = ndvi_mod.climatological_ndvi(leaves, pd.date_range(MODIS_START, end_ts), elevation)
    series = F.daily_series(daily, hw, "harmonized")
    series = series[series["region_id"].isin(leaves["region_id"])]
    ids_country = set(units(regions, country)["region_id"])
    reg = leaves.set_index("region_id")

    fc = pd.concat([pd.read_parquet(f) for f in fc_dir.glob("*.parquet")], ignore_index=True)
    fc = fc[fc["n"] >= 20]  # a whole day of hourly values
    es = 0.6108 * np.exp(17.27 * fc["tmax"] / (fc["tmax"] + 237.3))
    fc["vpd"] = (es * (1 - fc["rh"].clip(0, 100) / 100)).clip(lower=0)
    fc = fc.set_index(["region_id", "date", "lead"]).sort_index()

    rows = []
    for S in SEASONS:
        start = pd.Timestamp(f"{S}-07-01")
        panel = F.build_panel(series, weather, regions, list(range(2001, S)), nd, elevation)
        panel = add_neighbours(add_extras(panel[panel["date"] <= end_ts].copy(), start, ids_country), regions)
        tr = panel[(panel["date"] < start - pd.Timedelta(days=F.HORIZON)) & (panel["date"].dt.day_of_year % 2 == 0)
                   & panel["region_id"].isin(ids_country) & panel["target_event"].notna()]
        test = panel[(panel["date"] >= pd.Timestamp(f"{S}-11-01")) & (panel["date"] <= pd.Timestamp(f"{S + 1}-04-30"))
                     & panel["region_id"].isin(ids_country) & (panel["date"].dt.day_of_week == 0)
                     & panel["target_event"].notna()].copy()
        models = PM.fit(tr)
        nofc = train.fit_short(tr, features=NO_FC)

        rep, ok = issued_features(test, fc, _smooth_norm(panel[panel["date"] < start], "tmax", 0.9))
        # neighbours' forecast anomaly: the partner's units from the issued forecast, others 0
        ids = sorted(set(panel["region_id"]) & set(reg.index))
        W, pos = _nb_weights(reg, ids), {r: j for j, r in enumerate(ids)}
        for _, g in rep.groupby("date"):
            a = np.zeros(len(ids))
            for rid, v in zip(g["region_id"], g["fc_tmax_anom"], strict=True):
                a[pos[rid]] = 0.0 if np.isnan(v) else v
            rep.loc[g.index, "nb_fc_tmax_anom"] = [W[pos[r]] @ a for r in g["region_id"]]
        test, rep = test[ok], rep[ok]

        r = test[["region_id", "date", "target_sum7", "target_event", "threshold7"]].copy()
        r["season"] = S
        for tag, X in (("obs", test), ("issued", rep)):
            r[f"p_{tag}"] = (models["base"].proba(X) + models["nb"].proba(X)) / 2
            r[f"e_{tag}"] = models["ext"].proba(X)
        r["p_nofc"] = nofc.proba(test)
        r["p_avg"] = train.climatology_baseline(tr, test)
        rows.append(r)
        print(S, len(r), "rows,", int((~ok).sum()), "without a full forecast", flush=True)

    R = pd.concat(rows, ignore_index=True)
    res = {"rows": len(R), "busy": int(R["target_event"].sum()),
           "x10_weeks": int((R["target_sum7"] > 10 * R["threshold7"]).sum()),
           **{c: metrics(R, c) for c in COLS},
           **{str(S): {c: metrics(R[R["season"] == S], c) for c in COLS} for S in SEASONS}}
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(res, indent=1))
    R.to_parquet(out.with_suffix(".parquet"))
    return res


def main() -> None:
    a = argparse.ArgumentParser()
    a.add_argument("step", choices=["fetch", "score"])
    a.add_argument("fc_dir", type=Path)
    a.add_argument("--batch", default="south_america_2")
    a.add_argument("--country", default="cl")
    a.add_argument("--end", default="2026-10-30")
    a.add_argument("--out", type=Path)
    args = a.parse_args()
    if args.step == "fetch":
        fetch(args.batch, args.country, args.fc_dir)
    else:
        res = score(args.batch, args.country, args.end, args.fc_dir, args.out or args.fc_dir.with_suffix(".json"))
        for c in COLS:
            print(c, res[c])


if __name__ == "__main__":
    main()
