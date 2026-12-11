"""A partner's record with its exclusions taken out, and the feature panel built on it.

Used by both the weekly training (``build``) and the daily scoring (``refresh``), so the
model is scored on exactly the features it was trained on. Everything is read from the
batch's own store and state (detections, weekly record, weather, forecast) for the
partner's country only, and nothing is written back to them.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from datetime import date

import numpy as np
import pandas as pd
import pyarrow.parquet as pq

from odlar import points
from odlar.config import MODIS_START, OVERLAP_START
from odlar.grid.gridding import COUNT_COLUMNS, daily_counts
from odlar.harmonize import bridge
from odlar.ingest import ndvi as ndvi_mod
from odlar.ingest import synthetic
from odlar.model import features as F
from odlar.partners import Partner
from odlar.partners import exclusions as X
from odlar.partners.features import add_extras, add_neighbours

POINT_COLUMNS = ["sensor", "satellite", "acq_date", "lat", "lon", "frp", "region_id"]


def log(msg: str, t0: float) -> None:
    print(f"[{time.time() - t0:7.1f}s] {msg}", flush=True)


@dataclass
class Prepared:
    end: pd.Timestamp
    regions: pd.DataFrame  # the country's rows of the batch's regions (leaves + the country)
    unit_ids: set  # leaf units the partner sees (``skip`` left out)
    panel: pd.DataFrame
    weekly: pd.DataFrame  # the weekly record of the country's leaves, exclusions taken out
    removed: pd.DataFrame  # detections taken out: exclusion id, date, sensor, region
    weather: pd.DataFrame | None = None  # daily weather: observed through ``end``, then the forecast days


def country_regions(p: Partner) -> pd.DataFrame:
    state = p.source.state_dir
    regions = pd.read_parquet(state / "regions.parquet")
    regions = regions.drop(columns=[c for c in ("geometry",) if c in regions.columns])
    return regions[regions["slug"].str.startswith(f"{p.country}-") | (regions["slug"] == p.country)].reset_index(drop=True)


def read_detections(p: Partner, region_ids: list[int], end: pd.Timestamp) -> pd.DataFrame:
    """Every detection in the country (build year files and refresh tails), one file at a time."""
    parts = []
    for files in points.point_files(p.source.store_dir).values():
        for f in files:
            t = pq.read_table(f, columns=POINT_COLUMNS, filters=[("region_id", "in", region_ids)])
            if t.num_rows:
                parts.append(t.to_pandas())
    hot = pd.concat(parts, ignore_index=True)
    hot["acq_date"] = pd.to_datetime(hot["acq_date"])
    return hot[hot["acq_date"] <= end].reset_index(drop=True)


def masked_weekly(weekly: pd.DataFrame, removed: pd.DataFrame) -> pd.DataFrame:
    """The batch's weekly record with the excluded detections taken out.

    Counts per satellite lose exactly the excluded detections. The harmonized value (and
    its range) shrinks by the share of that week's detections taken out on the sensor the
    record rests on: MODIS before the 2012 overlap, VIIRS from then on.
    """
    w = weekly.copy()
    if removed.empty:
        return w
    r = removed.assign(week=removed["acq_date"] - pd.to_timedelta(removed["acq_date"].dt.day_of_week, unit="D"),
                       col=removed["satellite"].map({"T": "modis_t", "A": "modis_a", "N": "viirs_n", "J1": "viirs_j1", "J2": "viirs_j2"}))
    cut = r.pivot_table(index=["region_id", "week"], columns="col", values="lat", aggfunc="size", fill_value=0)
    cut = cut.reindex(columns=COUNT_COLUMNS, fill_value=0)
    key = pd.MultiIndex.from_frame(w[["region_id", "week"]])
    c = cut.reindex(key, fill_value=0)
    for col in COUNT_COLUMNS:
        w[col] = (w[col].to_numpy() - c[col].to_numpy()).clip(min=0)
    modis_cut = c["modis_t"].to_numpy() + c["modis_a"].to_numpy()
    viirs_cut = c["viirs_n"].to_numpy() + c["viirs_j1"].to_numpy() + c["viirs_j2"].to_numpy()
    pre = (w["week"] < pd.Timestamp(OVERLAP_START)).to_numpy()
    base = np.where(pre, w["modis"].to_numpy(dtype=float), w["viirs"].to_numpy(dtype=float))
    taken = np.where(pre, modis_cut, viirs_cut)
    keep = np.where(base > 0, 1 - np.minimum(taken, base) / np.maximum(base, 1), 1.0)
    for col in ("harmonized", "lo", "hi"):
        w[col] = w[col].to_numpy() * keep
    w["modis"] = (w["modis"].to_numpy() - modis_cut).clip(min=0)
    w["viirs"] = (w["viirs"].to_numpy() - viirs_cut).clip(min=0)
    w["naive"] = (w["naive"].to_numpy() - np.where(pre, modis_cut, viirs_cut)).clip(min=0)
    return w


def read_weather(p: Partner, ids: list[int], end: pd.Timestamp) -> pd.DataFrame:
    """Observed weather through ``end`` (refresh state) and the 7-day forecast after it
    (the store's recent weather holds the forecast days the last refresh used)."""
    obs = pd.read_parquet(p.source.state_dir / "weather.parquet", filters=[("region_id", "in", ids)])
    obs = obs[obs["date"] <= end].drop_duplicates(["region_id", "date"])
    path = p.source.store_dir / "weather_recent.parquet"
    fc = pd.read_parquet(path, filters=[("region_id", "in", ids)]) if path.exists() else obs.iloc[:0]
    fc = fc[fc["date"] > end]
    cols = ["region_id", "date", "tmax", "tmean", "rh", "wind", "precip"]
    w = pd.concat([obs.reindex(columns=cols), fc.reindex(columns=cols)], ignore_index=True)
    w = w.astype({c: "float32" for c in cols[2:]})
    return synthetic.add_dryness(w)


def prepare(p: Partner, end: date | None = None, exclusions: list[X.Exclusion] | None = None,
            t0: float | None = None) -> Prepared:
    t0 = t0 or time.time()
    meta_end = pd.read_json(p.source.store_dir / "meta.json", typ="series")["data_end"]
    end_ts = pd.Timestamp(end or meta_end)
    regions = country_regions(p)
    leaves = regions[regions["level"] != "country"]
    ids = leaves["region_id"].astype(int).tolist()
    unit_ids = set(leaves.loc[~leaves["slug"].isin(p.skip), "region_id"].astype(int))
    excl = X.load(p.exclusions_file) if exclusions is None else exclusions

    hot = read_detections(p, ids, end_ts)
    hit = X.match(hot, excl)
    removed = hot[hit > 0].assign(exclusion=hit[hit > 0])
    hot = hot[hit == 0]
    log(f"{len(hot):,} detections in {p.country.upper()}, {len(removed):,} excluded by {len(excl)} exclusions", t0)

    daily = daily_counts(hot, regions, pd.Timestamp(MODIS_START), end_ts)
    daily = daily[daily["region_id"].isin(ids)]
    batch_weekly = pd.read_parquet(p.source.store_dir / "weekly.parquet")
    out_from, back = bridge.window()
    if end_ts >= out_from:
        # Suomi NPP's missing days continue from NOAA-20, as in the worldwide refresh
        ratios = bridge.fit_ratios(batch_weekly, pd.read_parquet(p.source.state_dir / "regions.parquet",
                                                                 columns=["region_id", "parent_id", "country"]),
                                   until=bridge.week_of(out_from))
        daily = bridge.apply_daily(daily, ratios, out_from, back)
    weekly = masked_weekly(batch_weekly[batch_weekly["region_id"].isin(ids)].reset_index(drop=True), removed)
    del batch_weekly

    weather = read_weather(p, ids, end_ts)
    fc_dates = np.sort(weather.loc[weather["date"] > end_ts, "date"].unique())
    elevation = pd.read_parquet(p.source.state_dir / "elevation.parquet").set_index("region_id")["elevation"]
    nd = ndvi_mod.climatological_ndvi(leaves, pd.date_range(MODIS_START, end_ts + pd.Timedelta(days=8)), elevation)
    series = F.daily_series(daily, weekly, "harmonized")
    series = series[series["region_id"].isin(ids)]
    # forecast days carry no detections yet; they are there so the fc_* features of
    # ``end`` see the forecast weather (as in the worldwide refresh)
    if len(fc_dates):
        series = pd.concat([series, pd.DataFrame({"region_id": np.repeat(ids, len(fc_dates)),
                                                  "date": np.tile(fc_dates, len(ids)), "value": 0.0})], ignore_index=True)
    panel = F.build_panel(series, weather, regions, list(range(2001, end_ts.year)), nd, elevation)
    panel.loc[panel["date"] > end_ts - pd.Timedelta(days=F.HORIZON), ["target_sum7", "target_event"]] = np.nan
    panel.loc[panel["date"] > end_ts - pd.Timedelta(days=F.OUTLOOK_WEEKS * 7), ["target_sum13w"]] = np.nan
    panel = add_neighbours(add_extras(panel, end_ts + pd.Timedelta(days=1), unit_ids), regions)
    log(f"feature panel: {len(panel):,} rows through {panel['date'].max().date()}", t0)
    return Prepared(end=end_ts, regions=regions, unit_ids=unit_ids, panel=panel, weekly=weekly, removed=removed,
                    weather=weather)
