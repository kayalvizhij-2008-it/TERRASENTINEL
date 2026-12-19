"""Predictive environmental risk engine.

Projects weekly mean risk scores forward with an ordinary-least-squares linear
trend over stored readings. Output is always clearly labelled ``kind:
"forecast"`` and kept separate from observed points. Confidence is derived
from the fit quality (R-squared), sample size and horizon; it is capped because
a linear extrapolation is a weak model and must never look authoritative.
"""

from __future__ import annotations

import math
from datetime import timedelta
from typing import Any

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api._common import DISCLAIMER, SYNTHETIC_SOURCE
from app.ml.analyze import _anchor_and_start, _frame, _utc
from app.ml import risk as risk_mod
from app.models.entities import Location, WaterQualityReading

WINDOW_DAYS = 90
MAX_HORIZON_WEEKS = 8
RISK_HIGH = 40.0
RISK_CRITICAL = 70.0

DISCLAIMER_TEXT = DISCLAIMER


def load_readings_window(
    db: Session, location_ids: list[int], days: int = WINDOW_DAYS
) -> tuple[list[WaterQualityReading], Any, Any]:
    """Readings for the last ``days`` before the dataset anchor."""
    anchor, _ = _anchor_and_start(db, location_ids)
    start = anchor - timedelta(days=days)
    if not location_ids:
        return [], anchor, start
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


def weekly_risk_series(frame, start) -> list[dict[str, Any]]:
    """Weekly mean risk score from a readings frame (empty-safe)."""
    if frame.empty:
        return []
    scored = frame.copy()
    scored["risk"] = [risk_mod.risk_score_from_reading(r) for r in scored.to_dict("records")]
    days = (scored["recorded_at"] - start).dt.total_seconds() / 86400.0
    scored["week"] = (days // 7).astype(int)
    points: list[dict[str, Any]] = []
    for week, group in scored.groupby("week"):
        week_start = start + timedelta(days=7 * int(week))
        score = round(float(group["risk"].mean()), 1)
        points.append(
            {
                "date": week_start.date().isoformat(),
                "score": score,
                "label": risk_mod.classify_risk(score),
                "kind": "observed",
                "readings": int(len(group)),
            }
        )
    points.sort(key=lambda p: p["date"])
    return points


def _fit_forecast(observed: list[dict[str, Any]], horizon_weeks: int) -> dict[str, Any]:
    scores = np.array([p["score"] for p in observed], dtype=float)
    n = len(scores)
    if n < 2:
        return {
            "forecast": [],
            "trend": {"direction": "insufficient_data", "slope_per_week": 0.0, "r_squared": None, "n_weeks": n},
            "confidence": {
                "level": "low",
                "score": 0.0,
                "rationale": f"Only {n} observed week(s) are available; at least two are needed to fit a trend.",
            },
        }

    x = np.arange(n, dtype=float)
    slope, intercept = np.polyfit(x, scores, 1)
    fitted = intercept + slope * x
    ss_res = float(np.sum((scores - fitted) ** 2))
    ss_tot = float(np.sum((scores - scores.mean()) ** 2))
    r2 = 1.0 - ss_res / ss_tot if ss_tot > 1e-9 else 0.0
    dof = max(n - 2, 1)
    residual_std = math.sqrt(ss_res / dof) if n > 2 else float(np.std(scores, ddof=1)) if n == 2 else 0.0
    x_bar = float(x.mean())
    sxx = float(np.sum((x - x_bar) ** 2)) or 1.0
    last_date = observed[-1]["date"]

    from datetime import date as _date

    base_date = _date.fromisoformat(last_date)
    forecast: list[dict[str, Any]] = []
    for step in range(1, horizon_weeks + 1):
        x0 = n - 1 + step
        projected = intercept + slope * x0
        # ~80% prediction interval using an approximate t multiplier of 1.3
        se = residual_std * math.sqrt(1.0 + 1.0 / n + ((x0 - x_bar) ** 2) / sxx)
        margin = 1.3 * se
        low = round(float(np.clip(projected - margin, 0.0, 100.0)), 1)
        high = round(float(np.clip(projected + margin, 0.0, 100.0)), 1)
        score = round(float(np.clip(projected, 0.0, 100.0)), 1)
        forecast.append(
            {
                "date": (base_date + timedelta(days=7 * step)).isoformat(),
                "score": score,
                "score_low": low,
                "score_high": high,
                "label": risk_mod.classify_risk(score),
                "kind": "forecast",
            }
        )

    total_change = float(slope) * (n - 1)
    if abs(total_change) < 2.0:
        direction = "stable"
    else:
        direction = "rising" if slope > 0 else "falling"

    confidence_score = 0.2 + 0.45 * max(r2, 0.0) + min(0.2, 0.02 * n)
    confidence_score -= 0.04 * max(0, horizon_weeks - 4)
    confidence_score = round(float(np.clip(confidence_score, 0.1, 0.85)), 2)
    level = "low" if confidence_score < 0.35 else "moderate" if confidence_score < 0.65 else "high"

    rationale = (
        f"Linear fit over {n} weekly points, R-squared {r2:.2f}, slope "
        f"{slope:+.2f} points per week. Confidence reflects fit quality, sample size and horizon "
        "only; it is not a probability that any event will occur."
    )
    return {
        "forecast": forecast,
        "trend": {
            "direction": direction,
            "slope_per_week": round(float(slope), 2),
            "r_squared": round(float(r2), 2),
            "n_weeks": n,
        },
        "confidence": {"level": level, "score": confidence_score, "rationale": rationale},
    }


def forecast_risk(
    db: Session, location_id: int | None = None, horizon_weeks: int = 4
) -> dict[str, Any]:
    """Build the observed + forecast payload for all sites or one site."""
    locations = list(db.scalars(select(Location)).all())
    scope_name = "All monitoring locations"
    if location_id is not None:
        target = db.get(Location, int(location_id))
        if target is None:
            raise ValueError(f"Location {location_id} not found")
        locations = [target]
        scope_name = target.name

    location_ids = [loc.id for loc in locations]
    readings, anchor, start = load_readings_window(db, location_ids, days=WINDOW_DAYS)
    frame = _frame(readings)
    observed = weekly_risk_series(frame, start)
    fitted = _fit_forecast(observed, horizon_weeks)

    latest_score = observed[-1]["score"] if observed else None
    latest_label = observed[-1]["label"] if observed else None
    projected = fitted["forecast"][-1] if fitted["forecast"] else None

    crossing = None
    if projected is not None and latest_label is not None:
        if latest_label in ("low", "moderate") and projected["label"] in ("high", "critical"):
            crossing = {
                "from_label": latest_label,
                "to_label": projected["label"],
                "date": projected["date"],
                "description": (
                    f"The linear trend projects the weekly mean risk score entering the "
                    f"{projected['label']} band by {projected['date']}."
                ),
            }

    limitations = [
        "Forecasts extrapolate a straight-line trend from the last "
        f"{WINDOW_DAYS} days of stored readings. Real environmental series bend, so treat the "
        "projection as a planning hint, not a prediction of events.",
        "The interval is an approximate 80% statistical prediction band for the fitted trend; "
        "it does not include future changes in pollution sources, weather or sampling.",
        "Forecast values are derived from the same sample dataset as the observed values and "
        "are labelled kind='forecast' to keep them separate from observations.",
        "Confidence describes fit quality and data volume only. It is not an accuracy claim.",
    ]

    return {
        "generated_at": anchor.isoformat(),
        "kind": "forecast",
        "scope": {
            "location_id": location_id,
            "location_name": scope_name,
            "locations": len(locations),
            "readings_used": int(len(frame)),
        },
        "horizon_weeks": horizon_weeks,
        "observed": observed,
        "forecast": fitted["forecast"],
        "latest_observed": observed[-1] if observed else None,
        "projected_end": projected,
        "trend": fitted["trend"],
        "confidence": fitted["confidence"],
        "crossing": crossing,
        "method": {
            "model": "ordinary least squares linear trend on weekly mean risk scores",
            "interval": "approximate 80% prediction interval",
            "risk_scale": "0 (pristine) to 100 (severe); bands low <20, moderate <40, high <70, critical >=70",
        },
        "limitations": limitations,
        "data_source": SYNTHETIC_SOURCE,
        "disclaimer": DISCLAIMER_TEXT,
    }
