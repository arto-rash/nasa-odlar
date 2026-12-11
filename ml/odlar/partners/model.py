"""The partner risk model: what it is made of, fitting, saving and scoring.

Chosen by the season-by-season backtest (odlar.validation.partner_experiments), on the
partner's country only, its exclusions taken out:

* **busy-week probability** (``probability``): the mean of two calibrated LightGBM
  classifiers of "the next 7 days above the busy-week line": the worldwide model's
  features (``base``) and the same plus forecast anomalies, the country's and the
  neighbouring units' activity (``nb``). Averaging the two beat each alone in both
  halves of the 14 test seasons.
* **extreme-week probability** (``extreme``): a classifier trained only on weeks more
  than 3× the busy-week line (``ext``). Replayed with the forecasts actually issued
  (Nov–Apr 2024-25 and 2025-26, odlar.validation.partner_forecast_replay) it caught
  62 % of the weeks 10× normal against 30 % for the average of past years, with the
  same number of alerts. (With observed weather in place of the forecast, the 14-season
  backtest gives 76 %: that assumes a perfect forecast and is not quoted.)
* **expected detections** (``expected7``): the ``base`` model's count regressor.

Since conaf-2026.12.2 the weekly training uses forecast-like weather when the partner has
a forecast-error archive (odlar.partners.forecast_errors): each training row's next-7-day
weather is the observed weather plus a real forecast error. Over 14 seasons with real
error blocks this beat training on observed weather in 13 of 14 seasons (busy weeks
caught 43 % vs 42 %, activity in alerted weeks 59 % vs 51 %), and held with the forecasts
actually issued in 2024-26 (odlar.validation.partner_improve).
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import lightgbm as lgb
import numpy as np
import pandas as pd

from odlar.config import risk_level
from odlar.model import features as F
from odlar.model import train
from odlar.partners.features import EXTRA_CTRY, EXTRA_FC, EXTRA_NB

BIG = dict(n_estimators=700, learning_rate=0.03, num_leaves=63, min_child_samples=100)
EXTREME_FACTOR = 3.0
NB_FEATURES = list(F.FEATURES) + EXTRA_FC + EXTRA_CTRY + EXTRA_NB
COMPONENTS = {
    # name: (features, classifier params over train.CLF_PARAMS, extreme target?)
    "base": (list(F.FEATURES), {}, False),
    "nb": (NB_FEATURES, BIG, False),
    "ext": (NB_FEATURES, BIG, True),
}
VERSION = "conaf-2026.12.2"


def training_rows(panel: pd.DataFrame, unit_ids: set, until: pd.Timestamp) -> pd.DataFrame:
    """Labelled rows of the partner's units whose 7-day window ends by ``until``, every
    second day (neighbouring days are nearly the same row)."""
    t = panel[panel["region_id"].isin(unit_ids) & (panel["date"] <= until - pd.Timedelta(days=F.HORIZON))
              & (panel["date"].dt.day_of_year % 2 == 0)]
    return t[t["target_event"].notna()]


def with_target(rows: pd.DataFrame, extreme: bool) -> pd.DataFrame:
    if not extreme:
        return rows
    big = (rows["target_sum7"] > EXTREME_FACTOR * rows["threshold7"]).astype(float)
    return rows.assign(target_event=big.where(rows["target_sum7"].notna()))


def fit(rows: pd.DataFrame) -> dict[str, train.ShortModel]:
    out = {}
    for name, (feats, params, extreme) in COMPONENTS.items():
        out[name] = train.fit_short(with_target(rows, extreme), features=feats, clf_params=params)
    return out


def save(models: dict[str, train.ShortModel], meta: dict, model_dir: Path) -> None:
    tmp = model_dir.with_name(model_dir.name + ".new")
    tmp.mkdir(parents=True, exist_ok=True)
    for name, m in models.items():
        m.clf.booster_.save_model(str(tmp / f"{name}_clf.txt"))
        m.reg.booster_.save_model(str(tmp / f"{name}_reg.txt"))
        (tmp / f"{name}.json").write_text(json.dumps({"features": m.features, "iso_x": m.iso_x.tolist(),
                                                      "iso_y": m.iso_y.tolist()}))
    (tmp / "meta.json").write_text(json.dumps(meta, indent=1, default=str))
    old = model_dir.with_name(model_dir.name + ".old")
    if model_dir.exists():
        model_dir.rename(old)
    tmp.rename(model_dir)
    if old.exists():
        for f in old.iterdir():
            f.unlink()
        old.rmdir()


@dataclass
class Component:
    clf: lgb.Booster
    reg: lgb.Booster
    features: list[str]
    iso_x: np.ndarray
    iso_y: np.ndarray

    def proba(self, X: pd.DataFrame) -> np.ndarray:
        return np.clip(np.interp(self.clf.predict(X[self.features]), self.iso_x, self.iso_y), 0, 1)

    def expected(self, X: pd.DataFrame) -> np.ndarray:
        return np.maximum(self.reg.predict(X[self.features]), 0)


@dataclass
class PartnerModel:
    parts: dict[str, Component]
    meta: dict

    def score(self, rows: pd.DataFrame) -> pd.DataFrame:
        p = (self.parts["base"].proba(rows) + self.parts["nb"].proba(rows)) / 2
        out = rows[["region_id", "date", "threshold7", "clim_next7", "lag7"]].copy()
        out["probability"] = p.round(4)
        out["level"] = [risk_level(v) for v in p]
        out["extreme"] = self.parts["ext"].proba(rows).round(4)
        out["expected7"] = self.parts["base"].expected(rows).round(2)
        return out


def load(model_dir: Path) -> PartnerModel:
    parts = {}
    for name in COMPONENTS:
        cal = json.loads((model_dir / f"{name}.json").read_text())
        parts[name] = Component(clf=lgb.Booster(model_file=str(model_dir / f"{name}_clf.txt")),
                                reg=lgb.Booster(model_file=str(model_dir / f"{name}_reg.txt")),
                                features=cal["features"], iso_x=np.asarray(cal["iso_x"]), iso_y=np.asarray(cal["iso_y"]))
    return PartnerModel(parts=parts, meta=json.loads((model_dir / "meta.json").read_text()))
