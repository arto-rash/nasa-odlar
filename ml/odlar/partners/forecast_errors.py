"""Forecast-like training weather for the partner models.

The 7-day features (``fc_*``) are computed from the weather of the next 7 days. In
training that is the weather that happened; in operation it is a forecast, which is
less accurate, so a model trained on the former trusts the forecast too much. Here
each training row's forecast features are rebuilt from the observed days plus a real
forecast error: a whole 7-day block (issued forecast minus what happened, per province,
for one issue date) drawn from the archive of forecasts Open-Meteo actually issued.
Keeping the block whole keeps the errors' pattern across days and variables.

The error archive is a small table next to the partner's model
(``artifacts/partners/<id>/forecast_errors.parquet``), made with:

    python -m odlar.partners.forecast_errors <issued_dir> <observed_weather.parquet> <out.parquet>

where ``issued_dir`` holds odlar.validation.partner_forecast_replay's ``fetch`` output.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import pandas as pd

VARS = ["tmax", "rh", "wind", "precip"]
FC_COLS = ["fc_tmax", "fc_rh_min", "fc_wind_max", "fc_precip", "fc_vpd_max", "fc_dry_days", "hot_days_fc"]
ANOM = {"fc_tmax": "fc_tmax_anom", "fc_vpd_max": "fc_vpd_anom", "fc_rh_min": "fc_rh_anom"}


def make_errors(issued_dir: Path, weather: pd.DataFrame) -> pd.DataFrame:
    """Long table: region_id, issue, lead (1..7), e_tmax, e_rh, e_wind, e_precip; only
    issue dates with all 7 leads complete."""
    fc = pd.concat([pd.read_parquet(f) for f in issued_dir.glob("*.parquet")], ignore_index=True)
    fc = fc[fc["n"] >= 20]
    w = weather.assign(date=pd.to_datetime(weather["date"])).drop_duplicates(["region_id", "date"])
    m = fc.merge(w[["region_id", "date", *VARS]], on=["region_id", "date"], suffixes=("", "_obs"))
    m = m.dropna(subset=[f"{v}_obs" for v in VARS] + VARS)
    out = m[["region_id", "lead"]].copy()
    out["issue"] = m["date"] - pd.to_timedelta(m["lead"], unit="D")
    for v in VARS:
        out[f"e_{v}"] = (m[v] - m[f"{v}_obs"]).astype("float32")
    full = out.groupby(["region_id", "issue"])["lead"].transform("nunique") == 7
    return out[full].sort_values(["region_id", "issue", "lead"]).reset_index(drop=True)


def pool(errors: pd.DataFrame) -> dict[int, np.ndarray]:
    """Per region: array (n_issues, 7, 4) of error blocks."""
    out = {}
    for rid, g in errors.groupby("region_id"):
        arr = g[[f"e_{v}" for v in VARS]].to_numpy().reshape(-1, 7, len(VARS))
        out[int(rid)] = arr
    return out


def forecast_like(rows: pd.DataFrame, weather: pd.DataFrame, blocks: dict[int, np.ndarray], t90: pd.Series,
                  seed: int = 0) -> pd.DataFrame:
    """``rows`` with every forecast feature rebuilt from the observed next 7 days plus a
    real error block for the same province. Rows without a full observed week or without
    errors for their province are left as they are."""
    rng = np.random.default_rng(seed)
    out = rows.copy()
    w = weather.assign(date=pd.to_datetime(weather["date"])).drop_duplicates(["region_id", "date"])
    W = {v: w.pivot(index="date", columns="region_id", values=v) for v in VARS}
    dates = W["tmax"].index
    pos = pd.Series(np.arange(len(dates)), index=dates)
    new = {c: np.full(len(out), np.nan) for c in FC_COLS}
    row_no = pd.Series(np.arange(len(out)), index=out.index)
    for rid, grp in out.groupby("region_id"):
        if rid not in blocks or rid not in W["tmax"].columns:
            continue
        i0 = pos.reindex(grp["date"]).to_numpy()
        ok = ~np.isnan(i0) & (np.nan_to_num(i0) + 7 < len(dates))
        ii = i0[ok].astype(int)[:, None] + np.arange(1, 8)[None, :]
        obs = np.stack([W[v][rid].to_numpy()[ii] for v in VARS], axis=-1)
        d = obs + blocks[rid][rng.integers(0, len(blocks[rid]), size=len(ii))]
        tmax, rh = d[..., 0], np.clip(d[..., 1], 0, 100)
        wind, pr = np.clip(d[..., 2], 0, None), np.clip(d[..., 3], 0, None)
        vpd = np.clip(0.6108 * np.exp(17.27 * tmax / (tmax + 237.3)) * (1 - rh / 100), 0, None)
        doy = np.minimum(dates[ii.ravel()].day_of_year, 365).to_numpy()
        th = t90.reindex(pd.MultiIndex.from_arrays([np.full(doy.size, rid), doy])).to_numpy().reshape(ii.shape)
        vals = {"fc_tmax": np.nanmean(tmax, 1), "fc_rh_min": np.nanmin(rh, 1), "fc_wind_max": np.nanmax(wind, 1),
                "fc_precip": np.nansum(pr, 1), "fc_vpd_max": np.nanmax(vpd, 1),
                "fc_dry_days": (pr < 1).sum(1).astype(float),
                "hot_days_fc": (tmax >= np.nan_to_num(th, nan=np.inf)).sum(1).astype(float)}
        at = row_no.reindex(grp.index[ok]).to_numpy()
        for c, v in vals.items():
            new[c][at] = v
    for c in FC_COLS:
        have = ~np.isnan(new[c])
        if c in ANOM and ANOM[c] in out:
            delta = np.where(have, new[c] - out[c].to_numpy(), 0.0)
            out[ANOM[c]] = out[ANOM[c]].to_numpy() + delta
            if c == "fc_tmax" and "nb_fc_tmax_anom" in out:
                out["nb_fc_tmax_anom"] = out["nb_fc_tmax_anom"].to_numpy() + delta
        out[c] = np.where(have, new[c], out[c].to_numpy())
    return out


def main() -> None:
    a = argparse.ArgumentParser()
    a.add_argument("issued_dir", type=Path)
    a.add_argument("weather", type=Path, help="observed daily weather (state/weather.parquet)")
    a.add_argument("out", type=Path)
    args = a.parse_args()
    e = make_errors(args.issued_dir, pd.read_parquet(args.weather))
    args.out.parent.mkdir(parents=True, exist_ok=True)
    e.to_parquet(args.out)
    print(f"{len(e):,} rows, {e['region_id'].nunique()} regions, {e.groupby('region_id')['issue'].nunique().sum():,} issue dates")


if __name__ == "__main__":
    main()
