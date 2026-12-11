"""Train a partner's risk model on its cleaned record, then score today with it.

Run weekly (deploy/refresh.sh, Sundays) and whenever exclusions change a lot: new
exclusions take effect in the record at the next daily scoring, and in the model at
the next training. Small enough for the server (one country, about 300k training rows).

    python -m odlar.partners.build conaf
"""

from __future__ import annotations

import argparse
import json
import time
from datetime import UTC, date, datetime

import pandas as pd

from odlar import partners
from odlar.partners import forecast_errors as FE
from odlar.partners import model as M
from odlar.partners import refresh as R
from odlar.partners.data import log, prepare
from odlar.partners.features import _smooth_norm


def run(partner_id: str, end: date | None = None) -> dict:
    t0 = time.time()
    p = partners.get(partner_id)
    prep = prepare(p, end, t0=t0)
    rows = M.training_rows(prep.panel, prep.unit_ids, prep.end)
    errors = p.root / "forecast_errors.parquet"
    forecast_like = errors.exists()
    if forecast_like:
        # train on forecast-like weather: observed next 7 days + real forecast errors
        t90 = _smooth_norm(prep.panel[prep.panel["date"] <= prep.end], "tmax", 0.9)
        rows = FE.forecast_like(rows, prep.weather, FE.pool(pd.read_parquet(errors)), t90, seed=0)
    log(f"training on {len(rows):,} rows of {len(prep.unit_ids)} units"
        f"{', forecast-like weather' if forecast_like else ''}", t0)
    models = M.fit(rows)
    validation = p.root / "validation.json"
    meta = {"version": M.VERSION, "partner": p.id, "trained_at": datetime.now(UTC).isoformat(timespec="seconds"),
            "trained_through": (prep.end - pd.Timedelta(days=M.F.HORIZON)).date().isoformat(),
            "rows": len(rows), "units": len(prep.unit_ids), "forecast_like_training": forecast_like,
            "exclusions": sorted(int(i) for i in prep.removed["exclusion"].unique()),
            "excluded_detections": len(prep.removed),
            "components": {k: {"features": v[0], "params": v[1], "extreme": v[2]} for k, v in M.COMPONENTS.items()},
            "validation": json.loads(validation.read_text()) if validation.exists() else None}
    M.save(models, meta, p.model_dir)
    log(f"model saved to {p.model_dir}", t0)
    return R.write_store(p, prep, M.load(p.model_dir), t0)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("partner", nargs="+")
    ap.add_argument("--end", type=date.fromisoformat, default=None)
    a = ap.parse_args()
    for name in a.partner:
        run(name, a.end)


if __name__ == "__main__":
    main()
