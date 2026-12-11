"""Places that look like steady heat sources (smelters, mines, flares, a volcano), for the
partner to confirm or reject. Nothing proposed here is excluded until a person approves it.

A vegetation fire burns a 2 km square for a few days and moves on. A cell that VIIRS
sees burning in a quarter of all months since 2012, or on 30+ separate days within the
last year, is very unlikely to be one. Neighbouring cells within 3 km form one site.

The worldwide record already drops cells active in most months (firms.persistent_cells);
these are the ones below that bar.

    python -m odlar.partners.propose conaf --out proposals.json
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

from odlar import partners
from odlar.partners import exclusions as X
from odlar.partners.data import country_regions, read_detections

CELL = 0.02  # degrees (about 2 km)
MIN_MONTH_SHARE = 0.25
MIN_DAYS_LAST_YEAR = 30
JOIN_KM = 3.0


def propose(partner_id: str) -> list[dict]:
    p = partners.get(partner_id)
    regions = country_regions(p)
    leaves = regions[regions["level"] != "country"]
    meta_end = pd.read_json(p.source.store_dir / "meta.json", typ="series")["data_end"]
    end = pd.Timestamp(meta_end)
    hot = read_detections(p, leaves["region_id"].astype(int).tolist(), end)
    hot = hot[hot["sensor"].str.upper() == "VIIRS"]
    hot = hot.assign(cx=np.round(hot["lon"] / CELL).astype(int), cy=np.round(hot["lat"] / CELL).astype(int),
                     month=hot["acq_date"].dt.to_period("M"))
    months = hot["month"].nunique()
    recent = hot["acq_date"] > end - pd.Timedelta(days=365)
    cells = hot.groupby(["cy", "cx"]).agg(months=("month", "nunique"), n=("lat", "size"))
    cells["days_year"] = hot[recent].groupby(["cy", "cx"])["acq_date"].nunique().reindex(cells.index).fillna(0)
    keep = cells[(cells["months"] >= MIN_MONTH_SHARE * months) | (cells["days_year"] >= MIN_DAYS_LAST_YEAR)]
    if keep.empty:
        return []
    # join neighbouring cells into sites (single linkage within JOIN_KM)
    pts = np.array([(cy * CELL, cx * CELL) for cy, cx in keep.index])
    site = np.arange(len(pts))
    for i in range(len(pts)):
        d = X.distance_km(pts[:, 0], pts[:, 1], pts[i, 0], pts[i, 1])
        for j in np.flatnonzero(d < JOIN_KM):
            a, b = site[i], site[j]
            site[site == b] = a
    keep = keep.assign(site=site)
    slug = regions.set_index("region_id")["slug"]
    out = []
    for _, g in keep.groupby("site"):
        cells_in = set(g.index)
        d = hot[[(cy, cx) in cells_in for cy, cx in zip(hot["cy"], hot["cx"], strict=True)]]
        lat, lon = float(d["lat"].mean()), float(d["lon"].mean())
        r = X.distance_km(d["lat"].to_numpy(), d["lon"].to_numpy(), lat, lon)
        radius = float(np.clip(np.ceil(np.quantile(r, 0.95) * 2) / 2 + 0.5, 1.0, 3.0))
        last_year = d[d["acq_date"] > end - pd.Timedelta(days=365)]
        out.append({
            "lat": round(lat, 4), "lon": round(lon, 4), "radius_km": radius, "scope": "all",
            "unit": slug[int(d["region_id"].mode().iloc[0])],
            "evidence": {"detections": len(d), "months_active": int(d["month"].nunique()), "months_in_record": int(months),
                         "days_last_year": int(last_year["acq_date"].nunique()),
                         "first": d["acq_date"].min().date().isoformat(), "last": d["acq_date"].max().date().isoformat(),
                         "rule": f"VIIRS active in >= {MIN_MONTH_SHARE:.0%} of months since 2012 or on >= {MIN_DAYS_LAST_YEAR} days in the last year"},
        })
    return sorted(out, key=lambda s: -s["evidence"]["detections"])


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("partner")
    ap.add_argument("--out", type=Path, required=True)
    a = ap.parse_args()
    sites = propose(a.partner)
    a.out.write_text(json.dumps({"partner": a.partner, "sites": sites}, indent=1))
    for s in sites:
        print(s["unit"], s["lat"], s["lon"], s["radius_km"], s["evidence"]["detections"], s["evidence"]["months_active"],
              s["evidence"]["days_last_year"])


if __name__ == "__main__":
    main()
