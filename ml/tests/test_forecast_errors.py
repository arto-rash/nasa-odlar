import numpy as np
import pandas as pd

from odlar.partners import forecast_errors as FE


def _weather(days=40, rid=1):
    d = pd.date_range("2025-01-01", periods=days)
    return pd.DataFrame({"region_id": rid, "date": d, "tmax": 25.0, "rh": 40.0, "wind": 3.0, "precip": 0.0})


def _issued(tmp_path, rid=1, issues=("2025-01-05", "2025-01-06"), bias=(-2.0, 10.0, -1.0, 2.0)):
    rows = []
    for iss in pd.to_datetime(list(issues)):
        for k in range(1, 8):
            rows.append({"date": iss + pd.Timedelta(days=k), "lead": k, "region_id": rid, "n": 24,
                         "tmax": 25 + bias[0], "tmean": 18.0, "rh": 40 + bias[1], "wind": 3 + bias[2], "precip": bias[3]})
    pd.DataFrame(rows).to_parquet(tmp_path / f"{rid}.parquet")
    return tmp_path


def test_errors_keep_only_complete_weeks(tmp_path):
    e = FE.make_errors(_issued(tmp_path), _weather())
    assert set(e["lead"]) == set(range(1, 8))
    assert len(e) == 14
    assert np.allclose(e["e_tmax"], -2.0) and np.allclose(e["e_rh"], 10.0)
    blocks = FE.pool(e)
    assert blocks[1].shape == (2, 7, 4)


def test_forecast_like_rebuilds_forecast_features(tmp_path):
    blocks = FE.pool(FE.make_errors(_issued(tmp_path), _weather()))
    w = _weather()
    rows = pd.DataFrame({"region_id": [1, 1, 2], "date": pd.to_datetime(["2025-01-10", "2025-01-12", "2025-01-10"]),
                         "fc_tmax": 25.0, "fc_rh_min": 40.0, "fc_wind_max": 3.0, "fc_precip": 0.0, "fc_vpd_max": 1.9,
                         "fc_dry_days": 7.0, "hot_days_fc": 0.0, "fc_tmax_anom": 1.0, "fc_rh_anom": 0.0,
                         "fc_vpd_anom": 0.0, "nb_fc_tmax_anom": 0.5})
    t90 = pd.Series(30.0, index=pd.MultiIndex.from_product([[1, 2], range(1, 366)]))
    out = FE.forecast_like(rows, w, blocks, t90, seed=0)
    first = out.iloc[0]
    assert first["fc_tmax"] == 23.0 and first["fc_rh_min"] == 50.0 and first["fc_wind_max"] == 2.0
    assert first["fc_precip"] == 14.0 and first["fc_dry_days"] == 0.0
    assert first["fc_tmax_anom"] == -1.0 and first["nb_fc_tmax_anom"] == -1.5  # shifted by the same -2 °C
    # a province with no errors is left as it was
    assert out.iloc[2]["fc_tmax"] == 25.0 and out.iloc[2]["fc_tmax_anom"] == 1.0
    # the input is not modified
    assert rows.iloc[0]["fc_tmax"] == 25.0
