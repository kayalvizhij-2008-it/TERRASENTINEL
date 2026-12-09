"""Weighted water-quality index, risk scoring and classification.

risk_score = Σ weight × (100 − subscore)   → 0 (pristine) … 100 (severe)
quality index = 100 − risk_score           → 0 … 100
"""

from __future__ import annotations

from typing import Any

from app.ml.thresholds import PARAMETERS, exceedance

RISK_BANDS = [
    (20.0, "low"),
    (40.0, "moderate"),
    (70.0, "high"),
    (float("inf"), "critical"),
]

GRADE_BANDS = [
    (90.0, "A"),
    (75.0, "B"),
    (60.0, "C"),
    (40.0, "D"),
    (0.0, "F"),
]


def subscore(key: str, value: float | None) -> float:
    """0..100 quality subscore for one parameter reading."""
    if value is None:
        return 100.0  # parameter not measured → no evidence of problem
    ex = exceedance(key, value)
    if ex <= 0.0:
        return 100.0
    if ex < 1.0:
        return 60.0 - 30.0 * ex  # inside warn band: 60…90 region
    # beyond critical: 30 … 0, capped at 2× the critical distance
    return max(0.0, 30.0 - 30.0 * min(ex - 1.0, 1.0))


def contribution(key: str, value: float | None) -> float:
    """Risk points contributed by one parameter (weight × (100 − subscore))."""
    return PARAMETERS[key]["weight"] * (100.0 - subscore(key, value))


def risk_score_from_reading(reading: dict[str, Any]) -> float:
    """Aggregate risk score for one reading dict (parameter keys as columns)."""
    total = sum(contribution(key, reading.get(key)) for key in PARAMETERS)
    return round(min(100.0, max(0.0, total)), 1)


def parameter_contributions(reading: dict[str, Any]) -> dict[str, float]:
    """Per-parameter risk points for one reading, sorted descending."""
    raw = {key: contribution(key, reading.get(key)) for key in PARAMETERS}
    return {k: round(v, 2) for k, v in sorted(raw.items(), key=lambda kv: -kv[1])}


def classify_risk(score: float) -> str:
    for bound, label in RISK_BANDS:
        if score < bound:
            return label
    return "critical"


def grade_from_index(index: float) -> str:
    for bound, label in GRADE_BANDS:
        if index >= bound:
            return label
    return "F"


def quality_index(reading: dict[str, Any]) -> float:
    """0–100 goodness index for one reading (100 − risk)."""
    return round(100.0 - risk_score_from_reading(reading), 1)


def aggregate_readings(readings: list[dict[str, Any]]) -> dict[str, Any]:
    """Mean latest-state risk across a set of reading dicts."""
    if not readings:
        return {"risk_score": 0.0, "risk_label": "low", "avg_index": 100.0, "grade": "A", "n": 0}
    scores = [risk_score_from_reading(r) for r in readings]
    risk = round(sum(scores) / len(scores), 1)
    index = round(100.0 - risk, 1)
    return {
        "risk_score": risk,
        "risk_label": classify_risk(risk),
        "avg_index": index,
        "grade": grade_from_index(index),
        "n": len(readings),
    }
