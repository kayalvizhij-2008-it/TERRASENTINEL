"""Trend estimation for water-quality time series.

Uses scikit-learn's Theil-Sen robust regressor (insensitive to outliers, so a
single spill spike does not flip the whole trend). Small series fall back to a
simple endpoint difference.
"""

from __future__ import annotations

import numpy as np
from sklearn.linear_model import TheilSenRegressor

from app.ml.thresholds import PARAMETERS

RANDOM_STATE = 42

# parameters where a *falling* value is the worsening direction
FALLING_IS_BAD = {"dissolved_oxygen_mg_l"}
# pH is two-sided: worsening = moving further from neutral
TWO_SIDED = {"ph"}


def estimate_trend(dates_days: list[float], values: list[float]) -> dict:
    """Fit a robust trend over (days_since_start, value).

    Returns ``{"trend": rising|falling|stable, "delta", "slope_per_day"}``.
    """
    pairs = [
        (float(d), float(v)) for d, v in zip(dates_days, values) if v is not None and np.isfinite(v)
    ]
    if len(pairs) < 2:
        return {"trend": "stable", "delta": 0.0, "slope_per_day": 0.0}

    xs = np.array([p[0] for p in pairs]).reshape(-1, 1)
    ys = np.array([p[1] for p in pairs])

    if len(pairs) >= 4:
        model = TheilSenRegressor(random_state=RANDOM_STATE, max_subpopulation=1000)
        model.fit(xs, ys)
        slope = float(model.coef_[0])
        intercept = float(model.intercept_)
        delta = float(intercept + slope * xs[-1, 0] - ys[0])
    else:
        slope = float((ys[-1] - ys[0]) / max(xs[-1, 0] - xs[0, 0], 1e-9))
        delta = float(ys[-1] - ys[0])

    series_range = float(np.max(ys) - np.min(ys))
    mean_abs = float(np.mean(np.abs(ys))) or 1.0
    tolerance = max(0.05 * series_range, 0.02 * mean_abs)

    if abs(delta) <= tolerance:
        trend = "stable"
    else:
        trend = "rising" if delta > 0 else "falling"
    return {"trend": trend, "delta": round(delta, 4), "slope_per_day": round(slope, 5)}


def is_worsening(key: str, trend: str) -> bool:
    """Interpret a raw trend direction as bad/good for this parameter."""
    if trend == "stable":
        return False
    if key in TWO_SIDED:
        return True  # any drift from neutral pH is treated as movement worth watching
    if key in FALLING_IS_BAD:
        return trend == "falling"
    return trend == "rising"


def trend_summary(key: str, dates_days: list[float], values: list[float]) -> dict:
    result = estimate_trend(dates_days, values)
    result["worsening"] = is_worsening(key, result["trend"])
    return result


def parameter_direction_note(key: str) -> str:
    spec = PARAMETERS[key]
    if spec["direction"] == "below":
        return "falling values are the concern"
    if spec["direction"] == "outside_range":
        return "movement away from neutral is the concern"
    return "rising values are the concern"
