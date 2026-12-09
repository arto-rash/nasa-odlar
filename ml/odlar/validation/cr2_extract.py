"""Convert the CR2 / PANGAEA Fire Scars summary workbook to CSV.

Source: Miranda et al. (2022), Fire Scars: remotely sensed historical burned area and
fire severity in Chile between 1984-2018, PANGAEA, https://doi.org/10.1594/PANGAEA.941127
(CC-BY-4.0). File: FireScar_CL_Summary_1985-2018.xlsx.

Needs openpyxl (the ml venv does not ship it), so run with any Python that has
pandas + openpyxl, isolated:  python -I cr2_extract.py <summary.xlsx> <out.csv>
"""
import sys

import pandas as pd


def main(src: str, dst: str) -> None:
    df = pd.read_excel(src, sheet_name="Fire_Summary")
    df.to_csv(dst, index=False)
    print(f"{len(df)} rows -> {dst}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
