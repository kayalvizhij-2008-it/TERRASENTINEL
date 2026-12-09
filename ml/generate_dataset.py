"""Regenerate the synthetic demonstration CSVs in ``datasets/``.

Usage (from the repository root):

    python ml/generate_dataset.py

The CSVs are produced by ``backend/app/ml/synthetic.py`` — the same module that
seeds the database — so the files and the running app can never diverge.
Everything written here is SAMPLE DATA and is labelled as such in
``datasets/README.md``.
"""

from __future__ import annotations

import csv
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
BACKEND = REPO_ROOT / "backend"
sys.path.insert(0, str(BACKEND))

from app.ml.synthetic import generate  # noqa: E402  (path set above)
from app.ml.thresholds import PARAMETER_KEYS  # noqa: E402

DATASETS = REPO_ROOT / "datasets"


def main() -> None:
    DATASETS.mkdir(exist_ok=True)
    data = generate()

    readings_path = DATASETS / "water_quality_readings_synthetic.csv"
    with readings_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            [
                "location_name",
                "recorded_at",
                *PARAMETER_KEYS,
                "data_source",
            ]
        )
        for row in data["readings"]:
            writer.writerow(
                [
                    row["location_name"],
                    row["recorded_at"].isoformat(),
                    *[row[key] for key in PARAMETER_KEYS],
                    row["data_source"],
                ]
            )

    locations_path = DATASETS / "monitoring_locations_synthetic.csv"
    with locations_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["name", "region", "type", "lat", "lon", "description"])
        for row in data["locations"]:
            writer.writerow(
                [
                    row["name"],
                    row["region"],
                    row["type"],
                    row["lat"],
                    row["lon"],
                    row["description"],
                ]
            )

    reports_path = DATASETS / "community_reports_synthetic.csv"
    with reports_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            [
                "location_name",
                "lat",
                "lon",
                "category",
                "severity",
                "description",
                "status",
                "reporter_name",
                "created_at",
                "updated_at",
            ]
        )
        for row in data["reports"]:
            writer.writerow(
                [
                    row["location_name"],
                    row["lat"],
                    row["lon"],
                    row["category"],
                    row["severity"],
                    row["description"],
                    row["status"],
                    row["reporter_name"],
                    row["created_at"].isoformat(),
                    row["updated_at"].isoformat(),
                ]
            )

    print(f"Wrote {readings_path.relative_to(REPO_ROOT)} ({len(data['readings'])} rows)")
    print(f"Wrote {locations_path.relative_to(REPO_ROOT)} ({len(data['locations'])} rows)")
    print(f"Wrote {reports_path.relative_to(REPO_ROOT)} ({len(data['reports'])} rows)")


if __name__ == "__main__":
    main()
