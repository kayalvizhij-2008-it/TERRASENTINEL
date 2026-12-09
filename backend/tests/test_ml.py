"""Unit tests for the ML risk pipeline (no database, no network)."""

from __future__ import annotations

import math

from app.ml import risk as risk_mod
from app.ml import trends as trends_mod
from app.ml.anomaly import detect_anomalies
from app.ml.thresholds import PARAMETER_KEYS, evaluate_severity

CLEAN_READING = {
    "ph": 7.1,
    "turbidity_ntu": 2.0,
    "dissolved_oxygen_mg_l": 8.0,
    "conductivity_us_cm": 250.0,
    "tds_mg_l": 150.0,
    "bod_mg_l": 1.0,
    "nitrate_mg_l": 0.5,
    "phosphate_mg_l": 0.05,
    "coliform_mpn": 10.0,
}

POLLUTED_READING = {
    "ph": 9.6,
    "turbidity_ntu": 40.0,
    "dissolved_oxygen_mg_l": 1.8,
    "conductivity_us_cm": 2400.0,
    "tds_mg_l": 1500.0,
    "bod_mg_l": 12.0,
    "nitrate_mg_l": 60.0,
    "phosphate_mg_l": 3.0,
    "coliform_mpn": 2500.0,
}


def test_clean_reading_is_low_risk() -> None:
    score = risk_mod.risk_score_from_reading(CLEAN_READING)
    assert score < 20
    assert risk_mod.classify_risk(score) == "low"
    assert risk_mod.quality_index(CLEAN_READING) >= 90
    assert risk_mod.grade_from_index(risk_mod.quality_index(CLEAN_READING)) in ("A", "B")


def test_polluted_reading_is_high_or_critical() -> None:
    score = risk_mod.risk_score_from_reading(POLLUTED_READING)
    assert score >= 70
    assert risk_mod.classify_risk(score) in ("high", "critical")


def test_contributions_are_explainable_and_bounded() -> None:
    contributions = risk_mod.parameter_contributions(POLLUTED_READING)
    assert set(contributions) == set(PARAMETER_KEYS)
    assert all(0.0 <= value <= 100.0 for value in contributions.values())
    # worst parameter is the most contaminated one (coliform has the top weight)
    assert max(contributions, key=lambda k: contributions[k]) in ("coliform_mpn",)
    assert sum(contributions.values()) == risk_mod.risk_score_from_reading(POLLUTED_READING) or (
        abs(sum(contributions.values()) - risk_mod.risk_score_from_reading(POLLUTED_READING)) < 0.5
    )


def test_severity_classification_matches_reference_bands() -> None:
    assert evaluate_severity("ph", 9.5) == "critical"
    assert evaluate_severity("ph", 7.0) == "ok"
    assert evaluate_severity("dissolved_oxygen_mg_l", 4.2) == "warn"
    assert evaluate_severity("dissolved_oxygen_mg_l", 2.0) == "critical"
    assert evaluate_severity("nitrate_mg_l", 12.0) == "warn"
    assert evaluate_severity("coliform_mpn", 50.0) == "ok"
    assert evaluate_severity("ph", None) == "ok"


def test_missing_parameters_do_not_inflate_risk() -> None:
    reading = dict(CLEAN_READING)
    for key in PARAMETER_KEYS:
        reading[key] = None
    assert risk_mod.risk_score_from_reading(reading) == 0.0


def test_trend_detects_rising_and_stable_series() -> None:
    days = list(range(90))
    rising = trends_mod.trend_summary("nitrate_mg_l", days, [0.5 + 0.08 * d for d in days])
    assert rising["trend"] == "rising"
    assert rising["worsening"] is True

    flat = trends_mod.trend_summary("nitrate_mg_l", days, [5.0 + (0.01 if d % 2 else -0.01) for d in days])
    assert flat["trend"] == "stable"
    assert flat["worsening"] is False

    falling_oxygen = trends_mod.trend_summary(
        "dissolved_oxygen_mg_l", days, [8.0 - 0.05 * d for d in days]
    )
    assert falling_oxygen["trend"] == "falling"
    assert falling_oxygen["worsening"] is True


def test_anomaly_detection_flags_injected_spike() -> None:
    rows = []
    for index in range(60):
        rows.append(
            {
                "id": index + 1,
                "ph": 7.1,
                "turbidity_ntu": 3.0,
                "dissolved_oxygen_mg_l": 7.5,
                "conductivity_us_cm": 300.0,
                "tds_mg_l": 180.0,
                "bod_mg_l": 1.2,
                "nitrate_mg_l": 0.8,
                "phosphate_mg_l": 0.1,
                "coliform_mpn": 30.0,
            }
        )
    # inject a strong, multi-day contamination event
    rows[40]["coliform_mpn"] = 3000.0
    rows[40]["bod_mg_l"] = 25.0
    rows[41]["coliform_mpn"] = 2800.0
    rows[41]["bod_mg_l"] = 22.0

    anomalies = detect_anomalies(rows)
    flagged_ids = {item["reading_id"] for item in anomalies}
    assert 41 in flagged_ids and 42 in flagged_ids  # both injected days flagged
    assert all(item["score"] > 0 for item in anomalies)
    assert all(
        item["method"] in ("robust_zscore", "isolation_forest") for item in anomalies
    )


def test_too_few_rows_returns_no_anomalies() -> None:
    assert detect_anomalies([]) == []
    assert detect_anomalies([{"id": 1, **{k: 1.0 for k in PARAMETER_KEYS}}]) == []


def test_risk_is_monotonic_in_pollution() -> None:
    """More pollution must never score lower."""
    base = risk_mod.risk_score_from_reading(dict(CLEAN_READING))
    worse = dict(CLEAN_READING)
    worse["coliform_mpn"] = CLEAN_READING["coliform_mpn"] * 10
    assert risk_mod.risk_score_from_reading(worse) >= base
    assert not math.isnan(risk_mod.risk_score_from_reading(worse))
