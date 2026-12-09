"""Environmental-intelligence read endpoints.

GET /api/dashboard · /api/locations · /api/water-quality ·
GET /api/pollution-hotspots · /api/analytics · /api/alerts

Every response is computed from stored rows at request time and carries an
explicit ``data_source`` plus disclaimer — sample data is never presented as
measurement.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api._common import DISCLAIMER, SYNTHETIC_SOURCE, serialize_report, utc_iso
from app.database.session import get_db
from app.ml import anomaly as anomaly_mod
from app.ml import risk as risk_mod
from app.ml import trends as trends_mod
from app.ml.analyze import _anchor_and_start, _frame, _latest_per_location
from app.ml.thresholds import PARAMETERS, evaluate_severity, exceedance
from app.models.entities import (
    EnvironmentalAlert,
    Location,
    PollutionHotspot,
    PollutionReport,
    WaterQualityReading,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["environmental"])

PARAM_KEYS = list(PARAMETERS.keys())
MAX_ANOMALY_ROWS = 1200


def _reading_dict(reading: WaterQualityReading) -> dict[str, Any]:
    """ORM row → plain dict (risk helpers only accept mappings)."""
    return {key: getattr(reading, key) for key in PARAM_KEYS}


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------
def _serialize_reading(reading: WaterQualityReading, location_names: dict[int, str]) -> dict:
    return {
        "id": reading.id,
        "location_id": reading.location_id,
        "location_name": location_names.get(reading.location_id, "Unknown site"),
        "recorded_at": utc_iso(reading.recorded_at),
        **{key: getattr(reading, key) for key in PARAM_KEYS},
        "data_source": reading.data_source,
    }


def _serialize_hotspot(hs: PollutionHotspot) -> dict:
    return {
        "id": hs.id,
        "name": hs.name,
        "region": hs.region,
        "lat": hs.lat,
        "lon": hs.lon,
        "severity": hs.severity,
        "score": round(hs.score, 1),
        "pollution_type": hs.pollution_type,
        "status": hs.status,
        "drivers": hs.drivers or [],
        "report_count": hs.report_count,
        "latest_summary": hs.latest_summary,
        "last_observed_at": utc_iso(hs.last_observed_at),
    }


def _serialize_alert(alert: EnvironmentalAlert) -> dict:
    return {
        "id": alert.id,
        "alert_type": alert.alert_type,
        "severity": alert.severity,
        "title": alert.title,
        "detail": alert.detail,
        "location_name": alert.location_name,
        "status": alert.status,
        "created_at": utc_iso(alert.created_at),
    }


def _load_window(
    db: Session, location_ids: list[int], days: int
) -> tuple[list[WaterQualityReading], datetime, datetime]:
    anchor, _ = _anchor_and_start(db, location_ids)
    start = anchor - timedelta(days=days)
    readings = list(
        db.scalars(
            select(WaterQualityReading)
            .where(
                WaterQualityReading.location_id.in_(location_ids),
                WaterQualityReading.recorded_at >= start,
                WaterQualityReading.recorded_at <= anchor,
            )
            .order_by(WaterQualityReading.recorded_at)
        ).all()
    )
    return readings, anchor, start


def _risk_series(frame: pd.DataFrame, start: datetime) -> list[dict[str, Any]]:
    """Weekly mean risk score across the window (the environmental risk timeline)."""
    if frame.empty:
        return []
    scored = frame.copy()
    scored["risk"] = [risk_mod.risk_score_from_reading(r) for r in scored.to_dict("records")]
    days = (scored["recorded_at"] - start).dt.total_seconds() / 86400.0
    scored["week"] = (days // 7).astype(int)
    series: list[dict[str, Any]] = []
    for week, group in scored.groupby("week"):
        week_start = start + timedelta(days=7 * int(week))
        series.append(
            {
                "date": week_start.date().isoformat(),
                "score": round(float(group["risk"].mean()), 1),
            }
        )
    series.sort(key=lambda p: p["date"])
    return series[-8:]


def _trend_label(series: list[dict[str, Any]]) -> tuple[str, float | None]:
    if len(series) < 2:
        return "stable", None
    change = round(series[-1]["score"] - series[-2]["score"], 1)
    if change < -2:
        return "improving", change
    if change > 2:
        return "worsening", change
    return "stable", change


def _parameter_definitions() -> dict[str, Any]:
    return {
        key: {
            "label": spec["label"],
            "unit": spec["unit"],
            "ideal": spec["ideal"],
            "min_valid": spec["min_valid"],
            "max_valid": spec["max_valid"],
            "description": spec["description"],
        }
        for key, spec in PARAMETERS.items()
    }


def _threshold_map() -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key, spec in PARAMETERS.items():
        entry: dict[str, Any] = {
            "warn": spec["warn"],
            "critical": spec["critical"],
            "direction": spec["direction"],
        }
        if spec["direction"] == "outside_range":
            entry["warn_high"] = spec["warn_high"]
            entry["critical_high"] = spec["critical_high"]
        out[key] = entry
    return out


# ---------------------------------------------------------------------------
# GET /api/dashboard
# ---------------------------------------------------------------------------
@router.get("/dashboard", tags=["environmental"])
async def dashboard(db: Session = Depends(get_db)) -> dict[str, Any]:
    locations = list(db.scalars(select(Location)).all())
    location_ids = [loc.id for loc in locations]
    location_names = {loc.id: loc.name for loc in locations}
    now = datetime.now(timezone.utc)

    readings: list[WaterQualityReading] = []
    anchor = now
    start = now - timedelta(days=90)
    if location_ids:
        readings, anchor, start = _load_window(db, location_ids, days=90)

    frame = _frame(readings)
    latest = _latest_per_location(frame)
    readings_by_id = {r.id: r for r in readings}
    latest_readings = [
        readings_by_id[int(row["id"])] for _, row in latest.iterrows()
    ]

    # overall risk
    scores = [risk_mod.risk_score_from_reading(_reading_dict(r)) for r in latest_readings]
    overall_score = round(sum(scores) / len(scores), 1) if scores else 0.0
    trend, change = _trend_label(_risk_series(frame, start))

    # water quality block
    indices = [risk_mod.quality_index(_reading_dict(r)) for r in latest_readings]
    avg_index = round(sum(indices) / len(indices), 1) if indices else 100.0
    out_of_range: list[dict[str, Any]] = []
    for reading in latest_readings:
        for key in PARAM_KEYS:
            severity = evaluate_severity(key, getattr(reading, key))
            if severity in ("warn", "critical"):
                out_of_range.append(
                    {
                        "parameter": PARAMETERS[key]["label"],
                        "location": location_names.get(reading.location_id, "Unknown site"),
                        "value": getattr(reading, key),
                        "threshold": PARAMETERS[key]["warn"],
                        "severity": severity,
                    }
                )
    severity_rank = {"critical": 0, "warn": 1}
    out_of_range.sort(key=lambda item: severity_rank.get(item["severity"], 2))

    # hotspots
    hotspots = list(db.scalars(select(PollutionHotspot)).all())
    by_severity = {label: 0 for label in ("low", "moderate", "high", "critical")}
    emerging = 0
    new_last_7 = 0
    week_ago = now - timedelta(days=7)
    for hs in hotspots:
        by_severity[hs.severity] = by_severity.get(hs.severity, 0) + 1
        if hs.status == "emerging":
            emerging += 1
        observed = hs.last_observed_at or hs.created_at
        if observed is not None:
            if observed.tzinfo is None:
                observed = observed.replace(tzinfo=timezone.utc)
            if observed >= week_ago:
                new_last_7 += 1

    # community reports
    reports = list(
        db.scalars(
            select(PollutionReport).order_by(PollutionReport.created_at.desc()).limit(100)
        ).all()
    )
    status_counts = {"open": 0, "in_review": 0, "resolved": 0}
    for report in reports:
        status_counts[report.status] = status_counts.get(report.status, 0) + 1

    # alerts
    alerts = list(
        db.scalars(
            select(EnvironmentalAlert)
            .where(EnvironmentalAlert.status == "active")
            .order_by(EnvironmentalAlert.created_at.desc())
            .limit(5)
        ).all()
    )

    # risk timeline
    risk_trend = _risk_series(frame, start)

    # explainable insights (derived, never invented)
    insights: list[dict[str, Any]] = []
    if latest_readings:
        worst = max(
            latest_readings, key=lambda r: risk_mod.risk_score_from_reading(_reading_dict(r))
        )
        worst_score = risk_mod.risk_score_from_reading(_reading_dict(worst))
        worst_param = max(
            risk_mod.parameter_contributions(_reading_dict(worst)).items(), key=lambda kv: kv[1]
        )
        insights.append(
            {
                "title": f"Highest site risk: {location_names.get(worst.location_id, 'site')}",
                "detail": (
                    f"Score {worst_score} ({risk_mod.classify_risk(worst_score)}) driven mainly by "
                    f"{PARAMETERS[worst_param[0]]['label']} in the latest sample reading."
                ),
                "severity": "critical" if worst_score >= 70 else "warning" if worst_score >= 40 else "info",
                "factor": "water_quality",
            }
        )
    if out_of_range:
        insights.append(
            {
                "title": f"{len(out_of_range)} parameter reading(s) outside reference bands",
                "detail": (
                    "Latest sample readings breach configurable reference thresholds: "
                    + ", ".join(sorted({item["parameter"] for item in out_of_range}))
                    + "."
                ),
                "severity": "warning",
                "factor": "thresholds",
            }
        )
    if emerging:
        insights.append(
            {
                "title": f"{emerging} hotspot(s) flagged as emerging",
                "detail": (
                    "Early-pattern detection combines worsening sample trends with fresh "
                    "community reports to flag sites before they stabilise."
                ),
                "severity": "warning",
                "factor": "early_detection",
            }
        )
    open_reports = status_counts.get("open", 0) + status_counts.get("in_review", 0)
    if open_reports:
        insights.append(
            {
                "title": f"{open_reports} community report(s) awaiting action",
                "detail": (
                    "Community-to-community intelligence: unresolved reports add weight to the "
                    "shared risk picture for their locations."
                ),
                "severity": "info",
                "factor": "community",
            }
        )
    if trend != "stable" and risk_trend:
        insights.append(
            {
                "title": f"Overall risk trend is {trend}",
                "detail": (
                    f"Weekly mean risk moved {change:+.1f} points between the last two "
                    "sample windows."
                ),
                "severity": "warning" if trend == "worsening" else "info",
                "factor": "trend",
            }
        )

    return {
        "generated_at": now.isoformat(),
        "overall": {
            "risk_score": overall_score,
            "risk_label": risk_mod.classify_risk(overall_score),
            "change_vs_previous": change,
            "trend": trend,
        },
        "water_quality": {
            "avg_index": avg_index,
            "grade": risk_mod.grade_from_index(avg_index),
            "locations_assessed": len(latest_readings),
            "parameters_out_of_range": out_of_range[:12],
        },
        "hotspots": {
            "total": len(hotspots),
            "by_severity": by_severity,
            "new_last_7_days": new_last_7,
            "emerging": emerging,
        },
        "reports": {
            "total": len(reports),
            **status_counts,
            "recent": [serialize_report(r) for r in reports[:5]],
        },
        "risk_trend": risk_trend,
        "alerts": [_serialize_alert(a) for a in alerts],
        "insights": insights,
        "data_source": SYNTHETIC_SOURCE,
        "disclaimer": DISCLAIMER,
    }


# ---------------------------------------------------------------------------
# GET /api/locations
# ---------------------------------------------------------------------------
@router.get("/locations", tags=["environmental"])
async def list_locations(
    type: str | None = Query(None, description="Filter by location type"),
    risk_label: str | None = Query(None, description="Filter by risk label"),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    query = select(Location)
    if type:
        query = query.where(Location.type == type)
    if risk_label:
        query = query.where(Location.risk_label == risk_label)
    locations = list(db.scalars(query.order_by(Location.name).limit(limit)).all())
    location_ids = [loc.id for loc in locations]
    location_names = {loc.id: loc.name for loc in locations}

    readings, _, _ = _load_window(db, location_ids, days=90) if location_ids else ([], None, None)
    frame = _frame(readings)
    latest = _latest_per_location(frame)
    latest_by_loc = {int(row["location_id"]): row for _, row in latest.iterrows()}

    index_by_loc: dict[int, list[float]] = {}
    for _, row in frame.iterrows():
        index_by_loc.setdefault(int(row["location_id"]), []).append(
            risk_mod.quality_index(row.to_dict())
        )

    report_counts: dict[str, int] = {}
    for report in db.scalars(select(PollutionReport)).all():
        report_counts[report.location_name] = report_counts.get(report.location_name, 0) + 1

    payload = []
    for loc in locations:
        row = latest_by_loc.get(loc.id)
        if row is not None:
            reading = row.to_dict()
            score = risk_mod.risk_score_from_reading(reading)
            label = risk_mod.classify_risk(score)
            latest_at = row["recorded_at"]
            oor = sum(
                1
                for key in PARAM_KEYS
                if evaluate_severity(key, reading.get(key)) in ("warn", "critical")
            )
        else:
            score, label, latest_at, oor = loc.risk_score, loc.risk_label, None, 0
        indexes = index_by_loc.get(loc.id, [])
        payload.append(
            {
                "id": loc.id,
                "name": loc.name,
                "region": loc.region,
                "type": loc.type,
                "lat": loc.lat,
                "lon": loc.lon,
                "risk_score": round(float(score), 1),
                "risk_label": label,
                "latest_reading_at": utc_iso(latest_at) if latest_at is not None else None,
                "parameters_out_of_range": int(oor),
                "avg_index": round(sum(indexes) / len(indexes), 1) if indexes else None,
                "report_count": report_counts.get(loc.name, 0),
            }
        )

    payload.sort(key=lambda item: -item["risk_score"])
    return {
        "count": len(payload),
        "locations": payload,
        "data_source": SYNTHETIC_SOURCE,
        "disclaimer": DISCLAIMER,
    }


# ---------------------------------------------------------------------------
# GET /api/water-quality
# ---------------------------------------------------------------------------
@router.get("/water-quality", tags=["environmental"])
async def water_quality(
    location_id: int | None = Query(None),
    parameter: str | None = Query(None),
    days: int = Query(90, ge=1, le=365),
    limit: int = Query(500, ge=1, le=2000),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if parameter and parameter not in PARAM_KEYS:
        raise HTTPException(
            status_code=422,
            detail=f"Unknown parameter '{parameter}'. Valid: {', '.join(PARAM_KEYS)}",
        )

    locations = list(db.scalars(select(Location)).all())
    if location_id is not None and not any(loc.id == location_id for loc in locations):
        raise HTTPException(status_code=404, detail=f"Location {location_id} not found")
    location_ids = [loc.id for loc in locations]
    if location_id is not None:
        location_ids = [location_id]
    if not location_ids:
        return {
            "count": 0,
            "days": days,
            "parameter": parameter,
            "parameter_definitions": _parameter_definitions(),
            "thresholds": _threshold_map(),
            "readings": [],
            "summary": {"overall_index_avg": None, "by_parameter": {}},
            "data_source": SYNTHETIC_SOURCE,
            "disclaimer": DISCLAIMER,
        }

    readings, anchor, start = _load_window(db, location_ids, days=days)
    location_names = {loc.id: loc.name for loc in locations}

    frame = _frame(readings)
    anomalies: list[dict[str, Any]] = []
    if len(frame) >= 8:
        sample = frame.tail(MAX_ANOMALY_ROWS)
        anomalies = anomaly_mod.detect_anomalies(sample.to_dict("records"))
    anomaly_counts: dict[str, int] = {}
    for item in anomalies:
        if item["parameter"] != "multivariate":
            anomaly_counts[item["parameter"]] = anomaly_counts.get(item["parameter"], 0) + 1

    by_parameter: dict[str, Any] = {}
    if not frame.empty:
        days_series = (frame["recorded_at"] - start).dt.total_seconds() / 86400.0
        for key in PARAM_KEYS:
            values = frame[key].astype(float)
            valid_mask = values.notna()
            valid = values[valid_mask]
            if valid.empty:
                continue
            trend = trends_mod.trend_summary(
                key,
                days_series[valid_mask].tolist(),
                valid.tolist(),
            )
            breaches = sum(
                1
                for value in valid
                if evaluate_severity(key, float(value)) in ("warn", "critical")
            )
            by_parameter[key] = {
                "min": round(float(valid.min()), 3),
                "max": round(float(valid.max()), 3),
                "mean": round(float(valid.mean()), 3),
                "latest": round(float(valid.iloc[-1]), 3),
                "trend": trend["trend"],
                "trend_delta": trend["delta"],
                "threshold_breaches": breaches,
                "anomalies": anomaly_counts.get(key, 0),
            }

    indices = [risk_mod.quality_index(_reading_dict(r)) for r in readings]
    overall_index = round(sum(indices) / len(indices), 1) if indices else None

    ordered = sorted(readings, key=lambda r: _aware(r.recorded_at), reverse=True)
    if parameter:
        ordered = [r for r in ordered if getattr(r, parameter) is not None]
    serialized = [_serialize_reading(r, location_names) for r in ordered[:limit]]

    return {
        "count": len(serialized),
        "days": days,
        "parameter": parameter,
        "parameter_definitions": _parameter_definitions(),
        "thresholds": _threshold_map(),
        "readings": serialized,
        "summary": {
            "overall_index_avg": overall_index,
            "by_parameter": by_parameter,
        },
        "data_source": SYNTHETIC_SOURCE,
        "disclaimer": DISCLAIMER,
    }


# ---------------------------------------------------------------------------
# GET /api/pollution-hotspots
# ---------------------------------------------------------------------------
@router.get("/pollution-hotspots", tags=["environmental"])
async def pollution_hotspots(
    severity: str | None = Query(None),
    type: str | None = Query(None, description="Pollution category"),
    status: str | None = Query(None),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    query = select(PollutionHotspot)
    if severity:
        query = query.where(PollutionHotspot.severity == severity)
    if type:
        query = query.where(PollutionHotspot.pollution_type == type)
    if status:
        query = query.where(PollutionHotspot.status == status)
    hotspots = list(
        db.scalars(query.order_by(PollutionHotspot.score.desc()).limit(limit)).all()
    )
    return {
        "count": len(hotspots),
        "hotspots": [_serialize_hotspot(hs) for hs in hotspots],
        "data_source": SYNTHETIC_SOURCE,
        "disclaimer": DISCLAIMER,
    }


# ---------------------------------------------------------------------------
# GET /api/analytics
# ---------------------------------------------------------------------------
@router.get("/analytics", tags=["environmental"])
async def analytics(
    days: int = Query(90, ge=1, le=365),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    locations = list(db.scalars(select(Location)).all())
    location_ids = [loc.id for loc in locations]
    location_names = {loc.id: loc.name for loc in locations}
    readings, anchor, start = _load_window(db, location_ids, days=days) if location_ids else ([], datetime.now(timezone.utc), datetime.now(timezone.utc) - timedelta(days=days))
    frame = _frame(readings)

    reports = list(
        db.scalars(
            select(PollutionReport).where(
                PollutionReport.created_at >= start,
                PollutionReport.created_at <= anchor,
            )
        ).all()
    )
    all_reports = list(db.scalars(select(PollutionReport)).all())
    hotspots = list(db.scalars(select(PollutionHotspot)).all())

    # risk trend (weekly) with label
    risk_trend = []
    for point in _risk_series(frame, start):
        risk_trend.append({**point, "label": risk_mod.classify_risk(point["score"])})

    # distributions
    categories = [
        "industrial_effluent", "sewage_waste", "agricultural_runoff",
        "solid_waste_dumping", "oil_fuel_spill", "heavy_metal",
        "airborne_deposit", "other",
    ]
    cat_counts = {c: 0 for c in categories}
    for report in reports:
        cat_counts[report.category] = cat_counts.get(report.category, 0) + 1
    total_reports = len(reports) or 1
    category_distribution = [
        {"category": c, "count": cat_counts[c], "share": round(cat_counts[c] / total_reports, 3)}
        for c in categories
        if cat_counts[c] > 0
    ]
    sev_counts = {s: 0 for s in ("low", "moderate", "high", "critical")}
    for report in reports:
        sev_counts[report.severity] = sev_counts.get(report.severity, 0) + 1
    severity_distribution = [
        {"severity": s, "count": sev_counts[s]} for s in ("low", "moderate", "high", "critical")
    ]

    # location comparison
    latest = _latest_per_location(frame)
    latest_by_loc = {int(row["location_id"]): row for _, row in latest.iterrows()}
    index_by_loc: dict[int, list[float]] = {}
    risk_by_loc: dict[int, list[float]] = {}
    if not frame.empty:
        for _, row in frame.iterrows():
            loc_id = int(row["location_id"])
            reading = row.to_dict()
            index_by_loc.setdefault(loc_id, []).append(risk_mod.quality_index(reading))
            risk_by_loc.setdefault(loc_id, []).append(risk_mod.risk_score_from_reading(reading))
    reports_by_loc: dict[str, list[PollutionReport]] = {}
    for report in all_reports:
        reports_by_loc.setdefault(report.location_name, []).append(report)

    location_comparison = []
    for loc in locations:
        risks = risk_by_loc.get(loc.id, [])
        half = len(risks) // 2
        if len(risks) >= 4:
            delta = sum(risks[half:]) / max(len(risks) - half, 1) - sum(risks[:half]) / half
            loc_trend = "worsening" if delta > 2 else "improving" if delta < -2 else "stable"
        else:
            loc_trend = "stable"
        loc_reports = reports_by_loc.get(loc.name, [])
        indexes = index_by_loc.get(loc.id, [])
        row = latest_by_loc.get(loc.id)
        score = (
            risk_mod.risk_score_from_reading(row.to_dict())
            if row is not None
            else float(loc.risk_score)
        )
        location_comparison.append(
            {
                "location_id": loc.id,
                "location_name": loc.name,
                "risk_score": round(score, 1),
                "risk_label": risk_mod.classify_risk(score),
                "avg_index": round(sum(indexes) / len(indexes), 1) if indexes else None,
                "report_count": len(loc_reports),
                "open_reports": sum(1 for r in loc_reports if r.status != "resolved"),
                "trend": loc_trend,
            }
        )
    location_comparison.sort(key=lambda item: -item["risk_score"])

    # daily parameter trends for the four most-exceeded parameters
    parameter_trends: dict[str, list[dict[str, Any]]] = {}
    if not frame.empty:
        mean_exceedance = {
            key: float(pd.Series([exceedance(key, v) for v in frame[key].tolist()]).mean())
            for key in PARAM_KEYS
        }
        worst_params = sorted(mean_exceedance, key=lambda k: -mean_exceedance[k])[:4]
        dated = frame.copy()
        dated["date"] = dated["recorded_at"].dt.date.astype(str)
        for key in worst_params:
            daily = dated.groupby("date")[key].mean().dropna()
            parameter_trends[key] = [
                {"date": str(d), "mean": round(float(v), 3)} for d, v in daily.items()
            ]

    # report stats
    resolved = [r for r in all_reports if r.status == "resolved"]
    resolution_days = []
    for report in resolved:
        if report.created_at and report.updated_at:
            created = report.created_at if report.created_at.tzinfo else report.created_at.replace(tzinfo=timezone.utc)
            updated = report.updated_at if report.updated_at.tzinfo else report.updated_at.replace(tzinfo=timezone.utc)
            resolution_days.append(max((updated - created).total_seconds() / 86400.0, 0.0))
    status_counts = {"open": 0, "in_review": 0, "resolved": 0}
    for report in all_reports:
        status_counts[report.status] = status_counts.get(report.status, 0) + 1

    hs_sev = {s: 0 for s in ("low", "moderate", "high", "critical")}
    hs_type: dict[str, int] = {}
    for hs in hotspots:
        hs_sev[hs.severity] = hs_sev.get(hs.severity, 0) + 1
        hs_type[hs.pollution_type] = hs_type.get(hs.pollution_type, 0) + 1

    return {
        "period": {
            "days": days,
            "start": start.date().isoformat(),
            "end": anchor.date().isoformat(),
        },
        "risk_trend": risk_trend,
        "category_distribution": category_distribution,
        "severity_distribution": severity_distribution,
        "location_comparison": location_comparison,
        "parameter_trends": parameter_trends,
        "hotspots": {
            "total": len(hotspots),
            "by_severity": [{"severity": s, "count": hs_sev[s]} for s in hs_sev],
            "by_type": [{"type": t, "count": c} for t, c in sorted(hs_type.items(), key=lambda kv: -kv[1])],
        },
        "report_stats": {
            "total": len(all_reports),
            **status_counts,
            "avg_resolution_days": round(sum(resolution_days) / len(resolution_days), 1)
            if resolution_days
            else None,
        },
        "data_source": SYNTHETIC_SOURCE,
        "disclaimer": DISCLAIMER,
    }


# ---------------------------------------------------------------------------
# GET /api/alerts
# ---------------------------------------------------------------------------
@router.get("/alerts", tags=["environmental"])
async def list_alerts(
    status: str | None = Query(None),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    query = select(EnvironmentalAlert)
    if status:
        query = query.where(EnvironmentalAlert.status == status)
    alerts = list(
        db.scalars(query.order_by(EnvironmentalAlert.created_at.desc()).limit(limit)).all()
    )
    return {"count": len(alerts), "alerts": [_serialize_alert(a) for a in alerts]}
