"""Features the partner models add to the worldwide feature panel (odlar.model.features).

  fc_tmax_anom, fc_vpd_anom, fc_rh_anom   the coming week's weather against the normal for
                                          that place and time of year
  hot_days_fc                             coming days with tmax at or above the place's 90th percentile
  ctry_anom7, ctry_anom30                 the whole country's recent activity against its normal
  nb_lag7, nb_anom7, nb_lag30,            the same signals in the surrounding units (within 200 km,
  nb_fc_tmax_anom                         weighted by 1/distance)

Normals come from the days before ``before`` only, so a backtest sees nothing of the
season it scores.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from odlar.model import features as F

EXTRA_FC = ["fc_tmax_anom", "fc_vpd_anom", "fc_rh_anom", "hot_days_fc"]
EXTRA_CTRY = ["ctry_anom7", "ctry_anom30"]
EXTRA_NB = ["nb_lag7", "nb_anom7", "nb_lag30", "nb_fc_tmax_anom"]


def _smooth_norm(df: pd.DataFrame, col: str, q: float | None = None) -> pd.Series:
    """Per region × day of year: mean (or quantile q) of ``col``, smoothed over ±7 days."""
    g = df.groupby(["region_id", df["date"].dt.day_of_year.clip(upper=365)])[col]
    m = (g.quantile(q) if q is not None else g.mean()).unstack()
    m = m.reindex(columns=range(1, 366)).interpolate(axis=1, limit_direction="both")
    ext = pd.concat([m.iloc[:, -7:], m, m.iloc[:, :7]], axis=1)
    sm = ext.T.rolling(15, center=True, min_periods=1).mean().T.iloc[:, 7:-7]
    sm.columns = range(1, 366)
    return sm.stack()


def add_extras(p: pd.DataFrame, before: pd.Timestamp, target_ids: set) -> pd.DataFrame:
    hist = p[p["date"] < before]
    doy_mid = ((p["date"].dt.day_of_year + 3) % 365) + 1  # middle of the next 7 days
    idx = pd.MultiIndex.from_arrays([p["region_id"], doy_mid])
    for col, fc, name in (("tmax", "fc_tmax", "fc_tmax_anom"), ("vpd", "fc_vpd_max", "fc_vpd_anom"), ("rh", "fc_rh_min", "fc_rh_anom")):
        p[name] = p[fc].to_numpy() - _smooth_norm(hist, col).reindex(idx).to_numpy()
    t90 = _smooth_norm(hist, "tmax", 0.9).reindex(pd.MultiIndex.from_arrays([p["region_id"], p["date"].dt.day_of_year.clip(upper=365)])).to_numpy()
    hot = (p["tmax"].to_numpy() >= t90).astype(float)
    p["hot_days_fc"] = F._fwd(pd.Series(hot, index=p.index), p["region_id"], F.HORIZON, "sum")
    c = p[p["region_id"].isin(target_ids)].groupby("date")[["lag7", "lag30", "clim_this7", "clim_30_back"]].sum()
    p["ctry_anom7"] = p["date"].map((c["lag7"] + 1) / (c["clim_this7"] + 1))
    p["ctry_anom30"] = p["date"].map((c["lag30"] + 1) / (c["clim_30_back"] + 1))
    return p


def add_neighbours(p: pd.DataFrame, regions: pd.DataFrame, km: float = 200.0) -> pd.DataFrame:
    """Activity of the other units within ``km`` (centroid distance), weighted by 1/distance."""
    reg = regions[regions["region_id"].isin(p["region_id"].unique())].set_index("region_id")
    ids = reg.index.to_numpy()
    la, lo = np.radians(reg["lat"].to_numpy()), np.radians(reg["lon"].to_numpy())
    d = 6371 * np.arccos(np.clip(np.sin(la)[:, None] * np.sin(la) + np.cos(la)[:, None] * np.cos(la) * np.cos(lo[:, None] - lo), -1, 1))
    w = np.where((d > 0) & (d < km), 1 / np.maximum(d, 25), 0.0)
    w = w / np.maximum(w.sum(axis=1, keepdims=True), 1e-9)
    for col, name in (("lag7", "nb_lag7"), ("anom7", "nb_anom7"), ("lag30", "nb_lag30"), ("fc_tmax_anom", "nb_fc_tmax_anom")):
        m = p.pivot_table(index="date", columns="region_id", values=col).reindex(columns=ids)
        nb = pd.DataFrame(np.nan_to_num(m.to_numpy()) @ w.T, index=m.index, columns=ids)
        p[name] = nb.stack().reindex(pd.MultiIndex.from_arrays([p["date"], p["region_id"]])).to_numpy()
    return p
