"""Partner models: a partner's own country, its own reviewed exclusions, its own risk model.

A partner dashboard (conaf.odlar.app) gets data that odlar.app does not change for:

* **exclusions** the partner reviewed (a smelter, a mine, a false detection on one day)
  are taken out of its record (``exclusions``);
* a **risk model** trained on that cleaned record, on the partner's country only, and
  validated season by season against the partner's own method (``model``, ``build``);
* a **daily scoring** after the worldwide refresh (``refresh``) that writes what the
  partner's dashboard reads, under ``artifacts/partners/<id>/``.

Nothing here writes to a batch's store: odlar.app's record and risk stay as they are.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from odlar.config import ARTIFACTS_DIR, BATCHES


@dataclass(frozen=True)
class Partner:
    id: str
    batch: str
    country: str
    # units left out of the model and its scores (e.g. islands far from the mainland)
    skip: tuple[str, ...] = ()

    @property
    def root(self) -> Path:
        return ARTIFACTS_DIR / "partners" / self.id

    @property
    def model_dir(self) -> Path:
        return self.root / "models"

    @property
    def store_dir(self) -> Path:
        return self.root / "store"

    @property
    def exclusions_file(self) -> Path:
        """Approved exclusions, exported from the gateway (``php artisan odlar:partner-exclusions``)."""
        return self.root / "exclusions.json"

    @property
    def source(self):
        return BATCHES[self.batch]


PARTNERS = {
    "conaf": Partner("conaf", batch="south_america_2", country="cl", skip=("cl-easter-island",)),
}


def get(partner_id: str) -> Partner:
    try:
        return PARTNERS[partner_id]
    except KeyError as exc:
        raise KeyError(f"unknown partner {partner_id!r}") from exc
