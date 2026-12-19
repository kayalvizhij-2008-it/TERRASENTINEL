"""Environmental early-warning engine.

Evaluates stored readings, trends, forecasts, hotspots and community reports
against configured reference thresholds at request time. Every warning carries
the observed value, the threshold, its evidence and a recommendation derived
from that evidence. No warning is stored or invented.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api._common import DISCLAIMER, SYNTHETIC_SOURCE, utc_iso
from app.ml import risk as risk_mod
from app.ml import trends as trends_mod
from app.ml.analyze import _frame, _latest_per_location, _utc
from app.ml.forecast import WINDOW_DAYS, forecast_risk, load_readings_window
from app.ml.thresholds import PARAMETERS, evaluate_severity
from app.models.entities import Location, PollutionHotspot, PollutionReport

SEVERITY_RANK = {"critical": 3, "high": 2, "moderate": 1, "low": 0}
RECENT_REPORT_DAYS = 14
MIN_TREND_POINTS = 8


def _threshold_text(key: str) -> str:
    spec = PARAMETERS[key]
    if spec["direction"] == "outside_range":
        return (
            f"acceptable {spec['warn']}-{spec['warn_high']} {spec['unit']}; "
            f"critical outside {spec['critical']}-{spec['critical_high']} {spec['unit']}"
        )
    if spec["direction"] == "below":
        return (
            f"warning below {spec['warn']} {spec['unit']}; "
            f"critical below {spec['critical']} {spec['unit']}"
        )
    return (
        f"warning above {spec['warn']} {spec['unit']}; "
        f"critical above {spec['critical']} {spec['unit']}"
    )


def _threshold_value(key: str, value: float, severity: str) -> float:
    spec = PARAMETERS[key]
    if spec["direction"] == "outside_range":
        high = value > spec["warn_high"]
        return spec["critical_high"] if (severity == "critical" and high) else (
            spec["critical"] if severity == "critical" else (spec["warn_high"] if high else spec["warn"])
        )
    return spec["critical"] if severity == "critical" else spec["warn"]


def _location_block(loc: Location) -> dict[str, Any]:
    return {"id": loc.id, "name": loc.name, "region": loc.region, "lat": loc.lat, "lon": loc.lon}


def build_early_warnings(
    db: Session,
    severity: str | None = None,
    category: str | None = None,
    limit: int = 100,
) -> dict[str, Any]:
    locations = list(db.scalars(select(Location)).all())
    by_id = {loc.id: loc for loc in locations}
    location_ids = [loc.id for loc in locations]
    readings, anchor, start = load_readings_window(db, location_ids, days=WINDOW_DAYS)
    frame = _frame(readings)
    latest = _latest_per_location(frame)
    warnings: list[dict[str, Any]] = []

    # 1. threshold exceedances in the latest reading per location
    if not latest.empty:
        for _, row in latest.iterrows():
            loc = by_id.get(int(row["location_id"]))
            if loc is None:
                continue
            observed_at = utc_iso(row["recorded_at"])
            breaches = []
            for key in PARAMETERS:
                value = row.get(key)
                if value is None or (isinstance(value, float) and value != value):
                    continue
                severity_label = evaluate_severity(key, float(value))
                if severity_label in ("warn", "critical"):
                    breaches.append((key, float(value), severity_label))
            breaches.sort(key=lambda b: -risk_mod.contribution(b[0], b[1]))
            for key, value, severity_label in breaches[:3]:
                spec = PARAMETERS[key]
                threshold = _threshold_value(key, value, severity_label)
                warn = "critical" if severity_label == "critical" else "moderate"
                reason = (
                    f"Latest sample value {value:g} {spec['unit']} breaches the "
                    f"{'critical' if severity_label == 'critical' else 'warning'} reference band "
                    f"({_threshold_text(key)})."
                )
                recommendation = (
                    f"Collect a confirmation sample for {spec['label']} at {loc.name} and notify "
                    "the responsible authority with the value and timestamp."
                    if severity_label == "critical"
                    else f"Increase sampling frequency at {loc.name} to confirm whether the "
                    f"{spec['label']} deviation persists."
                )
                warnings.append(
                    {
                        "id": f"threshold-{loc.id}-{key}",
                        "category": "threshold",
                        "severity": warn,
                        "title": f"{loc.name}: {spec['label']} {severity_label} exceedance",
                        "reason": reason,
                        "kind": "observed",
                        "location": _location_block(loc),
                        "parameter": {"key": key, "label": spec["label"], "unit": spec["unit"]},
                        "value": round(value, 3),
                        "threshold": threshold,
                        "reference_band": _threshold_text(key),
                        "observed_at": observed_at,
                        "evidence": [
                            f"Latest stored reading at {loc.name}: {spec['label']} = {value:g} {spec['unit']}.",
                            f"Reference band: {_threshold_text(key)}.",
                        ],
                        "recommendation": recommendation,
                    }
                )

    # 2. worsening parameter trends per location (robust Theil-Sen)
    if not frame.empty:
        dated = frame.sort_values("recorded_at")
        for loc_id, group in dated.groupby("location_id"):
            loc = by_id.get(int(loc_id))
            if loc is None:
                continue
            days_series = (group["recorded_at"] - start).dt.total_seconds() / 86400.0
            trend_rows = []
            for key in PARAMETERS:
                values = group[key].astype(float)
                if values.notna().sum() < MIN_TREND_POINTS:
                    continue
                result = trends_mod.trend_summary(key, days_series.tolist(), values.tolist())
                if result["worsening"] and result["trend"] != "stable":
                    trend_rows.append((key, result))
            trend_rows.sort(key=lambda item: -abs(item[1]["delta"] or 0.0))
            for key, result in trend_rows[:2]:
                spec = PARAMETERS[key]
                warnings.append(
                    {
                        "id": f"trend-{int(loc_id)}-{key}",
                        "category": "trend",
                        "severity": "moderate",
                        "title": f"{loc.name}: {spec['label']} trending {result['trend']}",
                        "reason": (
                            f"Theil-Sen trend over {WINDOW_DAYS} days shows {spec['label']} moving "
                            f"{result['delta']:+.2f} {spec['unit']} "
                            f"({trends_mod.parameter_direction_note(key)})."
                        ),
                        "kind": "derived",
                        "location": _location_block(loc),
                        "parameter": {"key": key, "label": spec["label"], "unit": spec["unit"]},
                        "value": round(float(result["delta"]), 3),
                        "threshold": None,
                        "reference_band": _threshold_text(key),
                        "observed_at": utc_iso(group["recorded_at"].max()),
                        "evidence": [
                            f"Robust slope {result['slope_per_day']:+.5f} {spec['unit']} per day over {WINDOW_DAYS} days.",
                            f"Trend direction {result['trend']} for {spec['label']} at {loc.name}.",
                        ],
                        "recommendation": (
                            f"Field-verify {loc.name} and compare {spec['label']} against a seasonal "
                            "baseline before drawing a conclusion."
                        ),
                    }
                )

    # 3. forecast crossing into a higher risk band (clearly projected, not observed)
    forecast_payload = forecast_risk(db, horizon_weeks=4)
    crossing = forecast_payload.get("crossing")
    if crossing and locations:
        first = locations[0]
        warnings.append(
            {
                "id": "forecast-band-crossing",
                "category": "forecast",
                "severity": "moderate" if crossing["to_label"] == "high" else "high",
                "title": f"Projected risk enters the {crossing['to_label']} band",
                "reason": crossing["description"],
                "kind": "forecast",
                "location": {
                    "id": None,
                    "name": "All monitoring locations",
                    "region": first.region,
                    "lat": None,
                    "lon": None,
                },
                "parameter": None,
                "value": forecast_payload["projected_end"]["score"],
                "threshold": 40.0 if crossing["to_label"] == "high" else 70.0,
                "reference_band": "risk bands: low <20, moderate <40, high <70, critical >=70",
                "observed_at": utc_iso(anchor),
                "evidence": [
                    crossing["description"],
                    forecast_payload["confidence"]["rationale"],
                ],
                "recommendation": (
                    "Increase monitoring frequency ahead of the projected date. This is a linear "
                    "projection from stored readings, not an observed condition."
                ),
            }
        )

    # 4. emerging or severe pollution hotspots
    hotspots = list(db.scalars(select(PollutionHotspot)).all())
    for hs in hotspots:
        if hs.status != "emerging" and hs.severity not in ("high", "critical"):
            continue
        loc = by_id.get(hs.location_id) if hs.location_id else None
        warnings.append(
            {
                "id": f"hotspot-{hs.id}",
                "category": "hotspot",
                "severity": "high" if hs.severity in ("high", "critical") else "moderate",
                "title": f"Hotspot: {hs.name}",
                "reason": hs.latest_summary or (
                    f"Hotspot scored {round(hs.score, 1)} with severity {hs.severity}."
                ),
                "kind": "derived",
                "location": {
                    "id": hs.location_id,
                    "name": hs.name,
                    "region": hs.region,
                    "lat": hs.lat,
                    "lon": hs.lon,
                },
                "parameter": None,
                "value": round(hs.score, 1),
                "threshold": None,
                "reference_band": None,
                "observed_at": utc_iso(hs.last_observed_at or hs.created_at),
                "evidence": [
                    f"Severity {hs.severity}, status {hs.status}, pollution type {hs.pollution_type}.",
                    f"Drivers: {', '.join(str(d) for d in (hs.drivers or [])[:4]) or 'not recorded'}; "
                    f"{hs.report_count} linked community report(s).",
                ],
                "recommendation": (
                    f"Review the evidence for {hs.name} and coordinate a field check"
                    + (f" with the team at {loc.name}." if loc else ".")
                ),
            }
        )

    # 5. recent unaddressed high-severity community reports
    recent_cut = _utc(anchor) - timedelta(days=RECENT_REPORT_DAYS)
    reports = list(
        db.scalars(
            select(PollutionReport).where(
                PollutionReport.created_at >= recent_cut,
                PollutionReport.status != "resolved",
                PollutionReport.severity.in_(["high", "critical"]),
            )
        ).all()
    )
    grouped: dict[str, list[PollutionReport]] = {}
    for report in reports:
        grouped.setdefault(report.location_name, []).append(report)
    for name, items in sorted(grouped.items(), key=lambda kv: -len(kv[1]))[:6]:
        newest = max(items, key=lambda r: _utc(r.created_at))
        match = next((loc for loc in locations if loc.name == name), None)
        warnings.append(
            {
                "id": f"community-{newest.id}",
                "category": "community",
                "severity": "high" if any(r.severity == "critical" for r in items) else "moderate",
                "title": f"{name}: {len(items)} unresolved high-severity report(s)",
                "reason": (
                    f"{len(items)} community report(s) rated high or critical were filed in the last "
                    f"{RECENT_REPORT_DAYS} days and are not resolved. Newest: "
                    f"{newest.category.replace('_', ' ')} - {newest.description[:140]}"
                ),
                "kind": "observed",
                "location": (
                    _location_block(match)
                    if match
                    else {
                        "id": None,
                        "name": name,
                        "region": None,
                        "lat": newest.lat,
                        "lon": newest.lon,
                    }
                ),
                "parameter": None,
                "value": len(items),
                "threshold": None,
                "reference_band": None,
                "observed_at": utc_iso(newest.created_at),
                "evidence": [
                    f"{len(items)} unresolved report(s) with severity high/critical in {RECENT_REPORT_DAYS} days.",
                    f"Newest report #{newest.id}: {newest.description[:160]}",
                ],
                "recommendation": (
                    "Review the reports, ask reporters for geotagged evidence and update the report "
                    "status so the shared risk picture stays current."
                ),
            }
        )

    # filter + sort
    if severity:
        warnings = [w for w in warnings if w["severity"] == severity]
    if category:
        warnings = [w for w in warnings if w["category"] == category]
    warnings.sort(key=lambda w: w["observed_at"] or "", reverse=True)
    warnings.sort(key=lambda w: -SEVERITY_RANK.get(w["severity"], 0))
    total = len(warnings)
    warnings = warnings[:limit]

    summary = {"critical": 0, "high": 0, "moderate": 0, "low": 0}
    by_category: dict[str, int] = {}
    for w in warnings:
        summary[w["severity"]] = summary.get(w["severity"], 0) + 1
        by_category[w["category"]] = by_category.get(w["category"], 0) + 1

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "anchor": utc_iso(anchor),
        "count": len(warnings),
        "total": total,
        "summary": {**summary, "by_category": by_category},
        "warnings": warnings,
        "rules": [
            "Latest stored reading per location compared with reference thresholds (warn / critical).",
            "Worsening Theil-Sen parameter trends over the last 90 days.",
            "Linear risk-trend forecast crossing into a higher risk band within 4 weeks.",
            "Hotspots marked emerging or rated high / critical.",
            "Unresolved community reports rated high / critical in the last 14 days.",
        ],
        "data_source": SYNTHETIC_SOURCE,
        "disclaimer": DISCLAIMER,
    }
