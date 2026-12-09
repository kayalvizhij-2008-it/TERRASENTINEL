"""Database seeding.

On first boot (empty ``locations`` table) the platform loads a dataset:

1. if ``WATER_QUALITY_CSV`` is set → ingest that CSV (the documented path for
   plugging in real sensor/laboratory exports, see ``datasets/README.md``);
2. otherwise → the deterministic synthetic demonstration dataset.

The seed is idempotent: it does nothing when data already exists.
"""

from __future__ import annotations

import logging
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.ml import risk as risk_mod
from app.ml import synthetic
from app.ml.thresholds import PARAMETER_KEYS
from app.models.entities import (
    EnvironmentalAlert,
    Location,
    PollutionHotspot,
    PollutionReport,
    PollutionReportEvent,
    WaterQualityReading,
)

logger = logging.getLogger(__name__)


def _utc(value):
    from datetime import timezone

    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _seed_from_csv(db: Session, path: Path) -> dict[str, int]:
    """Ingest a water-quality CSV: location_name, region, type, lat, lon,
    recorded_at, then the nine parameter columns."""
    import pandas as pd

    frame = pd.read_csv(path)
    required = {"location_name", "recorded_at", *PARAMETER_KEYS}
    missing = required - set(frame.columns)
    if missing:
        raise ValueError(f"Dataset CSV is missing columns: {sorted(missing)}")

    locations: dict[str, Location] = {}
    for _, row in frame.iterrows():
        name = str(row["location_name"]).strip()
        if name not in locations:
            location = Location(
                name=name,
                region=str(row.get("region", "") or ""),
                type=str(row.get("type", "river") or "river"),
                lat=float(row.get("lat", 0.0) or 0.0),
                lon=float(row.get("lon", 0.0) or 0.0),
                description="Imported from dataset CSV",
            )
            db.add(location)
            db.flush()
            locations[name] = location

    count = 0
    for _, row in frame.iterrows():
        recorded = pd.to_datetime(row["recorded_at"], utc=True).to_pydatetime()
        reading = WaterQualityReading(
            location_id=locations[str(row["location_name"]).strip()].id,
            recorded_at=recorded,
            data_source="import",
            source_note=f"Imported from {path.name}",
        )
        for key in PARAMETER_KEYS:
            value = row.get(key)
            setattr(reading, key, None if pd.isna(value) else float(value))
        db.add(reading)
        count += 1
        if count % 500 == 0:
            db.flush()

    _refresh_location_risk(db)
    db.commit()
    logger.info("Seeded %s readings for %s locations from %s", count, len(locations), path)
    return {"locations": len(locations), "readings": count}


def _seed_synthetic(db: Session) -> dict[str, int]:
    data = synthetic.generate()

    name_to_location: dict[str, Location] = {}
    for item in data["locations"]:
        location = Location(
            name=item["name"],
            region=item["region"],
            type=item["type"],
            lat=item["lat"],
            lon=item["lon"],
            description=item["description"],
        )
        db.add(location)
        db.flush()
        name_to_location[item["name"]] = location
    db.flush()

    for start in range(0, len(data["readings"]), 500):
        chunk = data["readings"][start : start + 500]
        db.add_all(
            [
                WaterQualityReading(
                    location_id=name_to_location[row["location_name"]].id,
                    recorded_at=row["recorded_at"],
                    ph=row["ph"],
                    turbidity_ntu=row["turbidity_ntu"],
                    dissolved_oxygen_mg_l=row["dissolved_oxygen_mg_l"],
                    conductivity_us_cm=row["conductivity_us_cm"],
                    tds_mg_l=row["tds_mg_l"],
                    bod_mg_l=row["bod_mg_l"],
                    nitrate_mg_l=row["nitrate_mg_l"],
                    phosphate_mg_l=row["phosphate_mg_l"],
                    coliform_mpn=row["coliform_mpn"],
                    data_source=row["data_source"],
                    source_note="Synthetic demonstration dataset (not measurements)",
                )
                for row in chunk
            ]
        )
        db.flush()

    name_to_hotspot: dict[str, PollutionHotspot] = {}
    for item in data["hotspots"]:
        location = name_to_location.get(item["location_name"])
        hotspot = PollutionHotspot(
            location_id=location.id if location else None,
            name=item["name"],
            region=item["region"],
            lat=item["lat"],
            lon=item["lon"],
            severity=item["severity"],
            score=item["score"],
            pollution_type=item["pollution_type"],
            status=item["status"],
            drivers=item["drivers"],
            report_count=item["report_count"],
            latest_summary=item["latest_summary"],
            last_observed_at=item["last_observed_at"],
        )
        db.add(hotspot)
        db.flush()
        name_to_hotspot[item["name"]] = hotspot

    for item in data["reports"]:
        report = PollutionReport(
            location_name=item["location_name"],
            lat=item["lat"],
            lon=item["lon"],
            category=item["category"],
            severity=item["severity"],
            description=item["description"],
            status=item["status"],
            reporter_name=item["reporter_name"],
            contact_email=item["contact_email"],
            image_path=item["image_path"],
            source=item["source"],
            created_at=item["created_at"],
            updated_at=item["updated_at"],
        )
        db.add(report)
        db.flush()
        db.add(
            PollutionReportEvent(
                report_id=report.id,
                status="open",
                note="Report submitted through the community portal.",
                changed_at=item["created_at"],
            )
        )
        if report.status != "open":
            db.add(
                PollutionReportEvent(
                    report_id=report.id,
                    status=report.status,
                    note="Status updated during triage (sample workflow).",
                    changed_at=item["updated_at"],
                )
            )
        # report_count per hotspot was computed by the dataset generator

    for item in data["alerts"]:
        location = name_to_location.get(item["location_name"])
        db.add(
            EnvironmentalAlert(
                alert_type=item["alert_type"],
                severity=item["severity"],
                title=item["title"],
                detail=item["detail"],
                location_id=location.id if location else None,
                location_name=item["location_name"],
                status=item["status"],
                created_at=item["created_at"],
            )
        )

    _refresh_location_risk(db)
    db.commit()
    counts = {
        "locations": len(data["locations"]),
        "readings": len(data["readings"]),
        "hotspots": len(data["hotspots"]),
        "reports": len(data["reports"]),
        "alerts": len(data["alerts"]),
    }
    logger.info("Seeded synthetic demonstration dataset: %s", counts)
    return counts


def _refresh_location_risk(db: Session) -> None:
    """Recompute stored location risk from the latest sample reading."""
    from app.api.environmental import _reading_dict  # local import: avoids cycle at module load
    from app.ml.analyze import _anchor_and_start, _frame, _latest_per_location

    locations = list(db.scalars(select(Location)).all())
    if not locations:
        return
    location_ids = [loc.id for loc in locations]
    _, start = _anchor_and_start(db, location_ids)
    readings = list(
        db.scalars(
            select(WaterQualityReading)
            .where(
                WaterQualityReading.location_id.in_(location_ids),
                WaterQualityReading.recorded_at >= start,
            )
            .order_by(WaterQualityReading.recorded_at)
        ).all()
    )
    frame = _frame(readings)
    latest = _latest_per_location(frame)
    readings_by_id = {r.id: r for r in readings}
    latest_by_location = {int(row["location_id"]): row for _, row in latest.iterrows()}
    for loc in locations:
        row = latest_by_location.get(loc.id)
        if row is None:
            continue
        reading = readings_by_id.get(int(row["id"]))
        if reading is None:
            continue
        score = risk_mod.risk_score_from_reading(_reading_dict(reading))
        loc.risk_score = score
        loc.risk_label = risk_mod.classify_risk(score)


def seed_if_empty(db: Session) -> dict[str, int] | None:
    """Idempotent seed. Returns counts when seeding happened, else None."""
    existing = db.scalar(select(func.count()).select_from(Location)) or 0
    if existing:
        return None

    csv_path = settings.water_quality_csv
    if csv_path:
        path = Path(csv_path)
        if not path.is_absolute():
            from app.config import BASE_DIR

            path = BASE_DIR / path
        if path.is_file():
            return _seed_from_csv(db, path)
        logger.warning("WATER_QUALITY_CSV points to %s which does not exist; using synthetic data", path)

    return _seed_synthetic(db)
