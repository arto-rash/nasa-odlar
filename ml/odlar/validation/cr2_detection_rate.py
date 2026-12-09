"""Detection rate of CONAF-recorded fires in the ODLAR satellite record (Chile).

Reference: CR2 / PANGAEA Fire Scars database (Miranda et al. 2022, CC-BY-4.0,
https://doi.org/10.1594/PANGAEA.941127). Its summary table lists every CONAF fire
>= 10 ha from July 1984 to June 2018 with ignition date, ignition point, CONAF burned
area and, for the 8,153 fires whose Landsat scar could be mapped, the scar's bounding
box. There is no cause field and no fire below 10 ha.

ODLAR side: the same FIRMS archive the pipeline builds from (ml/data/cache/
firms_country_pq/<sensor>/<year>_Chile.parquet), after ODLAR's quality filter
(type == 0, MODIS confidence >= 30, VIIRS confidence > 30).

A fire counts as detected if a detection lies within D km of the CONAF ignition point
(or, for "scar", inside the Landsat scar bounding box grown by 1 km) and its date is
inside a window around ignition. A false-match baseline repeats the test with every
fire's date shifted by +-365 days.

Usage:
  python -I cr2_detection_rate.py <cr2_summary.csv> <firms_country_pq dir> <out dir>
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.spatial import cKDTree

KM_LAT = 110.574
KM_LON = 111.320
SIZE_BINS = [10, 50, 200, 1000, np.inf]
SIZE_LABELS = ["10-50 ha", "50-200 ha", "200-1000 ha", ">1000 ha"]
START = pd.Timestamp("2000-11-01")  # MODIS Terra science data begins
END = pd.Timestamp("2018-06-30")    # end of the CR2 record
VIIRS_START = pd.Timestamp("2012-01-20")
SENSOR_DIRS = {"modis": "MODIS", "viirs-snpp": "VIIRS", "viirs-jpss1": "VIIRS"}


def xy(lat, lon):
    lat = np.asarray(lat, float)
    lon = np.asarray(lon, float)
    return np.column_stack([lon * KM_LON * np.cos(np.radians(lat)), lat * KM_LAT])


def load_detections(pq_dir: Path) -> pd.DataFrame:
    frames = []
    for sub in SENSOR_DIRS:
        for year in range(2000, 2019):
            f = pq_dir / sub / f"{year}_Chile.parquet"
            if f.exists():
                d = pd.read_parquet(f, columns=["sensor", "acq_date", "lat", "lon", "confidence", "type"])
                d["product"] = sub
                frames.append(d)
    det = pd.concat(frames, ignore_index=True)
    keep = det["type"] == 0
    keep &= ~((det["sensor"] == "MODIS") & (det["confidence"] < 30))
    keep &= ~((det["sensor"] == "VIIRS") & (det["confidence"] <= 30))
    det = det[keep & (det["acq_date"] <= END + pd.Timedelta(days=400))].reset_index(drop=True)
    det["day"] = (det["acq_date"] - pd.Timestamp("1970-01-01")).dt.days.astype(int)
    return det


def load_fires(csv: Path) -> pd.DataFrame:
    f = pd.read_csv(csv)
    f = f.rename(columns={"Area_CONAF [ha]": "area_ha", "Latitude [°]": "lat", "Longitude [°]": "lon",
                          "NorthBoundLatitude [°]": "n", "SouthBoundLatitude [°]": "s",
                          "WestBoundLongitude [°]": "w", "EastBoundLongitude [°]": "e"})
    f["ign"] = pd.to_datetime(f["IgnitionDate_CONAF"], errors="coerce")
    f["ctrl"] = pd.to_datetime(f["ControlDate_CONAF"], errors="coerce")
    f = f[(f["ign"] >= START) & (f["ign"] <= END)].dropna(subset=["lat", "lon"]).reset_index(drop=True)
    f["day"] = (f["ign"] - pd.Timestamp("1970-01-01")).dt.days.astype(int)
    dur = (f["ctrl"] - f["ign"]).dt.days
    f["ctrl_days"] = dur.where(dur.between(0, 120), 0).fillna(0).astype(int)
    f["size"] = pd.cut(f["area_ha"], SIZE_BINS, labels=SIZE_LABELS, right=False)
    f["period"] = np.where(f["ign"] < VIIRS_START, "2001-2011 MODIS only", "2012-2018 MODIS+VIIRS")
    f["has_scar"] = f["FireScar"].eq(1) & f[["n", "s", "w", "e"]].notna().all(axis=1)
    return f


def match(fires, det, tree, mode, dist_km, lo, hi, shift=0, sensors=None):
    """Boolean array: fire has a matching detection."""
    fxy = xy(fires["lat"], fires["lon"])
    days = det["day"].to_numpy()
    dlat = det["lat"].to_numpy()
    dlon = det["lon"].to_numpy()
    okay = np.ones(len(det), bool) if sensors is None else det["sensor"].isin(sensors).to_numpy()
    fday = fires["day"].to_numpy() + shift
    if hi == "ctrl":
        his = np.maximum(3, fires["ctrl_days"].to_numpy() + 1)
    else:
        his = np.full(len(fires), hi)
    out = np.zeros(len(fires), bool)
    if mode == "point":
        cands = tree.query_ball_point(fxy, r=dist_km)
        for i, c in enumerate(cands):
            if c:
                c = np.asarray(c)
                dd = days[c] - fday[i]
                out[i] = bool(np.any(okay[c] & (dd >= lo) & (dd <= his[i])))
        return out
    # scar bounding box grown by 1 km
    n, s, w, e = (fires[k].to_numpy() for k in ("n", "s", "w", "e"))
    has = fires["has_scar"].to_numpy()
    for i in np.flatnonzero(has):
        latc = (n[i] + s[i]) / 2
        pad_lat = 1.0 / KM_LAT
        pad_lon = 1.0 / (KM_LON * np.cos(np.radians(latc)))
        cxy = xy([latc], [(w[i] + e[i]) / 2])[0]
        half = np.hypot((e[i] - w[i]) / 2 * KM_LON * np.cos(np.radians(latc)), (n[i] - s[i]) / 2 * KM_LAT) + 1.5
        c = tree.query_ball_point(cxy, r=half)
        if not c:
            continue
        c = np.asarray(c)
        inside = (dlat[c] <= n[i] + pad_lat) & (dlat[c] >= s[i] - pad_lat) & \
                 (dlon[c] >= w[i] - pad_lon) & (dlon[c] <= e[i] + pad_lon)
        dd = days[c] - fday[i]
        out[i] = bool(np.any(okay[c] & inside & (dd >= lo) & (dd <= his[i])))
    return out


def summarise(fires, hit, base, mask=None):
    f = fires if mask is None else fires[mask]
    h = hit if mask is None else hit[mask]
    b = base if mask is None else base[mask]
    n = len(f)
    if n == 0:
        return {"fires": 0}
    area = f["area_ha"].to_numpy()
    return {
        "fires": int(n),
        "detected": int(h.sum()),
        "rate": round(float(h.mean()), 4),
        "area_ha": round(float(area.sum()), 1),
        "area_detected_ha": round(float(area[h].sum()), 1),
        "area_weighted_rate": round(float(area[h].sum() / area.sum()), 4),
        "false_match_baseline": round(float(b.mean()), 4),
    }


def breakdown(fires, hit, base):
    res = {"all": summarise(fires, hit, base)}
    groups = {
        "size": "size", "period": "period", "region": "Region_CONAF", "season": "FireSeason",
    }
    for name, col in groups.items():
        res[f"by_{name}"] = {str(k): summarise(fires, hit, base, (fires[col] == k).to_numpy())
                             for k in sorted(fires[col].dropna().unique(), key=str)}
    for reg in ("BioBio", "Valparaiso"):
        m = (fires["Region_CONAF"] == reg).to_numpy()
        res[f"{reg}_by_size"] = {s: summarise(fires, hit, base, m & (fires["size"] == s).to_numpy())
                                 for s in SIZE_LABELS}
        res[f"{reg}_by_period"] = {p: summarise(fires, hit, base, m & (fires["period"] == p).to_numpy())
                                   for p in sorted(fires["period"].unique())}
    res["period_by_size"] = {p: {s: summarise(fires, hit, base, ((fires["period"] == p) & (fires["size"] == s)).to_numpy())
                                 for s in SIZE_LABELS} for p in sorted(fires["period"].unique())}
    return res


def main(csv, pq_dir, out_dir):
    out_dir = Path(out_dir)
    fires = load_fires(Path(csv))
    det = load_detections(Path(pq_dir))
    tree = cKDTree(xy(det["lat"], det["lon"]))
    print(f"fires {len(fires)} (scars {int(fires['has_scar'].sum())}), detections {len(det)}")

    sensor_years = (det.assign(y=det["acq_date"].dt.year).groupby(["product", "y"]).size()
                    .unstack(0).fillna(0).astype(int))
    configs = {}
    hits = {}
    for mode, dists in (("point", (1, 2, 3)), ("scar", (None,))):
        for d in dists:
            for lo, hi in ((-1, 3), (-1, 7), (-1, "ctrl")):
                key = f"{mode}{'' if d is None else f'_{d}km'}_win{lo}..{'+' + str(hi) if hi != 'ctrl' else 'ctrl'}"
                hit = match(fires, det, tree, mode, d or 0, lo, hi)
                base = (match(fires, det, tree, mode, d or 0, lo, hi, shift=365).astype(float)
                        + match(fires, det, tree, mode, d or 0, lo, hi, shift=-365)) / 2
                hits[key] = (hit, base)
                configs[key] = breakdown(fires, hit, base)
                print(key, configs[key]["all"]["rate"], configs[key]["all"]["area_weighted_rate"],
                      configs[key]["all"]["false_match_baseline"])

    # Combined: point within 2 km OR inside scar box (scar box only exists for mapped fires)
    for lo_hi in ("-1..+3", "-1..+7"):
        p, pb = hits[f"point_2km_win{lo_hi}"]
        s, sb = hits[f"scar_win{lo_hi}"]
        key = f"point2km_or_scar_win{lo_hi}"
        configs[key] = breakdown(fires, p | s, np.maximum(pb, sb))
        print(key, configs[key]["all"]["rate"], configs[key]["all"]["area_weighted_rate"],
              configs[key]["all"]["false_match_baseline"])

    # MODIS-only matching over the VIIRS years, to show what VIIRS adds
    v = fires["period"].str.startswith("2012").to_numpy()
    sub = fires[v].reset_index(drop=True)
    hm = match(sub, det, tree, "point", 2, -1, 3, sensors=["MODIS"])
    hb = (match(sub, det, tree, "point", 2, -1, 3, shift=365, sensors=["MODIS"]).astype(float)
          + match(sub, det, tree, "point", 2, -1, 3, shift=-365, sensors=["MODIS"])) / 2
    modis_only_2012 = {"all": summarise(sub, hm, hb),
                       "by_size": {s: summarise(sub, hm, hb, (sub["size"] == s).to_numpy()) for s in SIZE_LABELS}}

    result = {
        "source": {
            "name": "Fire Scars: remotely sensed historical burned area and fire severity in Chile between 1984-2018",
            "doi": "https://doi.org/10.1594/PANGAEA.941127",
            "file": "FireScar_CL_Summary_1985-2018.xlsx",
            "license": "CC-BY-4.0",
            "notes": "CONAF records >= 10 ha only; no cause field; Biobio = CONAF historical region incl. Nuble",
        },
        "fires_in_overlap": int(len(fires)),
        "fires_with_scar_bbox": int(fires["has_scar"].sum()),
        "overlap": [str(START.date()), str(END.date())],
        "odlar_detections_used": int(len(det)),
        "detections_by_product_year": {str(k): v for k, v in sensor_years.to_dict().items()},
        "modis_only_matching_2012_2018_point2km_win-1..+3": modis_only_2012,
        "configs": configs,
    }
    (out_dir / "cr2_results.json").write_text(json.dumps(result, indent=1, default=str))
    print("wrote", out_dir / "cr2_results.json")


if __name__ == "__main__":
    main(*sys.argv[1:4])
