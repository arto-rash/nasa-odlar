"""What the ML API serves a partner dashboard from ``artifacts/partners/<id>/store``
(written daily by odlar.partners.refresh). Files are re-read when the daily job swaps
the store in; nothing else in the API reads them."""

from __future__ import annotations

import json
import threading
from datetime import date

import pandas as pd

from odlar import partners

_lock = threading.Lock()
_cache: dict[tuple[str, str], tuple[float, object]] = {}


class NoPartnerData(LookupError):
    pass


def _load(pid: str, name: str, read):
    try:
        p = partners.get(pid)
    except KeyError as exc:
        raise NoPartnerData(str(exc)) from exc
    path = p.store_dir / name
    try:
        mtime = path.stat().st_mtime
    except FileNotFoundError as exc:
        raise NoPartnerData(f"{pid}: no {name} yet") from exc
    with _lock:
        hit = _cache.get((pid, name))
        if hit and hit[0] == mtime:
            return hit[1]
        value = read(path)
        _cache[(pid, name)] = (mtime, value)
        return value


def risk(pid: str) -> dict:
    return _load(pid, "risk.json", lambda f: json.loads(f.read_text()))


def exclusions(pid: str) -> dict:
    return _load(pid, "exclusions.json", lambda f: json.loads(f.read_text()))


def weekly(pid: str, slug: str, start: date | None = None, end: date | None = None) -> list[dict]:
    w = _load(pid, "weekly.parquet", pd.read_parquet)
    rows = w[w["slug"] == slug]
    if rows.empty:
        raise NoPartnerData(f"{pid}: no unit {slug}")
    if start:
        rows = rows[rows["week"] >= pd.Timestamp(start)]
    if end:
        rows = rows[rows["week"] <= pd.Timestamp(end)]
    out = rows.drop(columns=["slug"]).sort_values("week").copy()
    out["week"] = out["week"].dt.strftime("%Y-%m-%d")
    for c in ("harmonized", "lo", "hi"):
        out[c] = out[c].round(2)
    return out.to_dict(orient="records")


def history(pid: str, slug: str) -> list[dict]:
    h = _load(pid, "history.parquet", pd.read_parquet)
    rows = h[h["slug"] == slug].sort_values("date").copy()
    rows["date"] = rows["date"].dt.strftime("%Y-%m-%d")
    return rows.drop(columns=["slug"]).to_dict(orient="records")
