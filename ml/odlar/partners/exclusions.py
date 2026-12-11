"""Detections a partner reviewed and excluded from its record.

An exclusion is a circle on the map (``lat``, ``lon``, ``radius_km``) and either every
date (``scope = "all"``: a smelter, a mine, a gas flare) or one day (``scope = "day"``:
a detection that was not a vegetation fire on that date). The list is kept in the
gateway, where partner analysts report and confirm them; the daily job exports the
approved ones to ``artifacts/partners/<id>/exclusions.json``:

    {"partner": "conaf", "exported_at": "...", "exclusions": [
        {"id": 1, "label": "...", "lat": -34.105, "lon": -70.455, "radius_km": 3.0,
         "scope": "all", "date": null, "reason": "industry"}, ...]}
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

KM_PER_DEG = 111.0


@dataclass(frozen=True)
class Exclusion:
    id: int
    lat: float
    lon: float
    radius_km: float
    scope: str  # "all" | "day"
    date: str | None = None
    label: str = ""
    reason: str = ""

    def __post_init__(self):
        if self.scope not in ("all", "day"):
            raise ValueError(f"exclusion {self.id}: scope must be 'all' or 'day'")
        if self.scope == "day" and not self.date:
            raise ValueError(f"exclusion {self.id}: a one-day exclusion needs a date")
        if not (0 < self.radius_km <= 10):
            raise ValueError(f"exclusion {self.id}: radius must be in (0, 10] km")


def load(path: Path) -> list[Exclusion]:
    if not path.exists():
        return []
    rows = json.loads(path.read_text()).get("exclusions", [])
    return [Exclusion(id=int(r["id"]), lat=float(r["lat"]), lon=float(r["lon"]), radius_km=float(r["radius_km"]),
                      scope=r["scope"], date=r.get("date"), label=r.get("label") or "", reason=r.get("reason") or "")
            for r in rows]


def distance_km(lat: np.ndarray, lon: np.ndarray, la: float, lo: float) -> np.ndarray:
    """Equirectangular distance: exact enough within a few km."""
    return np.hypot((lat - la) * KM_PER_DEG, (lon - lo) * KM_PER_DEG * np.cos(np.radians(la)))


def match(hot: pd.DataFrame, exclusions: list[Exclusion]) -> np.ndarray:
    """For each detection, the id of the first exclusion that covers it (0 if none)."""
    out = np.zeros(len(hot), dtype=np.int64)
    if not len(hot) or not exclusions:
        return out
    lat, lon = hot["lat"].to_numpy(dtype=float), hot["lon"].to_numpy(dtype=float)
    day = pd.to_datetime(hot["acq_date"]).dt.strftime("%Y-%m-%d").to_numpy()
    for ex in exclusions:
        hit = (out == 0) & (distance_km(lat, lon, ex.lat, ex.lon) < ex.radius_km)
        if ex.scope == "day":
            hit &= day == ex.date
        out[hit] = ex.id
    return out
