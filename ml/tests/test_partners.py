"""Partner exclusions, the cleaned weekly record and the partner endpoints."""

import json

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from odlar import partners
from odlar.partners import exclusions as X
from odlar.partners import serve
from odlar.partners.data import masked_weekly


def _hot(rows):
    return pd.DataFrame(rows, columns=["lat", "lon", "acq_date", "satellite", "region_id"]).assign(
        acq_date=lambda d: pd.to_datetime(d["acq_date"]))


def test_match_all_dates_and_one_day():
    hot = _hot([
        (-34.105, -70.455, "2026-03-01", "N", 1),  # smelter, any date
        (-34.110, -70.450, "2019-01-05", "N", 1),  # smelter, years ago
        (-34.200, -70.455, "2026-03-01", "N", 1),  # 10 km south: outside
        (-33.000, -71.000, "2026-02-02", "N", 2),  # the reported day
        (-33.000, -71.000, "2026-02-03", "N", 2),  # same place, next day: kept
    ])
    ex = [X.Exclusion(1, -34.105, -70.455, 3.0, "all"), X.Exclusion(2, -33.0, -71.0, 1.0, "day", "2026-02-02")]
    assert X.match(hot, ex).tolist() == [1, 1, 0, 2, 0]
    assert X.match(hot, []).tolist() == [0] * 5


def test_exclusion_validation():
    with pytest.raises(ValueError):
        X.Exclusion(1, 0, 0, 1.0, "day")  # a one-day exclusion needs its date
    with pytest.raises(ValueError):
        X.Exclusion(1, 0, 0, 50.0, "all")  # no county-sized holes in the record
    with pytest.raises(ValueError):
        X.Exclusion(1, 0, 0, 1.0, "sometimes")


def test_masked_weekly_takes_out_only_excluded_detections():
    w = pd.DataFrame({
        "region_id": [1, 1], "week": pd.to_datetime(["2010-03-01", "2026-03-02"]),
        "harmonized": [40.0, 10.0], "lo": [30.0, 10.0], "hi": [50.0, 10.0], "method": ["qm", "viirs_snpp"],
        "modis_t": [6, 1], "modis_a": [4, 1], "viirs_n": [0, 10], "viirs_j1": [0, 10], "viirs_j2": [0, 0],
        "modis": [10, 2], "viirs": [0, 20], "frp_modis": [0.0, 0.0], "frp_viirs": [0.0, 0.0], "naive": [10, 20]})
    removed = _hot([(-34.1, -70.4, "2010-03-03", "T", 1), (-34.1, -70.4, "2010-03-04", "A", 1),
                    (-34.1, -70.4, "2026-03-03", "N", 1), (-34.1, -70.4, "2026-03-04", "J1", 1)])
    m = masked_weekly(w, removed)
    # 2010: MODIS week, 2 of 10 MODIS detections out -> harmonized and range shrink by 20 %
    assert m.loc[0, ["modis_t", "modis_a", "modis", "naive"]].tolist() == [5, 3, 8, 8]
    assert np.allclose(m.loc[0, ["harmonized", "lo", "hi"]].astype(float), [32.0, 24.0, 40.0])
    # 2026: VIIRS week, 2 of 20 VIIRS detections out -> 10 % less
    assert m.loc[1, ["viirs_n", "viirs_j1", "viirs", "naive"]].tolist() == [9, 9, 18, 18]
    assert np.isclose(m.loc[1, "harmonized"], 9.0)
    assert masked_weekly(w, removed.iloc[:0]).equals(w)


@pytest.fixture
def partner_store(tmp_path, monkeypatch):
    p = partners.Partner("test", batch="caucasus", country="az")
    monkeypatch.setitem(partners.PARTNERS, "test", p)
    monkeypatch.setattr(partners.Partner, "root", property(lambda self: tmp_path / "partners" / self.id))
    s = p.store_dir
    s.mkdir(parents=True)
    (s / "risk.json").write_text(json.dumps({"partner": "test", "as_of": "2026-12-10", "units": [
        {"slug": "az-x", "probability": 0.7, "level": "high", "extreme": 0.4, "extreme_alarm": True}]}))
    (s / "exclusions.json").write_text(json.dumps({"partner": "test", "exclusions": []}))
    pd.DataFrame({"slug": ["az-x", "az-x"], "week": pd.to_datetime(["2026-11-30", "2026-12-07"]),
                  "harmonized": [1.234, 2.0], "lo": [1.0, 2.0], "hi": [1.5, 2.0]}).to_parquet(s / "weekly.parquet")
    pd.DataFrame({"date": pd.to_datetime(["2026-12-10"]), "slug": ["az-x"], "probability": [0.7], "extreme": [0.4],
                  "expected7": [3.0]}).to_parquet(s / "history.parquet")
    serve._cache.clear()
    return p


def test_partner_endpoints(partner_store):
    from odlar.api.main import app
    c = TestClient(app)
    assert c.get("/partners/test/risk").json()["units"][0]["extreme_alarm"] is True
    rows = c.get("/partners/test/series/az-x/weekly", params={"start": "2026-12-01"}).json()
    assert rows == [{"week": "2026-12-07", "harmonized": 2.0, "lo": 2.0, "hi": 2.0}]
    assert c.get("/partners/test/series/az-x/weekly").json()[0]["harmonized"] == 1.23
    assert c.get("/partners/test/history/az-x").json()[0]["date"] == "2026-12-10"
    assert c.get("/partners/test/series/az-nope/weekly").status_code == 404
    assert c.get("/partners/nobody/risk").status_code == 404
    assert c.get("/partners/test/exclusions").json() == {"partner": "test", "exclusions": []}
