"""Explainable environmental risk-analysis pipeline (POST /api/ai/analyze).

Deterministic, data-driven and fully inspectable:

1. resolve scope → locations, readings, community reports, hotspots;
2. weighted water-quality risk from the latest reading per location;
3. anomaly adjustment (robust z-score + IsolationForest) and community-report
   adjustment, both capped and reported as explicit explanation factors;
4. early-pattern detection (anomaly clusters, worsening Theil-Sen trends,
   report clusters, emerging hotspots);
5. rule-based community action recommendations;
6. honest confidence and limitations derived from data volume and recency.

No part of the output is invented: every number traces back to stored rows.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any

import numpy as np
import pandas as pd
import sklearn
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ml import anomaly as anomaly_mod
from app.ml import risk as risk_mod
from app.ml import trends as trends_mod
from app.ml.thresholds import DISCLAIMER, PARAMETERS, evaluate_severity
from app.models.entities import (
    AIAnalysis,
    Location,
    PollutionHotspot,
    PollutionReport,
    WaterQualityReading,
)

logger = logging.getLogger(__name__)

ENGINE = "ml_pipeline_v1"
WINDOW_DAYS = 90
RECENT_DAYS = 14
REPORT_ADJ_CAP = 15.0
ANOMALY_ADJ_CAP = 10.0

PRIORITY_ORDER = {"high": 0, "medium": 1, "low": 2}


def _utc(value: datetime | None) -> datetime | None:
    """SQLite returns naive datetimes; normalise everything to aware UTC."""
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _anchor_and_start(db: Session, location_ids: list[int]) -> tuple[datetime, datetime]:
    """Window anchor: now for live data, latest observation for demo/historic data."""
    now = datetime.now(timezone.utc)
    latest = db.scalar(
        select(WaterQualityReading.recorded_at)
        .where(WaterQualityReading.location_id.in_(location_ids))
        .order_by(WaterQualityReading.recorded_at.desc())
        .limit(1)
    ) if location_ids else None
    anchor = now
    if latest is not None:
        if latest.tzinfo is None:
            latest = latest.replace(tzinfo=timezone.utc)
        anchor = max(now, latest)
    return anchor, anchor - timedelta(days=WINDOW_DAYS)


def _load_scope(db: Session, scope: dict[str, Any]) -> tuple[list[Location], str]:
    """Resolve the scope into ORM locations. Raises ValueError when unresolvable."""
    kind = scope.get("scope", "all")
    if kind == "location":
        location_id = scope.get("location_id")
        if not location_id:
            raise ValueError("location_id is required when scope is 'location'")
        location = db.get(Location, int(location_id))
        if not location:
            raise ValueError(f"Location {location_id} not found")
        return [location], f"location:{location.name}"
    if kind == "region":
        region = (scope.get("region") or "").strip()
        if not region:
            raise ValueError("region is required when scope is 'region'")
        rows = list(db.scalars(select(Location).where(Location.region.ilike(f"%{region}%"))).all())
        if not rows:
            raise ValueError(f"No monitoring locations match region '{region}'")
        return rows, f"region:{region}"
    rows = list(db.scalars(select(Location)).all())
    if not rows:
        raise ValueError("No monitoring locations are loaded")
    return rows, "all"


def _frame(readings: list[WaterQualityReading]) -> pd.DataFrame:
    rows = []
    for r in readings:
        rows.append(
            {
                "id": r.id,
                "location_id": r.location_id,
                "recorded_at": _utc(r.recorded_at),
                **{key: getattr(r, key) for key in PARAMETERS},
            }
        )
    return pd.DataFrame(rows)


def _latest_per_location(frame: pd.DataFrame) -> pd.DataFrame:
    if frame.empty:
        return frame
    ordered = frame.sort_values("recorded_at")
    return ordered.groupby("location_id", as_index=False).tail(1).reset_index(drop=True)


def run_analysis(db: Session, scope: dict[str, Any]) -> dict[str, Any]:
    locations, scope_label = _load_scope(db, scope)
    location_ids = [loc.id for loc in locations]
    anchor, start = _anchor_and_start(db, location_ids)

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
    reports = list(
        db.scalars(
            select(PollutionReport)
            .where(
                PollutionReport.location_name.in_([loc.name for loc in locations]),
                PollutionReport.created_at >= start,
                PollutionReport.created_at <= anchor,
            )
            .order_by(PollutionReport.created_at)
        ).all()
    )
    hotspots = list(
        db.scalars(
            select(PollutionHotspot).where(PollutionHotspot.location_id.in_(location_ids))
        ).all()
    )
    for report in reports:
        report.created_at = _utc(report.created_at)
        report.updated_at = _utc(report.updated_at)

    frame = _frame(readings)
    latest = _latest_per_location(frame)
    data_points = len(readings) + len(reports)

    # ---------------------------------------------------------------- risk core
    location_risks: list[dict[str, Any]] = []
    param_points: dict[str, float] = {key: 0.0 for key in PARAMETERS}
    if not latest.empty:
        for _, row in latest.iterrows():
            reading = row.to_dict()
            score = risk_mod.risk_score_from_reading(reading)
            label = risk_mod.classify_risk(score)
            location_risks.append(
                {"location_id": int(row["location_id"]), "risk_score": score, "risk_label": label}
            )
            for key, points in risk_mod.parameter_contributions(reading).items():
                param_points[key] += points
            loc_obj = db.get(Location, int(row["location_id"]))
            if loc_obj is not None:
                loc_obj.risk_score = score
                loc_obj.risk_label = label
        for key in param_points:
            param_points[key] /= len(latest)

    wq_risk = float(np.mean([r["risk_score"] for r in location_risks])) if location_risks else 0.0

    # ------------------------------------------------- community + anomaly adj
    report_adj = min(REPORT_ADJ_CAP, 1.5 * len(reports))

    anomalies: list[dict[str, Any]] = []
    if not frame.empty and len(frame) >= 8:
        anomalies = anomaly_mod.detect_anomalies(frame.to_dict("records"))
    anomaly_adj = min(ANOMALY_ADJ_CAP, 0.5 * len(anomalies))

    total_risk = round(min(100.0, wq_risk + report_adj + anomaly_adj), 1)
    risk_class = risk_mod.classify_risk(total_risk)

    # ----------------------------------------------------------- explanations
    total_points = sum(param_points.values()) + report_adj + anomaly_adj
    explanations: list[dict[str, Any]] = []
    if total_points > 0:
        for key, points in sorted(param_points.items(), key=lambda kv: -kv[1]):
            if points < 0.05:
                continue
            spec = PARAMETERS[key]
            observed = latest[key].mean() if not latest.empty else None
            breach = sum(
                1
                for _, row in latest.iterrows()
                if evaluate_severity(key, row[key]) in ("warn", "critical")
            )
            detail = (
                f"Latest mean {spec['label']} is "
                f"{observed:.2f} {spec['unit']} across {len(latest)} monitored locations; "
                f"{breach} location(s) sit outside the reference band "
                f"({'below' if spec['direction'] == 'below' else 'above' if spec['direction'] == 'above' else 'outside'} "
                f"{spec['warn']}{'-' + str(spec['warn_high']) if spec['direction'] == 'outside_range' else ''} {spec['unit']})."
            )
            explanations.append(
                {
                    "factor": spec["label"],
                    "contribution": round(100.0 * points / total_points, 1),
                    "detail": detail,
                    "direction": "worsening" if breach else "ok",
                }
            )
        if report_adj > 0:
            explanations.append(
                {
                    "factor": "Community pollution reports",
                    "contribution": round(100.0 * report_adj / total_points, 1),
                    "detail": (
                        f"{len(reports)} community report(s) filed for these locations in the "
                        f"last {WINDOW_DAYS} days contribute corroborating evidence."
                    ),
                    "direction": "worsening",
                }
            )
        if anomaly_adj > 0:
            explanations.append(
                {
                    "factor": "Statistical anomalies",
                    "contribution": round(100.0 * anomaly_adj / total_points, 1),
                    "detail": (
                        f"{len(anomalies)} anomalous reading(s) detected by robust z-score and "
                        "IsolationForest in the analysis window."
                    ),
                    "direction": "worsening",
                }
            )
        explanations.sort(key=lambda e: -e["contribution"])

    # --------------------------------------------------------- early patterns
    reading_location = {int(r.id): int(r.location_id) for r in readings}
    reading_time = {int(row["id"]): row["recorded_at"] for _, row in frame.iterrows()}
    location_name = {loc.id: loc.name for loc in locations}
    recent_cut = anchor - timedelta(days=RECENT_DAYS)

    patterns: list[dict[str, Any]] = []
    cluster: dict[int, list[dict[str, Any]]] = {}
    for item in anomalies:
        loc_id = reading_location.get(item["reading_id"])
        when = reading_time.get(item["reading_id"])
        if loc_id is None or when is None:
            continue
        if when >= recent_cut:
            cluster.setdefault(loc_id, []).append(item)
    for loc_id, items in cluster.items():
        if len(items) >= 2:
            patterns.append(
                {
                    "type": "anomaly",
                    "detail": (
                        f"{len(items)} anomalous reading(s) at {location_name.get(loc_id, 'site')} "
                        f"in the last {RECENT_DAYS} days "
                        f"({', '.join(sorted({i['parameter'] for i in items}))})."
                    ),
                    "detected_at": anchor.date().isoformat(),
                    "severity": "high" if len(items) >= 4 else "moderate",
                }
            )

    if not frame.empty:
        frame_sorted = frame.sort_values("recorded_at")
        for loc_id, group in frame_sorted.groupby("location_id"):
            days = (group["recorded_at"] - start).dt.total_seconds() / 86400.0
            for key in PARAMETERS:
                values = group[key].astype(float)
                if values.notna().sum() < 8:
                    continue
                result = trends_mod.trend_summary(key, days.tolist(), values.tolist())
                if result["worsening"] and result["trend"] != "stable":
                    spec = PARAMETERS[key]
                    patterns.append(
                        {
                            "type": "trend",
                            "detail": (
                                f"{spec['label']} is {result['trend']} at "
                                f"{location_name.get(int(loc_id), 'site')} "
                                f"(Δ {result['delta']:+.2f} {spec['unit']} over {WINDOW_DAYS} days; "
                                f"{trends_mod.parameter_direction_note(key)})."
                            ),
                            "detected_at": anchor.date().isoformat(),
                            "severity": "high" if risk_mod.subscore(
                                key, float(values.iloc[-1])
                            ) < 60 else "moderate",
                        }
                    )

    recent_reports = [r for r in reports if r.created_at and r.created_at >= recent_cut]
    by_category: dict[str, int] = {}
    for r in recent_reports:
        by_category[r.category] = by_category.get(r.category, 0) + 1
    for category, count in by_category.items():
        if count >= 2:
            patterns.append(
                {
                    "type": "report_cluster",
                    "detail": (
                        f"{count} community reports of category '{category}' filed for this "
                        f"scope within the last {RECENT_DAYS} days — a possible emerging hotspot."
                    ),
                    "detected_at": anchor.date().isoformat(),
                    "severity": "moderate",
                }
            )

    for hs in hotspots:
        if hs.status == "emerging":
            patterns.append(
                {
                    "type": "emerging_hotspot",
                    "detail": (
                        f"Hotspot '{hs.name}' is flagged emerging: {hs.latest_summary}"
                    ),
                    "detected_at": (
                        hs.last_observed_at.date().isoformat() if hs.last_observed_at else None
                    ),
                    "severity": "high" if hs.severity in ("high", "critical") else "moderate",
                }
            )

    focus = scope.get("focus_parameter")
    if focus and focus in PARAMETERS:
        focused = [p for p in patterns if PARAMETERS[focus]["label"] in p["detail"]]
        patterns.sort(key=lambda p: 0 if p in focused else 1)

    # -------------------------------------------------------- recommendations
    recommendations: list[dict[str, Any]] = []
    critical_params = sorted(
        {
            key
            for _, row in latest.iterrows()
            for key in PARAMETERS
            if evaluate_severity(key, row[key]) == "critical"
        }
    ) if not latest.empty else []
    warn_params = sorted(
        {
            key
            for _, row in latest.iterrows()
            for key in PARAMETERS
            if evaluate_severity(key, row[key]) == "warn"
        }
    ) if not latest.empty else []

    if critical_params:
        labels = ", ".join(PARAMETERS[k]["label"] for k in critical_params)
        recommendations.append(
            {
                "action": "lab_testing",
                "priority": "high",
                "detail": (
                    f"Collect laboratory samples for {labels} at the affected sites to confirm "
                    "the exceedance before escalation — sample readings alone are not evidence."
                ),
            }
        )
    if risk_class in ("high", "critical") and reports:
        recommendations.append(
            {
                "action": "authority_report",
                "priority": "high",
                "detail": (
                    "Share the combined evidence (reference-band exceedances plus "
                    f"{len(reports)} community reports) with the relevant pollution control "
                    "authority, including locations and timestamps."
                ),
            }
        )
    if cluster:
        names = ", ".join(location_name.get(i, "site") for i in cluster)
        recommendations.append(
            {
                "action": "verification",
                "priority": "medium",
                "detail": (
                    f"Field-verify {names}: inspect for visible discharge or measurement issues. "
                    "Statistical anomalies can also be sensor or transcription errors."
                ),
            }
        )
    if any(p["type"] in ("report_cluster", "emerging_hotspot") for p in patterns):
        recommendations.append(
            {
                "action": "community_follow_up",
                "priority": "medium",
                "detail": (
                    "Ask the reporting community members for geotagged photos and re-check the "
                    "location, then update the report status so the shared risk picture stays current."
                ),
            }
        )
    if warn_params and not critical_params:
        labels = ", ".join(PARAMETERS[k]["label"] for k in warn_params)
        recommendations.append(
            {
                "action": "monitoring",
                "priority": "medium",
                "detail": (
                    f"{labels} sit just outside the reference band. Increase sampling frequency "
                    "for two weeks to see whether the deviation persists."
                ),
            }
        )
    if not recommendations:
        recommendations.append(
            {
                "action": "monitoring",
                "priority": "low",
                "detail": (
                    "No reference-band exceedances in scope. Continue routine monitoring; "
                    "no immediate escalation is indicated."
                ),
            }
        )
    recommendations.sort(key=lambda r: PRIORITY_ORDER[r["priority"]])
    recommendations = recommendations[:6]

    # ------------------------------------------------- confidence + honesty
    if data_points >= 150:
        confidence = 0.8
    elif data_points >= 60:
        confidence = 0.7
    elif data_points >= 25:
        confidence = 0.6
    elif data_points >= 10:
        confidence = 0.5
    else:
        confidence = 0.4
    latest_at = max((r.recorded_at for r in readings), default=None)
    stale = False
    if latest_at is not None:
        if latest_at.tzinfo is None:
            latest_at = latest_at.replace(tzinfo=timezone.utc)
        stale = (anchor - latest_at).days > 21
    if stale:
        confidence -= 0.15
    confidence = round(float(np.clip(confidence, 0.2, 0.95)), 2)
    confidence_label = "low" if confidence < 0.5 else "moderate" if confidence < 0.75 else "high"

    limitations = [
        DISCLAIMER,
        "Reference thresholds are configurable heuristics for prioritising investigation, "
        "not site-specific regulatory limits.",
        "This pipeline has not been validated against laboratory ground truth; it ranks "
        "concern, it does not prove causation.",
        "Confidence reflects data volume and recency, not model accuracy.",
    ]
    if data_points < 30:
        limitations.append(
            f"Only {data_points} observations in scope — treat the score as indicative only."
        )
    if stale:
        limitations.append(
            "The most recent observation is more than 21 days old; conditions may have changed."
        )
    if len(locations) == 1:
        limitations.append(
            "Single-location scope: no spatial comparison is possible, so local context "
            "cannot be separated from regional conditions."
        )

    payload: dict[str, Any] = {
        "created_at": anchor.isoformat(),
        "scope": {**scope, "resolved": scope_label, "locations": len(locations)},
        "risk": {
            "score": total_risk,
            "class": risk_class,
            "confidence": confidence,
            "confidence_label": confidence_label,
        },
        "explanations": explanations,
        "patterns": patterns[:8],
        "recommendations": recommendations,
        "limitations": limitations,
        "data_points_used": data_points,
        "ai_generated": True,
        "engine": ENGINE,
        "model": {
            "risk_classifier": (
                "weighted water-quality index (threshold exceedance) + capped community-report "
                "and anomaly adjustments"
            ),
            "anomaly_detection": "robust z-score (median/MAD) + IsolationForest",
            "trend_estimation": "Theil-Sen robust regression",
            "sklearn_version": sklearn.__version__,
        },
    }

    record = AIAnalysis(
        scope=payload["scope"],
        risk_score=total_risk,
        risk_class=risk_class,
        confidence=confidence,
        payload=payload,
        ai_generated=True,
        engine=ENGINE,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    payload["analysis_id"] = record.id
    return payload
